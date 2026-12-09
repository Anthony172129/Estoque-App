-- ============================================================================
-- ESTOQUE-APP — SCHEMA SQL COMPLETO PARA SUPABASE
-- ============================================================================
-- Instruções:
-- 1. Acesse seu projeto no Supabase (https://supabase.com/dashboard)
-- 2. No menu lateral, clique em "SQL Editor" -> "New query"
-- 3. Cole todo este código e clique em "Run"
-- ============================================================================

-- Extensão para geração de UUIDs (geralmente já habilitada no Supabase)
create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABELA DE PERFIS DE USUÁRIOS (CONECTADA AO SUPABASE AUTH)
-- ============================================================================
-- Cargos suportados:
--   'admin'              -> Admin (Administrador do App - controle total)
--   'tecnico_seguranca'  -> Técnico de Segurança
--   'almoxarife'         -> Almoxarife
--   'engenheiro'         -> Engenheiro
--   'supervisor'         -> Supervisor
--   'encarregado'        -> Encarregado
--   'administrativo'     -> Administrativo (Cargo da empresa, NÃO é ADM do app)

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text not null,
  cargo text not null default 'almoxarife' check (
    cargo in (
      'admin',
      'tecnico_seguranca',
      'almoxarife',
      'engenheiro',
      'supervisor',
      'encarregado',
      'administrativo'
    )
  ),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'Perfis dos usuários cadastrados no app e seus respectivos cargos.';
comment on column public.profiles.cargo is 'Cargo do usuário. Apenas "admin" possui privilégios de administrador do app.';

-- ============================================================================
-- 2. TABELA DE FUNCIONÁRIOS (QUEM RETIRA OS MATERIAIS NAS SAÍDAS)
-- ============================================================================
create table if not exists public.funcionarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  matricula text,
  cargo text not null default 'Operacional',
  setor text,
  ativo boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_funcionarios_nome on public.funcionarios (nome);
create index if not exists idx_funcionarios_ativo on public.funcionarios (ativo);

-- ============================================================================
-- 3. TABELA DE MATERIAIS (ESTOQUE DO ALMOXARIFADO)
-- ============================================================================
create table if not exists public.materiais (
  id uuid primary key default gen_random_uuid(),
  codigo text unique,
  nome text not null,
  categoria text not null default 'Geral',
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

create index if not exists idx_materiais_nome on public.materiais (nome);
create index if not exists idx_materiais_categoria on public.materiais (categoria);

-- ============================================================================
-- 4. TABELA DE MOVIMENTAÇÕES (ENTRADAS E SAÍDAS)
-- ============================================================================
create table if not exists public.movimentacoes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('entrada', 'saida')),
  material_id uuid not null references public.materiais(id) on delete restrict,
  quantidade numeric(12, 2) not null check (quantidade > 0),
  funcionario_id uuid references public.funcionarios(id) on delete set null,
  fornecedor text,
  observacao text,
  registrado_por uuid references public.profiles(id) on delete set null default auth.uid(),
  data_movimentacao timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint chk_saida_exige_funcionario check (
    tipo = 'entrada' or (tipo = 'saida' and funcionario_id is not null)
  )
);

create index if not exists idx_movimentacoes_tipo_data on public.movimentacoes (tipo, data_movimentacao desc);
create index if not exists idx_movimentacoes_material on public.movimentacoes (material_id);
create index if not exists idx_movimentacoes_funcionario on public.movimentacoes (funcionario_id);

-- ============================================================================
-- 5. FUNÇÕES AUXILIARES E TRIGGERS
-- ============================================================================

-- Atualiza automaticamente o campo updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_funcionarios_updated_at on public.funcionarios;
create trigger trg_funcionarios_updated_at
  before update on public.funcionarios
  for each row execute function public.set_updated_at();

drop trigger if exists trg_materiais_updated_at on public.materiais;
create trigger trg_materiais_updated_at
  before update on public.materiais
  for each row execute function public.set_updated_at();

-- Verifica se o usuário autenticado é Admin do app (evita recursão em RLS)
create or replace function public.is_admin()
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
      and cargo = 'admin'
      and ativo = true
  );
$$;

-- Cria automaticamente o perfil quando um usuário cria conta no Auth
-- O PRIMEIRO usuário cadastrado no sistema vira 'admin' automaticamente.
-- Os demais começam como 'almoxarife' até que um Admin altere o cargo em Configurações.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total_profiles integer;
  v_cargo text;
  v_nome text;
begin
  -- Trava transacional leve para evitar condição de corrida no 1º cadastro
  perform pg_advisory_xact_lock(948271625);

  select count(*) into v_total_profiles from public.profiles;

  if v_total_profiles = 0 then
    v_cargo := 'admin';
  else
    v_cargo := 'almoxarife';
  end if;

  v_nome := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nome'), ''),
    split_part(coalesce(new.email, 'Usuário'), '@', 1)
  );

  insert into public.profiles (id, nome, email, cargo)
  values (new.id, v_nome, coalesce(new.email, ''), v_cargo)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Impede que um usuário comum altere o próprio cargo ou status "ativo"
create or replace function public.protect_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.cargo is distinct from old.cargo or new.ativo is distinct from old.ativo) then
    if not public.is_admin() then
      raise exception 'Apenas o cargo Admin pode alterar cargos ou status de usuários.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role
  before update on public.profiles
  for each row execute function public.protect_profile_role_change();

-- ============================================================================
-- 6. FUNÇÕES RPC ATÔMICAS PARA ENTRADA, SAÍDA E ESTORNO DE ESTOQUE
-- ============================================================================

create or replace function public.registrar_movimentacao(
  p_tipo text,
  p_material_id uuid,
  p_quantidade numeric,
  p_funcionario_id uuid default null,
  p_fornecedor text default null,
  p_observacao text default null,
  p_data_movimentacao timestamptz default now()
)
returns public.movimentacoes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_material public.materiais;
  v_nova_qtd numeric(12, 2);
  v_mov public.movimentacoes;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Usuário não autenticado.';
  end if;

  if p_tipo not in ('entrada', 'saida') then
    raise exception 'Tipo de movimentação inválido: %', p_tipo;
  end if;

  if p_quantidade is null or p_quantidade <= 0 then
    raise exception 'A quantidade deve ser maior que zero.';
  end if;

  if p_tipo = 'saida' and p_funcionario_id is null then
    raise exception 'Selecione o funcionário responsável pela retirada.';
  end if;

  -- Trava a linha do material para evitar saldo inconsistente em acessos simultâneos
  select * into v_material
  from public.materiais
  where id = p_material_id
  for update;

  if not found then
    raise exception 'Material não encontrado.';
  end if;

  if p_tipo = 'saida' then
    if v_material.quantidade_atual < p_quantidade then
      raise exception 'Estoque insuficiente para "%". Disponível: % %.',
        v_material.nome, v_material.quantidade_atual, v_material.unidade;
    end if;
    v_nova_qtd := v_material.quantidade_atual - p_quantidade;
  else
    v_nova_qtd := v_material.quantidade_atual + p_quantidade;
  end if;

  update public.materiais
  set quantidade_atual = v_nova_qtd
  where id = p_material_id;

  insert into public.movimentacoes (
    tipo,
    material_id,
    quantidade,
    funcionario_id,
    fornecedor,
    observacao,
    registrado_por,
    data_movimentacao
  )
  values (
    p_tipo,
    p_material_id,
    p_quantidade,
    case when p_tipo = 'saida' then p_funcionario_id else null end,
    case when p_tipo = 'entrada' then nullif(trim(coalesce(p_fornecedor, '')), '') else null end,
    nullif(trim(coalesce(p_observacao, '')), ''),
    v_user_id,
    coalesce(p_data_movimentacao, now())
  )
  returning * into v_mov;

  return v_mov;
end;
$$;

-- Estornar movimentação (restrito ao Admin do app)
create or replace function public.estornar_movimentacao(p_movimentacao_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mov public.movimentacoes;
  v_material public.materiais;
  v_nova_qtd numeric(12, 2);
begin
  if not public.is_admin() then
    raise exception 'Apenas o Admin do app pode estornar movimentações.';
  end if;

  select * into v_mov
  from public.movimentacoes
  where id = p_movimentacao_id
  for update;

  if not found then
    raise exception 'Movimentação não encontrada.';
  end if;

  select * into v_material
  from public.materiais
  where id = v_mov.material_id
  for update;

  if v_mov.tipo = 'saida' then
    v_nova_qtd := v_material.quantidade_atual + v_mov.quantidade;
  else
    if v_material.quantidade_atual < v_mov.quantidade then
      raise exception 'Não é possível estornar esta entrada pois parte do material já saiu do estoque.';
    end if;
    v_nova_qtd := v_material.quantidade_atual - v_mov.quantidade;
  end if;

  update public.materiais
  set quantidade_atual = v_nova_qtd
  where id = v_mov.material_id;

  delete from public.movimentacoes where id = p_movimentacao_id;
end;
$$;

-- ============================================================================
-- 7. SEGURANÇA EM NÍVEL DE LINHA (ROW LEVEL SECURITY - RLS)
-- ============================================================================
-- Obrigatório para usar a chave pública (anon/publishable) no GitHub Pages com segurança!

alter table public.profiles enable row level security;
alter table public.funcionarios enable row level security;
alter table public.materiais enable row level security;
alter table public.movimentacoes enable row level security;

-- Policies: profiles
drop policy if exists "Perfis visíveis para usuários autenticados" on public.profiles;
create policy "Perfis visíveis para usuários autenticados"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Usuário atualiza próprio nome ou Admin atualiza qualquer perfil" on public.profiles;
create policy "Usuário atualiza próprio nome ou Admin atualiza qualquer perfil"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- Policies: funcionarios
drop policy if exists "Autenticados leem funcionários" on public.funcionarios;
create policy "Autenticados leem funcionários"
  on public.funcionarios for select
  to authenticated
  using (true);

drop policy if exists "Autenticados cadastram funcionários" on public.funcionarios;
create policy "Autenticados cadastram funcionários"
  on public.funcionarios for insert
  to authenticated
  with check (true);

drop policy if exists "Autenticados atualizam funcionários" on public.funcionarios;
create policy "Autenticados atualizam funcionários"
  on public.funcionarios for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Apenas Admin exclui funcionários" on public.funcionarios;
create policy "Apenas Admin exclui funcionários"
  on public.funcionarios for delete
  to authenticated
  using (public.is_admin());

-- Policies: materiais
drop policy if exists "Autenticados leem materiais" on public.materiais;
create policy "Autenticados leem materiais"
  on public.materiais for select
  to authenticated
  using (true);

drop policy if exists "Autenticados cadastram materiais" on public.materiais;
create policy "Autenticados cadastram materiais"
  on public.materiais for insert
  to authenticated
  with check (true);

drop policy if exists "Autenticados atualizam materiais" on public.materiais;
create policy "Autenticados atualizam materiais"
  on public.materiais for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Apenas Admin exclui materiais" on public.materiais;
create policy "Apenas Admin exclui materiais"
  on public.materiais for delete
  to authenticated
  using (public.is_admin());

-- Policies: movimentacoes
drop policy if exists "Autenticados leem movimentações" on public.movimentacoes;
create policy "Autenticados leem movimentações"
  on public.movimentacoes for select
  to authenticated
  using (true);

drop policy if exists "Autenticados registram movimentações" on public.movimentacoes;
create policy "Autenticados registram movimentações"
  on public.movimentacoes for insert
  to authenticated
  with check (auth.uid() is not null);

drop policy if exists "Apenas Admin exclui movimentações" on public.movimentacoes;
create policy "Apenas Admin exclui movimentações"
  on public.movimentacoes for delete
  to authenticated
  using (public.is_admin());

-- Suporte a saída múltipla atômica (vários itens na mesma saída)
alter table public.movimentacoes add column if not exists grupo_id uuid;
create index if not exists idx_movimentacoes_grupo on public.movimentacoes (grupo_id) where grupo_id is not null;

create or replace function public.registrar_saida_multipla(
  p_funcionario_id uuid,
  p_itens jsonb,
  p_observacao text default null,
  p_data_movimentacao timestamptz default now()
)
returns setof public.movimentacoes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_grupo_id uuid := gen_random_uuid();
  v_data timestamptz := coalesce(p_data_movimentacao, now());
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
  v_item record;
  v_check record;
  v_material public.materiais;
  v_mov public.movimentacoes;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Usuário não autenticado.'; end if;
  if p_funcionario_id is null then raise exception 'Selecione o funcionário responsável pela retirada.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione pelo menos um item na saída.';
  end if;

  for v_item in
    select (elem ->> 'material_id')::uuid as material_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    if v_item.material_id is null then raise exception 'Selecione o material em todos os itens.'; end if;
    if v_item.quantidade is null or v_item.quantidade <= 0 then raise exception 'Todas as quantidades devem ser maiores que zero.'; end if;
  end loop;

  for v_check in
    select (elem ->> 'material_id')::uuid as material_id, sum((elem ->> 'quantidade')::numeric(12, 2)) as total_qtd
    from jsonb_array_elements(p_itens) as elem
    group by 1
    order by 1
  loop
    select * into v_material from public.materiais where id = v_check.material_id for update;
    if not found then raise exception 'Um dos materiais selecionados não foi encontrado.'; end if;
    if v_material.quantidade_atual < v_check.total_qtd then
      raise exception 'Estoque insuficiente para "%". Solicitado: % %, disponível: % %.',
        v_material.nome, v_check.total_qtd, v_material.unidade, v_material.quantidade_atual, v_material.unidade;
    end if;
    update public.materiais set quantidade_atual = quantidade_atual - v_check.total_qtd where id = v_check.material_id;
  end loop;

  for v_item in
    select (elem ->> 'material_id')::uuid as material_id, (elem ->> 'quantidade')::numeric(12, 2) as quantidade
    from jsonb_array_elements(p_itens) as elem
  loop
    insert into public.movimentacoes (
      tipo, material_id, quantidade, funcionario_id, fornecedor, observacao, registrado_por, data_movimentacao, grupo_id
    ) values (
      'saida', v_item.material_id, v_item.quantidade, p_funcionario_id, null, v_obs, v_user_id, v_data, v_grupo_id
    )
    returning * into v_mov;
    return next v_mov;
  end loop;
  return;
end;
$$;

-- Permissões de execução das funções RPC para usuários autenticados
grant execute on function public.registrar_movimentacao(text, uuid, numeric, uuid, text, text, timestamptz) to authenticated;
grant execute on function public.registrar_saida_multipla(uuid, jsonb, text, timestamptz) to authenticated;
grant execute on function public.estornar_movimentacao(uuid) to authenticated;

-- ============================================================================
-- DICA EXTRA (OPCIONAL):
-- Caso queira promover um usuário específico para Admin manualmente depois:
--   update public.profiles set cargo = 'admin' where email = 'seuemail@gmail.com';
-- ============================================================================
