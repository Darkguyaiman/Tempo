// Tempo service worker: makes the app installable and shows a friendly page when offline.
// Pages and data always come from the network; no class, lecturer or credit records are cached.
const CACHE = 'tempo-shell-v1';
const SHELL = ['/offline', '/assets/offline.css', '/assets/app-icon-192.png', '/assets/manrope.woff2'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => event.waitUntil(Promise.all([
  self.clients.claim(),
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('tempo-shell-') && key !== CACHE).map(key => caches.delete(key)))),
])));

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline')));
    return;
  }
  const url = new URL(request.url);
  if (url.origin === self.location.origin && SHELL.includes(url.pathname)) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
  }
});
