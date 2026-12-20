/* Everything Beauty lightweight PWA service worker (network-first, zero stale cache) */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Always let API, auth, payment, and HTML navigation hit live network cleanly
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});
