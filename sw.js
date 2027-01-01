const CACHE_NAME = 'utbk-pk-v19';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/theme.css',
  './css/home.css',
  './js/config.js',
  './js/store.js',
  './js/charts.js',
  './js/views.js',
  './js/calendar.js',
  './js/news.js',
  './js/home.js',
  './js/app.js',
  './icons/favicon.svg',
  './assets/loading/Load.jpg',
];

const IMMUTABLE_CDN_HOSTS = new Set([
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
]);

const SWR_CDN_HOSTS = new Set([
  'fonts.googleapis.com',
  'cdn.tailwindcss.com',
]);

function isCacheable(response, allowOpaque = false) {
  if (!response) return false;
  if (response.type === 'opaque') return allowOpaque;
  return response.ok && response.status === 200;
}

function putInCache(cacheKey, response) {
  const clone = response.clone();
  return caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, clone)).catch(() => {});
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // 1. Lewati seluruh API dinamis (Firebase, Auth, GitHub API)
  const isDynamicApi =
    url.hostname === 'api.github.com' ||
    url.hostname.endsWith('firebasedatabase.app') ||
    url.hostname === 'identitytoolkit.googleapis.com' ||
    url.hostname === 'securetoken.googleapis.com';
  if (isDynamicApi) return;

  const isSameOrigin = url.origin === self.location.origin;
  const isLocalDev = url.hostname === 'localhost' || url.hostname === '127.0.0.1';

  // 2. Feed berita: Network-First agar berita selalu segar, fallback cache saat offline
  if (isSameOrigin && url.pathname.endsWith('/data/news.json')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheable(response)) {
            event.waitUntil(putInCache('./data/news.json', response));
          }
          return response;
        })
        .catch(() => caches.match('./data/news.json'))
    );
    return;
  }

  // 3. Aset lintas-domain: hanya cache CDN penting, lewati thumbnail berita luar agar storage tidak membengkak
  if (!isSameOrigin) {
    if (IMMUTABLE_CDN_HOSTS.has(url.hostname)) {
      // Cache-First untuk file font .woff2 dan Chart.js berversi tetap
      event.respondWith(
        caches.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (isCacheable(response, true)) {
              event.waitUntil(putInCache(request, response));
            }
            return response;
          });
        })
      );
      return;
    }

    if (SWR_CDN_HOSTS.has(url.hostname)) {
      // Stale-While-Revalidate untuk CSS Google Fonts & Tailwind CDN
      event.respondWith(
        caches.match(request).then((cached) => {
          const networkPromise = fetch(request)
            .then((response) => {
              if (isCacheable(response, true)) {
                event.waitUntil(putInCache(request, response));
              }
              return response;
            })
            .catch(() => cached);
          return cached || networkPromise;
        })
      );
      return;
    }

    // Host pihak ketiga lain (gambar berita eksternal, dll.) serahkan ke HTTP cache bawaan browser
    return;
  }

  // 4. Navigasi HTML: Network-First + fallback index.html saat offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheable(response)) {
            event.waitUntil(putInCache('./index.html', response));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 5. Gambar lokal (assets/ & icons/): Cache-First (instan, tanpa unduh ulang tiap buka)
  const isLocalMedia =
    request.destination === 'image' ||
    /\.(?:jpg|jpeg|png|webp|svg|avif|ico)$/i.test(url.pathname);

  if (isLocalMedia) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (isCacheable(response)) {
            event.waitUntil(putInCache(request, response));
          }
          return response;
        });
      })
    );
    return;
  }

  // 6. CSS, JS & Manifest lokal:
  //    - Di localhost: Network-First agar perubahan kode di VS Code langsung terlihat
  //    - Di produksi: Stale-While-Revalidate agar terbuka instan lalu update diam-diam
  if (isLocalDev) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheable(response)) {
            event.waitUntil(putInCache(request, response));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkPromise = fetch(request)
        .then((response) => {
          if (isCacheable(response)) {
            event.waitUntil(putInCache(request, response));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkPromise;
    })
  );
});