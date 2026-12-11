-- ============================================================================
-- IMPORTAÇÃO DE MATERIAIS DA PLANILHA EXCEL (36 ITENS)
-- ============================================================================
-- Como usar:
-- 1. Acesse o Supabase -> SQL Editor -> New query
-- 2. Cole todo este SQL e clique em "Run"
--
-- Comportamento seguro:
-- - Preenche apenas: nome, categoria, unidade de medida e quantidade
-- - Itens que já existem em `public.materiais` (mesmo nome) são IGNORADOS e NÃO alterados
-- - Também registra a entrada inicial no Histórico de Entradas para cada novo item
-- - Ao final, exibe uma tabela mostrando quais foram Inseridos e quais foram Ignorados
-- ============================================================================

with planilha (nome, categoria, unidade, quantidade) as (
  values
    ('Disco de Corte', 'Material', 'un', 11::numeric),
    ('Disco Diamantado', 'Material', 'un', 10::numeric),
    ('Disco de Desbaste', 'Material', 'un', 2::numeric),
    ('Prego 15x18', 'Material', 'kg', 50::numeric),
    ('Prego 18x27', 'Material', 'kg', 50::numeric),
    ('Arame Farpado 500m', 'Material', 'un', 10::numeric),
    ('Grampos 7/8x9', 'Material', 'kg', 100::numeric),
    ('Vaselina Solida', 'Material', 'un', 5::numeric),
    ('Vaselina Solida Pam', 'Material', 'un', 15::numeric),
    ('Pasta Lubrificante', 'Material', 'kg', 200::numeric),
    ('Adesivo Pu 40', 'Material', 'un', 2::numeric),
    ('Extintor ABC LV2', 'Material', 'un', 9::numeric),
    ('Extintor ABC LV3', 'Material', 'un', 2::numeric),
    ('Extintor BC LV2', 'Material', 'un', 8::numeric),
    ('Porca M20-2,5m', 'Material', 'pct', 3::numeric),
    ('Porca M16-2,0m', 'Material', 'pct', 2::numeric),
    ('Porca M24-3,0m', 'Material', 'pct', 1::numeric),
    ('Arruela M16', 'Material', 'pct', 2::numeric),
    ('Arruela M20', 'Material', 'pct', 1::numeric),
    ('Parafuso Sext. CL 5,8m 24-3,0', 'Material', 'pct', 1::numeric),
    ('Parafuso Sext. CL 5,8m 20-2,5', 'Material', 'pct', 3::numeric),
    ('Parafuso Sext. CL 5,8m 16-2,0', 'Material', 'pct', 2::numeric),
    ('Parafuso Sext. CL 8,8m 20-2,5', 'Material', 'pct', 1::numeric),
    ('Parafuso Sext. CL 8,8m 16-2,0', 'Material', 'pct', 4::numeric),
    ('Lona Preta', 'Material', 'm', 1::numeric),
    ('Tela Verde', 'Material', 'un', 2::numeric),
    ('Mangueira Azul', 'Material', 'm', 1::numeric),
    ('Tela Laranja', 'Material', 'un', 6::numeric),
    ('Tr Led 200W', 'Material', 'un', 10::numeric),
    ('Painel Slim', 'Material', 'un', 53::numeric),
    ('Folha de Oficio', 'Material', 'pct', 10::numeric),
    ('Anel de Vedação DN50', 'Material', 'pct', 1::numeric),
    ('Anel de Vedação DN80', 'Material', 'pct', 1::numeric),
    ('Anel de Vedação DN100', 'Material', 'pct', 3::numeric),
    ('Anel de Vedação DN200', 'Material', 'pct', 3::numeric),
    ('Anel de Vedação DN300', 'Material', 'pct', 2::numeric)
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
),
entradas_iniciais as (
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
    'Estoque inicial importado da planilha',
    i.created_by
  from inseridos i
  where i.quantidade_atual > 0
  returning material_id
)
select
  p.nome as material,
  p.categoria,
  p.unidade,
  p.quantidade,
  case
    when i.id is not null then 'Inserido'
    else 'Ignorado (já existia)'
  end as status
from planilha p
left join inseridos i on lower(trim(i.nome)) = lower(trim(p.nome));
