// ============================================================
// SERVICE WORKER — Pharmacies de Garde Kiosk PWA
// Version: 2.0 | Auto-refresh 4x/day
// ============================================================

const CACHE_NAME = 'pharma-kiosk-v2';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg'
];

// ── Install: cache static assets ────────────────────────────
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

// ── Activate: clean old caches ──────────────────────────────
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// ── Fetch: serve from cache, update in background ───────────
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // For CORS proxy requests, always network-first
  if (url.hostname.includes('allorigins') || url.hostname.includes('inam')) {
    e.respondWith(fetch(e.request).catch(() => new Response('', { status: 503 })));
    return;
  }
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request))
  );
});

// ── Periodic Background Sync: 4x per day ────────────────────
self.addEventListener('periodicsync', e => {
  if (e.tag === 'refresh-pharmacies') {
    e.waitUntil(
      self.clients.matchAll().then(clients =>
        clients.forEach(c => c.postMessage({ type: 'FORCE_REFRESH' }))
      )
    );
  }
});

// ── Message handler ─────────────────────────────────────────
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
