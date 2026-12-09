-- ============================================================================
-- MIGRAÇÃO: MÓDULO EPI (CATÁLOGO, KITS E SAÍDAS) + ASSINATURA/FOTO NAS NOTAS
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme que aparece "Success. No rows returned" em verde
-- ============================================================================

-- ============================================================================
-- 1. ASSINATURA E FOTO NAS NOTAS DE SAÍDA DE MATERIAIS (public.saidas)
-- ============================================================================
alter table public.saidas
  add column if not exists assinada boolean not null default false,
  add column if not exists assinada_em timestamptz,
  add column if not exists foto_assinatura_url text;

create index if not exists idx_saidas_assinada_data
  on public.saidas (assinada, data_saida desc);

-- ============================================================================
-- 2. STORAGE PARA FOTOS DAS NOTAS ASSINADAS (BUCKET: notas-fotos)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('notas-fotos', 'notas-fotos', true)
on conflict (id) do update set public = true;

drop policy if exists "Leitura pública das fotos de notas" on storage.objects;
create policy "Leitura pública das fotos de notas"
  on storage.objects for select
  to public
  using (bucket_id = 'notas-fotos');

drop policy if exists "Autenticados enviam fotos de notas" on storage.objects;
create policy "Autenticados enviam fotos de notas"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'notas-fotos');

drop policy if exists "Autenticados atualizam fotos de notas" on storage.objects;
create policy "Autenticados atualizam fotos de notas"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'notas-fotos')
  with check (bucket_id = 'notas-fotos');

drop policy if exists "Autenticados removem fotos de notas" on storage.objects;
create policy "Autenticados removem fotos de notas"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'notas-fotos');

-- ============================================================================
-- 3. CONTROLE DE ACESSO AO MÓDULO EPI (ADMIN, ALMOXARIFE E TÉC. DE SEGURANÇA)
-- ============================================================================
create or replace function public.can_access_epi()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and ativo = true
      and cargo in ('admin', 'almoxarife', 'tecnico_seguranca')
  );
$$;

-- ============================================================================
-- 4. TABELAS EXCLUSIVAS DO MÓDULO EPI (SEPARADAS DO ESTOQUE DE MATERIAIS)
-- ============================================================================

-- 4.1 Catálogo de EPIs
create table if not exists public.epis (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  ca text,
  nome text not null,
  tamanho text,
  unidade text not null default 'un',
  quantidade_atual numeric(12, 2) not null default 0 check (quantidade_atual >= 0),
  estoque_minimo numeric(12, 2) not null default 0 check (estoque_minimo >= 0),
  localizacao text,
  observacao text,
  ativo boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_epis_nome on public.epis (nome);

drop trigger if exists trg_epis_updated_at on public.epis;
create trigger trg_epis_updated_at
  before update on public.epis
  for each row execute function public.set_updated_at();

-- 4.2 Entradas de EPIs
create table if not exists public.epi_entradas (
  id uuid primary key default gen_random_uuid(),
  epi_id uuid not null references public.epis(id) on delete cascade,
  quantidade numeric(12, 2) not null check (quantidade > 0),
  fornecedor text,
  observacao text,
  registrado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  data_entrada timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_epi_entradas_data on public.epi_entradas (data_entrada desc);
create index if not exists idx_epi_entradas_epi on public.epi_entradas (epi_id);

-- 4.3 Kits pré-prontos de EPIs
create table if not exists public.epi_kits (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text,
  ativo boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_epi_kits_updated_at on public.epi_kits;
create trigger trg_epi_kits_updated_at
  before update on public.epi_kits
  for each row execute function public.set_updated_at();

-- 4.4 Itens de cada Kit de EPI
create table if not exists public.epi_kit_itens (
  id uuid primary key default gen_random_uuid(),
  kit_id uuid not null references public.epi_kits(id) on delete cascade,
  epi_id uuid not null references public.epis(id) on delete cascade,
  quantidade numeric(12, 2) not null check (quantidade > 0),
  ordem integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_epi_kit_itens_kit on public.epi_kit_itens (kit_id, ordem);

-- 4.5 Notas de Saída exclusivas de EPI
create table if not exists public.epi_saidas (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated by default as identity unique,
  funcionario_id uuid not null references public.funcionarios(id) on delete restrict,
  kit_id uuid references public.epi_kits(id) on delete set null,
  kit_nome text,
  observacao text,
  assinada boolean not null default false,
  assinada_em timestamptz,
  foto_assinatura_url text,
  registrado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  data_saida timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_epi_saidas_data on public.epi_saidas (data_saida desc);
create index if not exists idx_epi_saidas_funcionario on public.epi_saidas (funcionario_id);

drop trigger if exists trg_epi_saidas_updated_at on public.epi_saidas;
create trigger trg_epi_saidas_updated_at
  before update on public.epi_saidas
  for each row execute function public.set_updated_at();

-- 4.6 Itens de cada Nota de Saída de EPI
create table if not exists public.epi_saida_itens (
  id uuid primary key default gen_random_uuid(),
  epi_saida_id uuid not null references public.epi_saidas(id) on delete cascade,
  epi_id uuid not null references public.epis(id) on delete restrict,
  quantidade numeric(12, 2) not null check (quantidade > 0),
  ordem integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_epi_saida_itens_saida on public.epi_saida_itens (epi_saida_id, ordem);
create index if not exists idx_epi_saida_itens_epi on public.epi_saida_itens (epi_id);

-- ============================================================================
-- 5. FUNÇÕES RPC ATÔMICAS PARA O MÓDULO EPI
-- ============================================================================

-- 5.1 Registrar Entrada de EPI
create or replace function public.registrar_entrada_epi(
  p_epi_id uuid,
  p_quantidade numeric,
  p_fornecedor text default null,
  p_observacao text default null,
  p_data_entrada timestamptz default now()
)
returns public.epi_entradas
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_epi public.epis;
  v_entrada public.epi_entradas;
begin
  v_user_id := auth.uid();
  if v_user_id is null or not public.can_access_epi() then
    raise exception 'Sem permissão para movimentar EPIs.';
  end if;

  if p_quantidade is null or p_quantidade <= 0 then
    raise exception 'A quantidade deve ser maior que zero.';
  end if;

  select * into v_epi from public.epis where id = p_epi_id for update;
  if not found then
    raise exception 'EPI não encontrado.';
  end if;

  update public.epis
  set quantidade_atual = quantidade_atual + p_quantidade
  where id = p_epi_id;

  insert into public.epi_entradas (epi_id, quantidade, fornecedor, observacao, registrado_por, data_entrada)
  values (
    p_epi_id,
    p_quantidade,
    nullif(trim(coalesce(p_fornecedor, '')), ''),
    nullif(trim(coalesce(p_observacao, '')), ''),
    v_user_id,
    coalesce(p_data_entrada, now())
  )
  returning * into v_entrada;

  return v_entrada;
end;
$$;

-- 5.2 Criar Nota de Saída de EPI (avulsa ou via Kit)
create or replace function public.criar_nota_saida_epi(
  p_funcionario_id uuid,
  p_itens jsonb,
  p_kit_id uuid default null,
  p_kit_nome text default null,
  p_observacao text default null,
  p_data_saida timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_saida_id uuid;
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_kit_nome text := nullif(trim(coalesce(p_kit_nome, '')), '');
  v_data timestamptz := coalesce(p_data_saida, now());
  v_item record;
  v_check record;
  v_epi public.epis;
  v_ordem integer := 0;
begin
  v_user_id := auth.uid();
  if v_user_id is null or not public.can_access_epi() then
    raise exception 'Sem permissão para registrar saídas de EPI.';
  end if;

  if p_funcionario_id is null then
    raise exception 'Selecione o funcionário que recebeu os EPIs.';
  end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione pelo menos um EPI na saída.';
  end if;

  for v_item in
    select (elem ->> 'epi_id')::uuid as epi_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    if v_item.epi_id is null then raise exception 'Selecione o EPI em todos os itens.'; end if;
    if v_item.quantidade is null or v_item.quantidade <= 0 then raise exception 'Todas as quantidades devem ser maiores que zero.'; end if;
  end loop;

  for v_check in
    select (elem ->> 'epi_id')::uuid as epi_id, sum((elem ->> 'quantidade')::numeric(12, 2)) as total_qtd
    from jsonb_array_elements(p_itens) as elem
    group by 1 order by 1
  loop
    select * into v_epi from public.epis where id = v_check.epi_id for update;
    if not found then raise exception 'Um dos EPIs selecionados não foi encontrado.'; end if;
    if v_epi.quantidade_atual < v_check.total_qtd then
      raise exception 'Estoque de EPI insuficiente para "%". Solicitado: % %, disponível: % %.',
        v_epi.nome, v_check.total_qtd, v_epi.unidade, v_epi.quantidade_atual, v_epi.unidade;
    end if;
    update public.epis set quantidade_atual = quantidade_atual - v_check.total_qtd where id = v_check.epi_id;
  end loop;

  insert into public.epi_saidas (funcionario_id, kit_id, kit_nome, observacao, registrado_por, data_saida)
  values (p_funcionario_id, p_kit_id, v_kit_nome, v_obs, v_user_id, v_data)
  returning id into v_saida_id;

  for v_item in
    select (elem ->> 'epi_id')::uuid as epi_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.epi_saida_itens (epi_saida_id, epi_id, quantidade, ordem)
    values (v_saida_id, v_item.epi_id, v_item.quantidade, v_ordem);
    v_ordem := v_ordem + 1;
  end loop;

  return v_saida_id;
end;
$$;

-- 5.3 Editar Nota de Saída de EPI (recalcula diferença de estoque atomicamente)
create or replace function public.atualizar_nota_saida_epi(
  p_epi_saida_id uuid,
  p_funcionario_id uuid,
  p_itens jsonb,
  p_observacao text default null,
  p_data_saida timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_saida public.epi_saidas;
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_data timestamptz := coalesce(p_data_saida, now());
  v_item record;
  v_diff record;
  v_epi public.epis;
  v_ordem integer := 0;
begin
  v_user_id := auth.uid();
  if v_user_id is null or not public.can_access_epi() then
    raise exception 'Sem permissão para editar saídas de EPI.';
  end if;

  if p_funcionario_id is null then raise exception 'Selecione o funcionário.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A nota de EPI deve conter pelo menos um item.';
  end if;

  select * into v_saida from public.epi_saidas where id = p_epi_saida_id for update;
  if not found then raise exception 'Nota de saída de EPI não encontrada.'; end if;

  for v_item in
    select (elem ->> 'epi_id')::uuid as epi_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    if v_item.epi_id is null then raise exception 'Selecione o EPI em todos os itens.'; end if;
    if v_item.quantidade is null or v_item.quantidade <= 0 then raise exception 'Todas as quantidades devem ser maiores que zero.'; end if;
  end loop;

  for v_diff in
    with antigo as (
      select epi_id, sum(quantidade) as qtd from public.epi_saida_itens where epi_saida_id = p_epi_saida_id group by epi_id
    ),
    novo as (
      select (elem ->> 'epi_id')::uuid as epi_id, sum((elem ->> 'quantidade')::numeric(12, 2)) as qtd
      from jsonb_array_elements(p_itens) as elem group by 1
    )
    select coalesce(n.epi_id, a.epi_id) as epi_id, coalesce(n.qtd, 0) - coalesce(a.qtd, 0) as delta_saida
    from antigo a full outer join novo n on n.epi_id = a.epi_id order by 1
  loop
    if v_diff.delta_saida <> 0 then
      select * into v_epi from public.epis where id = v_diff.epi_id for update;
      if not found then raise exception 'Um dos EPIs selecionados não foi encontrado.'; end if;
      if v_diff.delta_saida > 0 and v_epi.quantidade_atual < v_diff.delta_saida then
        raise exception 'Estoque de EPI insuficiente para "%". Faltam % % (disponível: % %).',
          v_epi.nome, (v_diff.delta_saida - v_epi.quantidade_atual), v_epi.unidade, v_epi.quantidade_atual, v_epi.unidade;
      end if;
      update public.epis set quantidade_atual = quantidade_atual - v_diff.delta_saida where id = v_diff.epi_id;
    end if;
  end loop;

  update public.epi_saidas
  set funcionario_id = p_funcionario_id, observacao = v_obs, data_saida = v_data
  where id = p_epi_saida_id;

  delete from public.epi_saida_itens where epi_saida_id = p_epi_saida_id;

  for v_item in
    select (elem ->> 'epi_id')::uuid as epi_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.epi_saida_itens (epi_saida_id, epi_id, quantidade, ordem)
    values (p_epi_saida_id, v_item.epi_id, v_item.quantidade, v_ordem);
    v_ordem := v_ordem + 1;
  end loop;

  return p_epi_saida_id;
end;
$$;

-- 5.4 Apagar (= Estornar) Nota de Saída de EPI
create or replace function public.apagar_nota_saida_epi(p_epi_saida_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_saida public.epi_saidas;
  v_devolucao record;
begin
  if not public.can_access_epi() then
    raise exception 'Sem permissão para estornar saídas de EPI.';
  end if;

  select * into v_saida from public.epi_saidas where id = p_epi_saida_id for update;
  if not found then raise exception 'Nota de saída de EPI não encontrada.'; end if;

  for v_devolucao in
    select epi_id, sum(quantidade) as total_qtd
    from public.epi_saida_itens where epi_saida_id = p_epi_saida_id group by epi_id order by epi_id
  loop
    perform 1 from public.epis where id = v_devolucao.epi_id for update;
    update public.epis set quantidade_atual = quantidade_atual + v_devolucao.total_qtd where id = v_devolucao.epi_id;
  end loop;

  delete from public.epi_saidas where id = p_epi_saida_id;
end;
$$;

-- ============================================================================
-- 6. ROW LEVEL SECURITY (RLS), GRANTS E RELOAD DO CACHE DA API
-- ============================================================================
alter table public.epis enable row level security;
alter table public.epi_entradas enable row level security;
alter table public.epi_kits enable row level security;
alter table public.epi_kit_itens enable row level security;
alter table public.epi_saidas enable row level security;
alter table public.epi_saida_itens enable row level security;

-- Policies: epis
drop policy if exists "Acesso EPI leem catálogo" on public.epis;
create policy "Acesso EPI leem catálogo" on public.epis for select to authenticated using (public.can_access_epi());
drop policy if exists "Acesso EPI cadastram catálogo" on public.epis;
create policy "Acesso EPI cadastram catálogo" on public.epis for insert to authenticated with check (public.can_access_epi());
drop policy if exists "Acesso EPI atualizam catálogo" on public.epis;
create policy "Acesso EPI atualizam catálogo" on public.epis for update to authenticated using (public.can_access_epi()) with check (public.can_access_epi());
drop policy if exists "Admin ou EPI apagam catálogo" on public.epis;
create policy "Admin ou EPI apagam catálogo" on public.epis for delete to authenticated using (public.is_admin() or public.can_access_epi());

-- Policies: epi_entradas
drop policy if exists "Acesso EPI leem entradas" on public.epi_entradas;
create policy "Acesso EPI leem entradas" on public.epi_entradas for select to authenticated using (public.can_access_epi());
drop policy if exists "Acesso EPI registram entradas" on public.epi_entradas;
create policy "Acesso EPI registram entradas" on public.epi_entradas for insert to authenticated with check (public.can_access_epi());
drop policy if exists "Acesso EPI removem entradas" on public.epi_entradas;
create policy "Acesso EPI removem entradas" on public.epi_entradas for delete to authenticated using (public.can_access_epi());

-- Policies: epi_kits
drop policy if exists "Acesso EPI gerenciam kits" on public.epi_kits;
create policy "Acesso EPI gerenciam kits" on public.epi_kits for all to authenticated using (public.can_access_epi()) with check (public.can_access_epi());

-- Policies: epi_kit_itens
drop policy if exists "Acesso EPI gerenciam itens de kits" on public.epi_kit_itens;
create policy "Acesso EPI gerenciam itens de kits" on public.epi_kit_itens for all to authenticated using (public.can_access_epi()) with check (public.can_access_epi());

-- Policies: epi_saidas
drop policy if exists "Acesso EPI gerenciam saídas" on public.epi_saidas;
create policy "Acesso EPI gerenciam saídas" on public.epi_saidas for all to authenticated using (public.can_access_epi()) with check (public.can_access_epi());

-- Policies: epi_saida_itens
drop policy if exists "Acesso EPI gerenciam itens de saída" on public.epi_saida_itens;
create policy "Acesso EPI gerenciam itens de saída" on public.epi_saida_itens for all to authenticated using (public.can_access_epi()) with check (public.can_access_epi());

-- Grants explícitos
grant select, insert, update, delete on public.epis to authenticated;
grant select, insert, update, delete on public.epi_entradas to authenticated;
grant select, insert, update, delete on public.epi_kits to authenticated;
grant select, insert, update, delete on public.epi_kit_itens to authenticated;
grant select, insert, update, delete on public.epi_saidas to authenticated;
grant select, insert, update, delete on public.epi_saida_itens to authenticated;
grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.can_access_epi() to authenticated;
grant execute on function public.registrar_entrada_epi(uuid, numeric, text, text, timestamptz) to authenticated;
grant execute on function public.criar_nota_saida_epi(uuid, jsonb, uuid, text, text, timestamptz) to authenticated;
grant execute on function public.atualizar_nota_saida_epi(uuid, uuid, jsonb, text, timestamptz) to authenticated;
grant execute on function public.apagar_nota_saida_epi(uuid) to authenticated;

-- Atualiza imediatamente o cache da API REST do Supabase
notify pgrst, 'reload schema';
