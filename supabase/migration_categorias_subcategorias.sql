-- ============================================================================
-- MIGRAÇÃO: CATEGORIAS E SUBCATEGORIAS (ESTOQUE DE MATERIAIS E SMS/EPI)
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme que aparece "Success. No rows returned" em verde
-- ============================================================================

-- 1. Tabela de Categorias (separadas por escopo: 'material' ou 'epi')
create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  escopo text not null check (escopo in ('material', 'epi')),
  nome text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_categorias_escopo_nome_uniq
  on public.categorias (escopo, lower(trim(nome)));

create index if not exists idx_categorias_escopo
  on public.categorias (escopo, nome);

drop trigger if exists trg_categorias_updated_at on public.categorias;
create trigger trg_categorias_updated_at
  before update on public.categorias
  for each row execute function public.set_updated_at();

-- 2. Tabela de Subcategorias (pertencentes a uma Categoria)
create table if not exists public.subcategorias (
  id uuid primary key default gen_random_uuid(),
  categoria_id uuid not null references public.categorias(id) on delete cascade,
  nome text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_subcategorias_cat_nome_uniq
  on public.subcategorias (categoria_id, lower(trim(nome)));

create index if not exists idx_subcategorias_categoria
  on public.subcategorias (categoria_id, nome);

drop trigger if exists trg_subcategorias_updated_at on public.subcategorias;
create trigger trg_subcategorias_updated_at
  before update on public.subcategorias
  for each row execute function public.set_updated_at();

-- 3. Colunas de ligação em public.materiais
alter table public.materiais
  add column if not exists categoria_id uuid references public.categorias(id) on delete set null,
  add column if not exists subcategoria_id uuid references public.subcategorias(id) on delete set null,
  add column if not exists subcategoria text;

create index if not exists idx_materiais_categoria_id on public.materiais (categoria_id);
create index if not exists idx_materiais_subcategoria_id on public.materiais (subcategoria_id);

-- 4. Colunas de ligação em public.epis (se a tabela já existir)
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'epis'
  ) then
    alter table public.epis
      add column if not exists categoria text,
      add column if not exists categoria_id uuid references public.categorias(id) on delete set null,
      add column if not exists subcategoria text,
      add column if not exists subcategoria_id uuid references public.subcategorias(id) on delete set null;

    create index if not exists idx_epis_categoria_id on public.epis (categoria_id);
    create index if not exists idx_epis_subcategoria_id on public.epis (subcategoria_id);
  end if;
end $$;

-- 5. Políticas de segurança (RLS)
alter table public.categorias enable row level security;
alter table public.subcategorias enable row level security;

drop policy if exists "Autenticados visualizam categorias" on public.categorias;
create policy "Autenticados visualizam categorias"
  on public.categorias for select
  to authenticated
  using (true);

drop policy if exists "Autenticados criam categorias" on public.categorias;
create policy "Autenticados criam categorias"
  on public.categorias for insert
  to authenticated
  with check (true);

drop policy if exists "Autenticados atualizam categorias" on public.categorias;
create policy "Autenticados atualizam categorias"
  on public.categorias for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Autenticados removem categorias" on public.categorias;
create policy "Autenticados removem categorias"
  on public.categorias for delete
  to authenticated
  using (true);

drop policy if exists "Autenticados visualizam subcategorias" on public.subcategorias;
create policy "Autenticados visualizam subcategorias"
  on public.subcategorias for select
  to authenticated
  using (true);

drop policy if exists "Autenticados criam subcategorias" on public.subcategorias;
create policy "Autenticados criam subcategorias"
  on public.subcategorias for insert
  to authenticated
  with check (true);

drop policy if exists "Autenticados atualizam subcategorias" on public.subcategorias;
create policy "Autenticados atualizam subcategorias"
  on public.subcategorias for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Autenticados removem subcategorias" on public.subcategorias;
create policy "Autenticados removem subcategorias"
  on public.subcategorias for delete
  to authenticated
  using (true);

-- 6. Migração automática das categorias já existentes em public.materiais
insert into public.categorias (escopo, nome)
select distinct 'material', trim(m.categoria)
from public.materiais m
where m.categoria is not null
  and trim(m.categoria) <> ''
on conflict (escopo, lower(trim(nome))) do nothing;

update public.materiais m
set categoria_id = c.id
from public.categorias c
where c.escopo = 'material'
  and m.categoria_id is null
  and m.categoria is not null
  and lower(trim(m.categoria)) = lower(trim(c.nome));
