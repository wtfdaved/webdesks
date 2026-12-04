// WebDesks Cut service worker: network first, the cached app shell as the
// offline fallback. Only the app's own code is cached — never data (records
// live encrypted in IndexedDB). Supabase always goes to the network.
const CACHE = 'wdcut-v1';
const FILES = ['./', 'index.html', 'styles.css', 'engine.js', 'app.js', 'icon.svg', 'manifest.webmanifest',
    '/secure/secure.css', '/secure/icons.js', '/secure/kit.js', '/secure/vault.js', '/secure/slash.js', '/secure/vendor/argon2.umd.min.js', '/supabase-config.js'];
const CDN = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {}))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wdcut-') && k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    const scope = new URL(self.registration.scope).pathname;
    const mine = url.origin === self.location.origin && (url.pathname.startsWith(scope) || url.pathname.startsWith('/secure/') || url.pathname === '/supabase-config.js');
    if (!mine && !CDN.includes(url.hostname)) return;
    e.respondWith(fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
    }).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' && await caches.match('./')) || Response.error()));
});
