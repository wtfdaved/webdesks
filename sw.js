const CACHE_VERSION = 'webdesks-v51.0';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/life.js',
  '/lifeviz.js',
  '/money.js',
  '/groceries.js',
  '/selfcare.js',
  '/moneyplus.js',
  '/lifeplus.js',
  '/lifenav.js',
  '/calendar-plus.js',
  '/account.js',
  '/extras.js',
  '/town.js',
  '/sound.js',
  '/shell.js',
  '/desks.js',
  '/ads.js',
  '/tool-routes.js',
  '/growth.js',
  '/home.js',
  '/hub.js',
  '/brand.css?v=46',
  '/comfort.js',
  '/glass.js',
  '/profile',
  '/profile-editor.js',
  '/u-page.js',
  '/vendor/qrcode.js',
  '/vendor/purify.min.js',
  '/polish.js',
  '/essentials.js',
  '/adhd.js',
  '/u',
  '/public-desk-render.js',
  '/404.html',
  '/desk-badges.js',
  '/embed/mini-tools.js',
  '/tools/',
  '/survey-logic.js',
  '/login.html',
  '/family-feud.html',
  '/survey.html',
  '/games/',
  '/games/survey-says.html',
  '/games/games.css',
  '/games/magic-8-ball.html',
  '/games/magic-8-ball.js',
  '/manifest.json',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-96.png?v=45',
  '/apple-touch-icon.png?v=45',
  '/favicon-32.png?v=45',
  '/logo-wordmark.png?v=45',
  '/logo-wordmark-white.png?v=45',
  '/ux.js?v=47',
  '/about.html',
  '/privacy.html',
  '/terms.html',
  '/contact.html',
  '/pdf-merger.html',
  '/screen-recorder.html',
  '/pomodoro-timer.html',
  '/white-noise.html',
  '/breathing-guide.html',
  '/blog/',
  '/blog/index.html'
];

self.addEventListener('install', (e) => {
  // Cache what we can; one missing file must not block the install.
  e.waitUntil(
    caches.open(CACHE_VERSION).then(cache => Promise.all(STATIC_ASSETS.map(u => cache.add(u).catch(() => {}))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Network first, cache as the offline fallback — so a deploy is live on the
// next load and nobody gets stuck on an old cached copy.
const networkFirst = (e, fallbacks = []) => e.respondWith(
  fetch(e.request).then(res => {
    if (res && (res.ok || res.type === 'opaque')) {
      const clone = res.clone();
      caches.open(CACHE_VERSION).then(c => c.put(e.request, clone));
    }
    return res;
  }).catch(async () => {
    for (const key of [e.request, ...fallbacks]) {
      const hit = await caches.match(key, { ignoreSearch: key !== e.request });
      if (hit) return hit;
    }
    // The app's own scripts carry a version tag (?v=…) that changes with
    // each release. Offline, any saved copy of the same file will do.
    if (new URL(e.request.url).origin === self.location.origin) {
      const same = await caches.match(e.request, { ignoreSearch: true });
      if (same) return same;
    }
    return Response.error();
  })
);

// Offline page loads. A saved copy of the exact page comes first (with or
// without its tracking tags, and with or without the .html / ending slash).
// Only the planner and tool pages fall back to the saved planner; any other
// page that isn't saved yet gets a plain offline note instead of the wrong page.
const isAppPath = p => p === '/' || p === '/index.html' || p === '/tools' || p.startsWith('/tools/');
const offlineNote = () => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>You're offline | WebDesks</title><style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f8fafc;color:#334155;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:1.5rem;box-sizing:border-box}main{max-width:26rem;text-align:center}h1{font-size:1.5rem;color:#1e293b;margin:0 0 .5rem}p{line-height:1.5;margin:0 0 1rem}a{display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;font-weight:700;padding:.6rem 1.1rem;border-radius:.75rem}@media(prefers-color-scheme:dark){body{background:#0f172a;color:#cbd5e1}h1{color:#f1f5f9}}</style></head><body><main><h1>You're offline</h1><p>This page isn't saved on this device yet. Your planner and tools still work offline, and this page will load once you're back online.</p><a href="/">Open your planner</a></main></body></html>`, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
// A saved response that came through a redirect can't answer a page load as is.
const clean = r => r && r.redirected ? r.blob().then(b => new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers })) : r;
const navigate = e => {
  const url = new URL(e.request.url), p = url.pathname;
  e.respondWith(fetch(e.request).then(res => {
    if (res && res.ok) {
      const clone = res.clone();
      caches.open(CACHE_VERSION).then(c => c.put(e.request, clone));
    }
    return res;
  }).catch(async () => {
    const exact = await caches.match(e.request);
    if (exact) return clean(exact);
    const bare = p.replace(/\/+$/, '') || '/';
    const alts = [...new Set([p, bare, bare + '/', bare + '.html', bare + '/index.html', bare.replace(/\.html$/, ''), bare.replace(/\/index\.html$/, '/')])];
    for (const alt of alts) {
      const hit = await caches.match(new Request(url.origin + alt), { ignoreSearch: true });
      if (hit) return clean(hit);
    }
    if (isAppPath(p)) {
      const app = await caches.match('/index.html') || await caches.match('/');
      if (app) return clean(app);
    }
    return offlineNote();
  }));
};

const CDN = ['cdn.tailwindcss.com', 'unpkg.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);

  // Sign-in, Desk sync, live radio and everything else third-party (ads,
  // weather, quotes) always go straight to the network.
  if (url.origin === self.location.origin) {
    // Server functions (the private calendar feed fetcher) are never cached.
    if (url.pathname === '/sw.js' || url.pathname.startsWith('/api/')) return;
    // The private trading terminal is never cached on the device.
    if (url.pathname === '/trade' || url.pathname.startsWith('/trade/')) return;
    if (req.mode !== 'navigate') return networkFirst(e);
    return navigate(e);
  }
  // CDN libraries (jsdelivr serves the lazily-loaded bundles) are cached so
  // the tools keep working offline after the first visit.
  if (CDN.includes(url.hostname)) return networkFirst(e);
});
