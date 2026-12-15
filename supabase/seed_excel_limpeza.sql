-- ============================================================================
-- IMPORTAÇÃO DE PRODUTOS DE LIMPEZA DA PLANILHA EXCEL (23 ITENS)
-- ============================================================================
-- Como usar:
-- 1. Acesse o Supabase -> SQL Editor -> New query
-- 2. Cole todo este SQL e clique em "Run"
--
-- Comportamento seguro:
-- - Preenche nome, categoria ('Limpeza'), unidade de medida e quantidade
-- - Itens que já existem em `public.materiais` (mesmo nome) são IGNORADOS e NÃO alterados
-- - Registra a entrada inicial no Histórico de Entradas para cada novo item
-- - Cria e vincula automaticamente a categoria 'Limpeza' na Sidebar (se a tabela categorias existir)
-- ============================================================================

with planilha (nome, categoria, unidade, quantidade) as (
  values
    ('Alcool', 'Limpeza', 'L', 18::numeric),
    ('Bombril', 'Limpeza', 'un', 36::numeric),
    ('Aguá Sanitaria', 'Limpeza', 'L', 40::numeric),
    ('Detergente', 'Limpeza', 'L', 15::numeric),
    ('Desinfetante', 'Limpeza', 'L', 90::numeric),
    ('Sabão em Pó', 'Limpeza', 'un', 88::numeric),
    ('Bom Ar', 'Limpeza', 'un', 10::numeric),
    ('Pedra Sanitaria', 'Limpeza', 'un', 102::numeric),
    ('Papel Toalha Interfolhado', 'Limpeza', 'pct', 5::numeric),
    ('Flanela', 'Limpeza', 'un', 7::numeric),
    ('Cabo', 'Limpeza', 'un', 12::numeric),
    ('Rodo', 'Limpeza', 'un', 6::numeric),
    ('Vassoura', 'Limpeza', 'un', 6::numeric),
    ('Bucha', 'Limpeza', 'un', 26::numeric),
    ('Papel Higienico', 'Limpeza', 'pct', 26::numeric),
    ('Copos descartaveis', 'Limpeza', 'pct', 50::numeric),
    ('Copos de papel', 'Limpeza', 'pct', 10::numeric),
    ('Pano de chão', 'Limpeza', 'un', 14::numeric),
    ('Pano de prato', 'Limpeza', 'un', 9::numeric),
    ('Sacola de Lixo 20L', 'Limpeza', 'pct', 5::numeric),
    ('Sacola de Lixo 60L', 'Limpeza', 'pct', 4::numeric),
    ('Sacola de Lixo 100L', 'Limpeza', 'pct', 4::numeric),
    ('Amaciante', 'Limpeza', 'L', 24::numeric)
),
admin_user as (
  select id from public.profiles where cargo = 'admin' order by created_at asc limit 1
),
inseridos as (
  insert into public.materiais (
    nome,
    categoria,
    unidade,
    quantidade_atual,
    created_by
  )
  select
    p.nome,
    p.categoria,
    p.unidade,
    p.quantidade,
    (select id from admin_user)
  from planilha p
  where not exists (
    select 1
    from public.materiais m
    where lower(trim(m.nome)) = lower(trim(p.nome))
  )
  returning id, nome, quantidade_atual, created_by
)
insert into public.movimentacoes (
  tipo,
  material_id,
  quantidade,
  fornecedor,
  observacao,
  registrado_por
)
select
  'entrada',
  i.id,
  i.quantidade_atual,
  'Importação Excel',
  'Estoque inicial importado da planilha (Limpeza)',
  i.created_by
from inseridos i
where i.quantidade_atual > 0;

-- Vincula automaticamente à categoria 'Limpeza' na tabela public.categorias (se já criada)
do $$
declare
  v_cat_id uuid;
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'categorias'
  ) and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'materiais' and column_name = 'categoria_id'
  ) then
    insert into public.categorias (escopo, nome)
    values ('material', 'Limpeza')
    on conflict (escopo, lower(trim(nome))) do nothing;

    select id into v_cat_id
    from public.categorias
    where escopo = 'material' and lower(trim(nome)) = 'limpeza'
    limit 1;

    if v_cat_id is not null then
      update public.materiais
      set categoria_id = v_cat_id
      where categoria_id is null
        and lower(trim(categoria)) = 'limpeza';
    end if;
  end if;
end $$;

-- Exibe os produtos de Limpeza cadastrados no Estoque
select
  nome as material,
  categoria,
  unidade,
  quantidade_atual as quantidade
from public.materiais
where lower(trim(categoria)) = 'limpeza'
order by nome;
