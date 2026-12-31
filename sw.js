const CACHE_NAME = 'utbk-pk-v13';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/theme.css',
  './js/config.js',
  './js/store.js',
  './js/charts.js',
  './js/views.js',
  './js/calendar.js',
  './js/news.js',
  './js/app.js',
  './icons/favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (!url.protocol.startsWith('http')) return;

  const isDynamicApi =
    url.hostname === 'api.github.com' ||
    url.hostname.endsWith('firebasedatabase.app') ||
    url.hostname === 'identitytoolkit.googleapis.com' ||
    url.hostname === 'securetoken.googleapis.com';
  if (isDynamicApi) return;

  if (url.pathname.endsWith('/data/news.json')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./data/news.json', clone));
          }
          return response;
        })
        .catch(() => caches.match('./data/news.json'))
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && (response.ok || response.type === 'opaque')) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});