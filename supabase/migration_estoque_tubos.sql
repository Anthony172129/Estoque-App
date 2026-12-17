-- ============================================================================
-- MIGRAÇÃO: ESTOQUE DE TUBOS (100% SEPARADO DE MATERIAIS) + RELATÓRIO DE TUBOS
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme que aparece "Success. No rows returned" em verde
-- ============================================================================

-- ============================================================================
-- 1. CATEGORIAS: LIBERAR ESCOPO 'tubo' (SEPARADO DE 'material' E 'epi')
-- ============================================================================
do $$
declare
  v_constraint_name text;
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'categorias'
  ) then
    for v_constraint_name in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'categorias'
        and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ilike '%escopo%'
    loop
      execute format('alter table public.categorias drop constraint if exists %I', v_constraint_name);
    end loop;

    alter table public.categorias
      add constraint categorias_escopo_check
      check (escopo in ('material', 'epi', 'tubo'));
  end if;
end $$;

-- ============================================================================
-- 2. TABELA DEDICADA: public.tubos (100% SEPARADA DE public.materiais)
-- ============================================================================
create table if not exists public.tubos (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  codigo_barras text,
  nome text not null,
  marca text,
  categoria text default 'Geral',
  categoria_id uuid references public.categorias(id) on delete set null,
  subcategoria text,
  subcategoria_id uuid references public.subcategorias(id) on delete set null,
  unidade text not null default 'un',
  quantidade_atual numeric(12, 2) not null default 0 check (quantidade_atual >= 0),
  estoque_minimo numeric(12, 2) not null default 0 check (estoque_minimo >= 0),
  localizacao text,
  observacao text,
  foto_url text,
  ativo boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tubos_nome on public.tubos (nome);
create index if not exists idx_tubos_categoria_id on public.tubos (categoria_id);
create index if not exists idx_tubos_subcategoria_id on public.tubos (subcategoria_id);
create index if not exists idx_tubos_codigo_barras on public.tubos (codigo_barras);

drop trigger if exists trg_tubos_updated_at on public.tubos;
create trigger trg_tubos_updated_at
  before update on public.tubos
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. TABELA DEDICADA: public.tubo_movimentacoes (ENTRADAS E SAÍDAS DE TUBOS)
-- ============================================================================
create table if not exists public.tubo_movimentacoes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('entrada', 'saida')),
  tubo_id uuid not null references public.tubos(id) on delete restrict,
  quantidade numeric(12, 2) not null check (quantidade > 0),
  funcionario_id uuid references public.funcionarios(id) on delete set null,
  fornecedor text,
  observacao text,
  fotos_urls text[] not null default '{}',
  registrado_por uuid references public.profiles(id) on delete set null,
  data_movimentacao timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_tubo_mov_tipo_data
  on public.tubo_movimentacoes (tipo, data_movimentacao desc);
create index if not exists idx_tubo_mov_tubo_data
  on public.tubo_movimentacoes (tubo_id, data_movimentacao desc);

-- ============================================================================
-- 4. FUNÇÕES ATÔMICAS (RPC) PARA ENTRADA, SAÍDA E ESTORNO DE TUBOS
-- ============================================================================
create or replace function public.registrar_tubo_movimentacao(
  p_tipo text,
  p_tubo_id uuid,
  p_quantidade numeric,
  p_funcionario_id uuid default null,
  p_fornecedor text default null,
  p_observacao text default null,
  p_data_movimentacao timestamptz default now(),
  p_fotos_urls text[] default '{}'
)
returns public.tubo_movimentacoes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_saldo numeric;
  v_mov public.tubo_movimentacoes;
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado.';
  end if;

  if p_tipo not in ('entrada', 'saida') then
    raise exception 'Tipo de movimentação inválido: %', p_tipo;
  end if;

  if p_quantidade is null or p_quantidade <= 0 then
    raise exception 'A quantidade deve ser maior que zero.';
  end if;

  select quantidade_atual
    into v_saldo
    from public.tubos
   where id = p_tubo_id
   for update;

  if not found then
    raise exception 'Item de tubo não encontrado.';
  end if;

  if p_tipo = 'saida' then
    if v_saldo < p_quantidade then
      raise exception 'Estoque insuficiente para saída. Disponível: %', v_saldo;
    end if;

    update public.tubos
       set quantidade_atual = quantidade_atual - p_quantidade
     where id = p_tubo_id;
  else
    update public.tubos
       set quantidade_atual = quantidade_atual + p_quantidade
     where id = p_tubo_id;
  end if;

  insert into public.tubo_movimentacoes (
    tipo,
    tubo_id,
    quantidade,
    funcionario_id,
    fornecedor,
    observacao,
    fotos_urls,
    registrado_por,
    data_movimentacao
  )
  values (
    p_tipo,
    p_tubo_id,
    p_quantidade,
    p_funcionario_id,
    nullif(trim(coalesce(p_fornecedor, '')), ''),
    nullif(trim(coalesce(p_observacao, '')), ''),
    coalesce(p_fotos_urls, '{}'),
    auth.uid(),
    coalesce(p_data_movimentacao, now())
  )
  returning * into v_mov;

  return v_mov;
end;
$$;

create or replace function public.estornar_tubo_movimentacao(p_mov_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mov public.tubo_movimentacoes;
  v_saldo numeric;
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado.';
  end if;

  select *
    into v_mov
    from public.tubo_movimentacoes
   where id = p_mov_id
   for update;

  if not found then
    raise exception 'Movimentação de tubo não encontrada.';
  end if;

  select quantidade_atual
    into v_saldo
    from public.tubos
   where id = v_mov.tubo_id
   for update;

  if v_mov.tipo = 'entrada' then
    if v_saldo < v_mov.quantidade then
      raise exception 'Não é possível estornar esta entrada pois o saldo atual (%) é menor que a quantidade lançada (%).', v_saldo, v_mov.quantidade;
    end if;
    update public.tubos
       set quantidade_atual = quantidade_atual - v_mov.quantidade
     where id = v_mov.tubo_id;
  else
    update public.tubos
       set quantidade_atual = quantidade_atual + v_mov.quantidade
     where id = v_mov.tubo_id;
  end if;

  delete from public.tubo_movimentacoes where id = p_mov_id;
end;
$$;

grant execute on function public.registrar_tubo_movimentacao(text, uuid, numeric, uuid, text, text, timestamptz, text[]) to authenticated;
grant execute on function public.estornar_tubo_movimentacao(uuid) to authenticated;

-- ============================================================================
-- 5. POLÍTICAS DE SEGURANÇA (RLS)
-- ============================================================================
alter table public.tubos enable row level security;
alter table public.tubo_movimentacoes enable row level security;

drop policy if exists "Autenticados visualizam tubos" on public.tubos;
create policy "Autenticados visualizam tubos"
  on public.tubos for select
  to authenticated
  using (true);

drop policy if exists "Autenticados criam tubos" on public.tubos;
create policy "Autenticados criam tubos"
  on public.tubos for insert
  to authenticated
  with check (true);

drop policy if exists "Autenticados atualizam tubos" on public.tubos;
create policy "Autenticados atualizam tubos"
  on public.tubos for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Autenticados removem tubos" on public.tubos;
create policy "Autenticados removem tubos"
  on public.tubos for delete
  to authenticated
  using (true);

drop policy if exists "Autenticados visualizam movimentacoes de tubos" on public.tubo_movimentacoes;
create policy "Autenticados visualizam movimentacoes de tubos"
  on public.tubo_movimentacoes for select
  to authenticated
  using (true);

drop policy if exists "Autenticados criam movimentacoes de tubos" on public.tubo_movimentacoes;
create policy "Autenticados criam movimentacoes de tubos"
  on public.tubo_movimentacoes for insert
  to authenticated
  with check (true);

drop policy if exists "Autenticados removem movimentacoes de tubos" on public.tubo_movimentacoes;
create policy "Autenticados removem movimentacoes de tubos"
  on public.tubo_movimentacoes for delete
  to authenticated
  using (true);
