/* The build substitutes an immutable version and an allowlist of public static assets. */
const PREFIX = 'nexo-static-';
const CACHE = PREFIX + __VERSION__;
const OFFLINE = ['/offline.html', '/offline.js', '/brand.svg', '/favicon.svg'];
const STATIC = new Set(__STATIC_ASSETS__.concat(OFFLINE));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(OFFLINE)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/api') return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, { cache: 'no-store' }).catch(async () =>
      (await (await caches.open(CACHE)).match('/offline.html')) ?? new Response('Sin conexión. Intenta nuevamente cuando recuperes Internet.', {status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})
    ));
    return;
  }
  if (url.search || !STATIC.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic' && !response.redirected) {
      try { await cache.put(request, response.clone()); } catch { /* Storage quotas must not prevent loading. */ }
    }
    return response;
  })());
});

