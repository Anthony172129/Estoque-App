-- ============================================================================
-- MIGRAÇÃO: CÓDIGO DE BARRAS NOS MATERIAIS
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme que aparece "Success. No rows returned" em verde
-- ============================================================================

alter table public.materiais
  add column if not exists codigo_barras text;
