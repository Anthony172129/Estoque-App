/**
 * Service Worker do Estoque-App (PWA instalável no celular).
 * Usa estratégia Network-First para sempre buscar atualizações do GitHub Pages
 * quando online e oferecer fallback do cache quando offline.
 */

const CACHE_NAME = 'estoque-app-v8';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './js/categoriasUi.js',
  './js/config.js',
  './js/dataService.js',
  './js/epiView.js',
  './js/producaoView.js',
  './js/relatorioView.js',
  './js/tubosView.js',
  './js/icons.js',
  './js/roles.js',
  './js/theme.js',
  './js/ui.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Nunca intercepta chamadas à API do Supabase
  if (url.hostname.includes('supabase.co')) return;

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
    );
  }
});
