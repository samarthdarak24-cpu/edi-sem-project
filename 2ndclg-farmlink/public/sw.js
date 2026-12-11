/*
 * KisanNexus offline shell + offline outbox service worker.
 *
 * - App shell (HTML/CSS/JS/icons/manifest) is precached on install.
 * - GET price/forecast API responses are network-first with a cached fallback,
 *   so a farmer can still see the last mandi/fair-price result without signal.
 * - A failed same-origin POST is broadcast to open clients. The app's outbox
 *   module (src/system/outbox.ts) persists it and replays it with an
 *   Idempotency-Key once the connection returns.
 */

const VERSION = 'v1';
const SHELL_CACHE = `kisanexus-shell-${VERSION}`;
const PRICE_CACHE = `kisanexus-prices-${VERSION}`;
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.svg',
  '/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== PRICE_CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

async function broadcast(message) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage(message);
}

function isPriceRequest(url) {
  const path = url.pathname.toLowerCase();
  return path.includes('price') || path.includes('forecast') || path.includes('mandi');
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set('X-From-Cache', '1');
      return new Response(cached.body, { status: 200, statusText: 'OK', headers });
    }
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    const cache = await caches.open(SHELL_CACHE);
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.method === 'POST') {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch (error) {
        // The browser lost the connection. Hand the payload to the app so it
        // can be replayed exactly once with an Idempotency-Key later.
        let body = '';
        try { body = await request.clone().text(); } catch { /* no body */ }
        await broadcast({ type: 'OUTBOX_FAILED', url: request.url, body }).catch(() => {});
        return new Response(
          JSON.stringify({ success: false, message: 'Saved offline — will retry when connected' }),
          { status: 503, headers: { 'Content-Type': 'application/json', 'X-Queued-Offline': '1' } },
        );
      }
    })());
    return;
  }

  if (request.method !== 'GET') return;

  if (isPriceRequest(url)) {
    event.respondWith(networkFirst(request, PRICE_CACHE));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        return (await caches.match(request))
          || (await caches.match('/index.html'))
          || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/assets/') || /\.(js|css|svg|png|jpe?g|webp|woff2?)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});

// Messages from the page (or from another SW client).
self.addEventListener('message', (event) => {
  const message = event.data || {};
  if (message.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (message.type === 'FLUSH_OUTBOX') {
    // The app owns the outbox (localStorage + Idempotency-Key). Ask every open
    // client to replay it; whichever is online will drain the shared queue.
    broadcast({ type: 'FLUSH_OUTBOX' }).catch(() => {});
    return;
  }
  if (message.type === 'OUTBOX_QUEUED') {
    broadcast({ type: 'OUTBOX_UPDATED', count: message.count }).catch(() => {});
  }
});

// Background sync where supported: nudge the page to flush when connectivity
// is restored, even if the tab was not focused at the time.
self.addEventListener('sync', (event) => {
  if (event.tag === 'kisanexus-outbox') {
    event.waitUntil(broadcast({ type: 'FLUSH_OUTBOX' }).catch(() => {}));
  }
});
