/**
 * Configuração de conexão com o Supabase.
 *
 * Para conectar seu banco de dados na produção (GitHub Pages):
 * 1. Abra o painel do Supabase -> Project Settings -> API (ou API Keys).
 * 2. Copie a "Project URL" e cole em SUPABASE_URL abaixo.
 * 3. Copie a chave pública "anon" / "publishable" e cole em SUPABASE_ANON_KEY abaixo.
 *
 * IMPORTANTE: Nunca coloque a chave "service_role" / "secret" aqui!
 * A chave pública (anon/publishable) é segura no frontend porque o schema.sql
 * ativa Row Level Security (RLS) em todas as tabelas.
 */

export const DEFAULT_SUPABASE_CONFIG = {
  SUPABASE_URL: 'https://msedwizunbpqhictqayd.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_sA5Qki9o_5KcJUonGhlr4Q_ClxmTIko',
};

const STORAGE_KEY = 'estoque_app_supabase_config';

export function getSupabaseConfig() {
  const defaultUrl = (DEFAULT_SUPABASE_CONFIG.SUPABASE_URL || '').trim();
  const defaultKey = (DEFAULT_SUPABASE_CONFIG.SUPABASE_ANON_KEY || '').trim();

  if (defaultUrl && defaultKey) {
    return {
      url: defaultUrl,
      anonKey: defaultKey,
      source: 'file',
    };
  }

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && saved.url && saved.anonKey) {
      return {
        url: saved.url.trim(),
        anonKey: saved.anonKey.trim(),
        source: 'localStorage',
      };
    }
  } catch {
    // Ignora storage inválido
  }

  return {
    url: '',
    anonKey: '',
    source: 'none',
  };
}

export function saveLocalSupabaseConfig(url, anonKey) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      url: url.trim(),
      anonKey: anonKey.trim(),
    })
  );
}

export function clearLocalSupabaseConfig() {
  localStorage.removeItem(STORAGE_KEY);
}
