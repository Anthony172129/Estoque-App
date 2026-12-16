-- ============================================================================
-- MIGRAÇÃO: KITS VARIADOS (SMS) + MÓDULO PRODUÇÃO (REQUISIÇÕES / EQUIPES)
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme que aparece "Success. No rows returned" em verde
-- ============================================================================

-- ============================================================================
-- 1. SMS -> KITS: SUPORTE A ITENS FIXOS E ITENS VARIADOS (CATEGORIA/SUBCATEGORIA)
-- ============================================================================
do $$
declare
  v_constraint_name text;
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'epi_kit_itens'
  ) then
    -- Permite epi_id nulo para itens variados (definidos por categoria/subcategoria)
    alter table public.epi_kit_itens
      alter column epi_id drop not null;

    -- Remove constraint unique antiga (kit_id, epi_id) se existir
    for v_constraint_name in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public'
        and t.relname = 'epi_kit_itens'
        and c.contype = 'u'
    loop
      execute format('alter table public.epi_kit_itens drop constraint if exists %I', v_constraint_name);
    end loop;

    alter table public.epi_kit_itens
      add column if not exists tipo text not null default 'fixo',
      add column if not exists categoria_id uuid references public.categorias(id) on delete set null,
      add column if not exists subcategoria_id uuid references public.subcategorias(id) on delete set null,
      add column if not exists categoria_nome text,
      add column if not exists subcategoria_nome text;

    -- Garante check de tipo válido
    if not exists (
      select 1 from pg_constraint
      where conname = 'epi_kit_itens_tipo_check'
    ) then
      alter table public.epi_kit_itens
        add constraint epi_kit_itens_tipo_check check (tipo in ('fixo', 'variado'));
    end if;

    -- Evita EPI fixo duplicado no mesmo kit, mantendo múltiplos itens variados permitidos
    create unique index if not exists idx_epi_kit_itens_fixo_uniq
      on public.epi_kit_itens (kit_id, epi_id)
      where tipo = 'fixo' and epi_id is not null;
  end if;
end $$;

-- ============================================================================
-- 2. COLABORADORES: VÍNCULO COM ENCARREGADO (FRENTE) E EMPRÉSTIMO
-- ============================================================================
alter table public.funcionarios
  add column if not exists encarregado_id uuid references public.profiles(id) on delete set null,
  add column if not exists emprestado_para_id uuid references public.profiles(id) on delete set null;

create index if not exists idx_funcionarios_encarregado on public.funcionarios (encarregado_id);
create index if not exists idx_funcionarios_emprestado on public.funcionarios (emprestado_para_id);

-- ============================================================================
-- 3. PRODUÇÃO -> ESTOQUE: LEITURA DE EPIS PARA SUPERVISOR E ENCARREGADO
-- ============================================================================
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'epis'
  ) then
    drop policy if exists "Producao visualiza estoque de EPIs" on public.epis;
    create policy "Producao visualiza estoque de EPIs"
      on public.epis for select
      to authenticated
      using (
        exists (
          select 1 from public.profiles p
          where p.id = auth.uid()
            and p.ativo = true
            and p.cargo in ('admin', 'almoxarife', 'tecnico_seguranca', 'supervisor', 'encarregado')
        )
      );
  end if;
end $$;

-- ============================================================================
-- 4. PRODUÇÃO -> REQUISIÇÕES (PEDIDOS DE FERRAMENTAS, MATERIAIS OU OUTROS)
-- ============================================================================
create table if not exists public.producao_requisicoes (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  solicitante_id uuid references public.profiles(id) on delete set null default auth.uid(),
  solicitante_nome text,
  frente_obra text,
  prioridade text not null default 'normal' check (prioridade in ('normal', 'urgente')),
  status text not null default 'pendente' check (status in ('pendente', 'aprovada', 'atendida', 'cancelada')),
  observacao text,
  resposta_almoxarifado text,
  atendido_por uuid references public.profiles(id) on delete set null,
  atendido_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_producao_req_status_data
  on public.producao_requisicoes (status, created_at desc);

create index if not exists idx_producao_req_solicitante
  on public.producao_requisicoes (solicitante_id, created_at desc);

drop trigger if exists trg_producao_req_updated_at on public.producao_requisicoes;
create trigger trg_producao_req_updated_at
  before update on public.producao_requisicoes
  for each row execute function public.set_updated_at();

create table if not exists public.producao_requisicao_itens (
  id uuid primary key default gen_random_uuid(),
  requisicao_id uuid not null references public.producao_requisicoes(id) on delete cascade,
  origem text not null default 'material' check (origem in ('material', 'epi', 'outro')),
  material_id uuid references public.materiais(id) on delete set null,
  epi_id uuid,
  descricao text not null,
  unidade text not null default 'un',
  quantidade numeric(12, 2) not null check (quantidade > 0),
  observacao text,
  ordem integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_producao_req_itens_req
  on public.producao_requisicao_itens (requisicao_id, ordem);

-- Políticas RLS para Produção -> Requisições
alter table public.producao_requisicoes enable row level security;
alter table public.producao_requisicao_itens enable row level security;

drop policy if exists "Autenticados visualizam requisicoes" on public.producao_requisicoes;
create policy "Autenticados visualizam requisicoes"
  on public.producao_requisicoes for select
  to authenticated
  using (true);

drop policy if exists "Autenticados criam requisicoes" on public.producao_requisicoes;
create policy "Autenticados criam requisicoes"
  on public.producao_requisicoes for insert
  to authenticated
  with check (true);

drop policy if exists "Autenticados atualizam requisicoes" on public.producao_requisicoes;
create policy "Autenticados atualizam requisicoes"
  on public.producao_requisicoes for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Autenticados removem requisicoes" on public.producao_requisicoes;
create policy "Autenticados removem requisicoes"
  on public.producao_requisicoes for delete
  to authenticated
  using (true);

drop policy if exists "Autenticados visualizam itens de requisicoes" on public.producao_requisicao_itens;
create policy "Autenticados visualizam itens de requisicoes"
  on public.producao_requisicao_itens for select
  to authenticated
  using (true);

drop policy if exists "Autenticados criam itens de requisicoes" on public.producao_requisicao_itens;
create policy "Autenticados criam itens de requisicoes"
  on public.producao_requisicao_itens for insert
  to authenticated
  with check (true);

drop policy if exists "Autenticados atualizam itens de requisicoes" on public.producao_requisicao_itens;
create policy "Autenticados atualizam itens de requisicoes"
  on public.producao_requisicao_itens for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Autenticados removem itens de requisicoes" on public.producao_requisicao_itens;
create policy "Autenticados removem itens de requisicoes"
  on public.producao_requisicao_itens for delete
  to authenticated
  using (true);
