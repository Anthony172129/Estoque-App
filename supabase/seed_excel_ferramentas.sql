-- ============================================================================
-- IMPORTAÇÃO DE MATERIAIS DA PLANILHA EXCEL (40 ITENS)
-- ============================================================================
-- Como usar:
-- 1. Acesse o Supabase -> SQL Editor -> New query
-- 2. Cole todo este SQL e clique em "Run"
--
-- Comportamento seguro:
-- - Itens que já existem em `public.materiais` (mesmo nome) são IGNORADOS e NÃO alterados
-- - Novos itens são cadastrados com Categoria, Área (em Localização), Medida ('un') e Quantidade
-- - Também registra a entrada inicial no Histórico de Entradas para cada novo item
-- - Ao final, exibe uma tabela mostrando exatamente quais foram Inseridos e quais foram Ignorados
-- ============================================================================

with planilha (nome, categoria, area, unidade, quantidade) as (
  values
    ('Esmerilhadeira Angular', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Foice', 'Ferramenta', 'Geral', 'un', 3::numeric),
    ('Facão', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Marreta 1Kg', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Marreta 2Kg', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Martelo', 'Ferramenta', 'Geral', 'un', 7::numeric),
    ('Formão', 'Ferramenta', 'Carpintaria', 'un', 1::numeric),
    ('Pa de Bico', 'Ferramenta', 'Geral', 'un', 10::numeric),
    ('Pa Quadrada', 'Ferramenta', 'Geral', 'un', 10::numeric),
    ('Picareta', 'Ferramenta', 'Geral', 'un', 8::numeric),
    ('Enchada', 'Ferramenta', 'Geral', 'un', 8::numeric),
    ('Cavadeira', 'Ferramenta', 'Geral', 'un', 8::numeric),
    ('Alavanca', 'Ferramenta', 'Geral', 'un', 3::numeric),
    ('Trena', 'Ferramenta', 'Geral', 'un', 10::numeric),
    ('Sarrafo', 'Ferramenta', 'Alvenaria', 'un', 3::numeric),
    ('Serra Circular 220V', 'Ferramenta', 'Carpintaria', 'un', 1::numeric),
    ('Furadeira 220v', 'Ferramenta', 'Geral', 'un', 1::numeric),
    ('Martelete 220v', 'Ferramenta', 'Geral', 'un', 1::numeric),
    ('Desempenadeira de Madeira', 'Ferramenta', 'Alvenaria', 'un', 5::numeric),
    ('Desempenadeira de Metal', 'Ferramenta', 'Alvenaria', 'un', 4::numeric),
    ('Brocha', 'Ferramenta', 'Alvenaria', 'un', 2::numeric),
    ('Chave C/ 36', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Chave C/32', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Chave C/ 30', 'Ferramenta', 'Geral', 'un', 3::numeric),
    ('Chave C/24', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Chave C/19', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Chave C/13', 'Ferramenta', 'Geral', 'un', 1::numeric),
    ('Carrinho de Mão', 'Ferramenta', 'Geral', 'un', 4::numeric),
    ('Cinta 10T', 'Ferramenta', 'Munck/Segurança', 'un', 2::numeric),
    ('Aplicador de Silicone', 'Ferramenta', 'Geral', 'un', 1::numeric),
    ('Peneira', 'Ferramenta', 'Alvenaria', 'un', 2::numeric),
    ('Torquesa', 'Ferramenta', 'Geral', 'un', 4::numeric),
    ('Mangueira de Nivel', 'Ferramenta', 'Geral', 'un', 1::numeric),
    ('Espatula', 'Ferramenta', 'Geral', 'un', 2::numeric),
    ('Colher', 'Ferramenta', 'Alvenaria', 'un', 2::numeric),
    ('Chave de Entortar Ferro 3/8', 'Ferramenta', 'Armador', 'un', 3::numeric),
    ('Chave de Entortar Ferro 5/16', 'Ferramenta', 'Armador', 'un', 4::numeric),
    ('Alicate', 'Ferramenta', 'Geral', 'un', 1::numeric),
    ('Vibrador', 'Ferramenta', 'Alvenaria', 'un', 2::numeric),
    ('Mangote', 'Ferramenta', 'Alvenaria', 'un', 2::numeric)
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
    estoque_minimo,
    localizacao,
    created_by
  )
  select
    p.nome,
    p.categoria,
    p.unidade,
    p.quantidade,
    0,
    p.area,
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
  p.area,
  p.quantidade,
  case
    when i.id is not null then 'Inserido'
    else 'Ignorado (já existia)'
  end as status
from planilha p
left join inseridos i on lower(trim(i.nome)) = lower(trim(p.nome));
