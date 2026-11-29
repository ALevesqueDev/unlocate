/**
 * Offline support: the app keeps working in airplane mode, which also proves it needs no server.
 * Network first (always the latest version), cache as the fallback.
 */
const CACHE = 'unlocate-v1';
const FILES = ['./', 'index.html', 'src/app.js', 'src/scrub.js', 'src/exif.js', 'src/sample.js', 'src/styles.css'];

self.addEventListener('install', (event) => event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(fetch(event.request)
    .then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      return response;
    })
    .catch(() => caches.match(event.request)));
});
