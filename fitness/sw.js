// WebDesks Fitness service worker: network first, cache as the offline
// fallback, so a deploy is live on the next load. Scope is this folder
// (/fitness/ on webdesks.app, / on fitness.webdesks.app).
const CACHE = 'wdfit-v1';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'cloud.js', 'config.js', 'icon.svg', 'icon-192.png', 'manifest.webmanifest'];
const CDN = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))));
    self.skipWaiting();
});
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wdfit-') && k !== CACHE).map(k => caches.delete(k)))));
    self.clients.claim();
});
self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    const mine = url.origin === self.location.origin && url.pathname.startsWith(new URL(self.registration.scope).pathname);
    if (!mine && !CDN.includes(url.hostname)) return;   // Supabase and everything else: straight to the network
    e.respondWith(fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
    }).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' && await caches.match('./')) || Response.error()));
});
