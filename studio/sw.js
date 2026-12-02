// WebDesks Studio service worker: network first, cache as the offline
// fallback, so a deploy is live on the next load. Scope is this folder
// (/studio/). Supabase and everything else goes straight to the network.
const CACHE = 'wdstudio-v1';
const FILES = ['./', 'index.html', 'styles.css', 'icon.svg', 'manifest.webmanifest',
    'js/ui-icons.js', 'js/core.js', 'js/cloud.js', 'js/templates.js', 'js/media.js', 'js/pdf.js', 'js/editor.js', 'js/panels.js', 'js/video.js', 'js/home.js', 'js/main.js',
    'vendor/fabric.min.js', 'vendor/icons.json', '/supabase-config.js', '/vendor/qrcode.js'];
const CDN = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))));
    self.skipWaiting();
});
self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wdstudio-') && k !== CACHE).map(k => caches.delete(k)))));
    self.clients.claim();
});
self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    const scope = new URL(self.registration.scope).pathname;
    const mine = url.origin === self.location.origin && (url.pathname.startsWith(scope) || url.pathname === '/supabase-config.js' || url.pathname === '/vendor/qrcode.js');
    if (!mine && !CDN.includes(url.hostname)) return;
    e.respondWith(fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
    }).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' && await caches.match('./')) || Response.error()));
});
