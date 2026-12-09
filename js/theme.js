/**
 * Controle de Tema (Padrão do Dispositivo / Claro / Escuro).
 * Por padrão usa 'system', acompanhando automaticamente o tema do dispositivo.
 */

const THEME_STORAGE_KEY = 'estoque_app_theme';
const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

let listeners = [];

export function getThemePreference() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark' || saved === 'system') {
    return saved;
  }
  return 'system';
}

export function getSystemTheme() {
  return mediaQuery.matches ? 'dark' : 'light';
}

export function getResolvedTheme(pref = getThemePreference()) {
  return pref === 'system' ? getSystemTheme() : pref;
}

export function applyTheme(pref = getThemePreference()) {
  const resolved = getResolvedTheme(pref);
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.setAttribute('data-theme-pref', pref);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#0D1117' : '#F6F7F9');
  }

  listeners.forEach((fn) => fn({ preference: pref, resolved }));
}

export function setThemePreference(pref) {
  const valid = pref === 'light' || pref === 'dark' ? pref : 'system';
  localStorage.setItem(THEME_STORAGE_KEY, valid);
  applyTheme(valid);
}

export function onThemeChange(callback) {
  listeners.push(callback);
  return () => {
    listeners = listeners.filter((fn) => fn !== callback);
  };
}

export function initTheme() {
  applyTheme(getThemePreference());

  const handleMediaChange = () => {
    if (getThemePreference() === 'system') {
      applyTheme('system');
    }
  };

  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', handleMediaChange);
  } else if (typeof mediaQuery.addListener === 'function') {
    mediaQuery.addListener(handleMediaChange);
  }
}
