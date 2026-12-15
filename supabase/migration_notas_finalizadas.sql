-- ============================================================================
-- MIGRAÇÃO: ABA "FINALIZADAS" NAS NOTAS DE SAÍDA (public.saidas)
-- ============================================================================
-- Instruções:
-- 1. Acesse o painel do Supabase -> SQL Editor -> New query
-- 2. Cole todo este código e clique em "Run"
-- 3. Confirme que aparece "Success. No rows returned" em verde
-- ============================================================================

alter table public.saidas
  add column if not exists finalizada boolean not null default false,
  add column if not exists finalizada_em timestamptz;

create index if not exists idx_saidas_finalizada_data
  on public.saidas (finalizada, data_saida desc);
