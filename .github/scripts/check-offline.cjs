// Offline page loads in sw.js. Made-up pages only; runs the service worker's
// fetch handler with a fake cache and no network.
// Run: node .github/scripts/check-offline.cjs
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..', '..');
const ORIGIN = 'https://webdesks.app';
class Resp { constructor(body, init = {}) { this.body = String(body); this.status = init.status || 200; this.ok = this.status >= 200 && this.status < 300; this.headers = new Map(Object.entries(init.headers || {})); this.redirected = false; } clone() { return this; } async text() { return this.body; } }
const store = new Map();
const keyOf = (u, ignoreSearch) => { const x = new URL(typeof u === 'string' ? (u.startsWith('http') ? u : ORIGIN + u) : u.url); return ignoreSearch ? x.origin + x.pathname : x.href; };
const caches = {
  open: async () => ({ put: async (req, res) => store.set(keyOf(req), res), add: async () => {} }),
  match: async (req, opts = {}) => { const want = keyOf(req, opts.ignoreSearch); for (const [k, v] of store) if ((opts.ignoreSearch ? keyOf(k, true) : k) === want) return v; return undefined; },
  keys: async () => [], delete: async () => true,
};
let handler;
Resp.error = () => ({ type: 'error' });
const ctx = { URL, Request: class { constructor(u) { this.url = u; } }, Response: Resp, caches, fetch: () => Promise.reject(new Error('offline')), console, Promise, Set };
ctx.self = { addEventListener: (t, f) => { if (t === 'fetch') handler = f; }, location: { origin: ORIGIN }, skipWaiting() {}, clients: { claim() {} } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'sw.js'), 'utf8'), ctx, { filename: 'sw.js' });
const load = async (url, mode = 'navigate') => {
  let out;
  const req = { url: ORIGIN + url, method: 'GET', mode, headers: { has: () => false } };
  handler({ request: req, respondWith: p => { out = p; } });
  const r = await out;
  return r && r.body ? r.body : r;
};
const saved = (u, body) => store.set(keyOf(u), new Resp(body));
saved('/', 'PLANNER'); saved('/index.html', 'PLANNER');
saved('/blog/plan-your-week-in-15-minutes', 'POST-WEEK');
saved('/blog/', 'BLOG-INDEX');
saved('/tools/json-formatter', 'TOOL-JSON');
saved('/about.html', 'ABOUT');
saved('/printables', 'PRINTABLES');
let fails = 0;
const cases = [
  ['saved blog post', '/blog/plan-your-week-in-15-minutes', 'POST-WEEK'],
  ['saved blog post from a tagged link', '/blog/plan-your-week-in-15-minutes?utm_source=pinterest', 'POST-WEEK'],
  ['saved blog post with .html', '/blog/plan-your-week-in-15-minutes.html', 'POST-WEEK'],
  ['saved blog post with ending slash', '/blog/plan-your-week-in-15-minutes/', 'POST-WEEK'],
  ['blog without its ending slash', '/blog', 'BLOG-INDEX'],
  ['blog index.html', '/blog/index.html', 'BLOG-INDEX'],
  ['about without .html', '/about', 'ABOUT'],
  ['printables from a tagged link', '/printables?utm_campaign=footer', 'PRINTABLES'],
  ['saved tool page', '/tools/json-formatter', 'TOOL-JSON'],
  ['unsaved tool page opens the planner', '/tools/pomodoro-timer', 'PLANNER'],
  ['planner home', '/', 'PLANNER'],
  ['planner home with a tag', '/?ref=pwa', 'PLANNER'],
  ['unsaved blog post gets the offline note', '/blog/free-online-calculator', 'NOTE'],
  ['missing page gets the offline note', '/no-such-page', 'NOTE'],
  ['unsaved gear page gets the offline note', '/gear', 'NOTE'],
];
(async () => {
  for (const [name, url, want] of cases) {
    const got = await load(url);
    const g = /You're offline/.test(String(got)) ? 'NOTE' : got;
    const ok = g === want; if (!ok) fails++;
    console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `got ${g} want ${want}`);
  }
  // The app's scripts carry a version tag; offline, the saved copy answers.
  saved('/money.js', 'MONEY-JS');
  for (const [name, url, want] of [
    ['versioned script from the saved copy', '/money.js?v=4b0b81da', 'MONEY-JS'],
    ['script never saved stays an error', '/no-such-file.js?v=12345678', 'ERROR'],
  ]) {
    const got = await load(url, 'no-cors');
    const g = got && got.type === 'error' ? 'ERROR' : got;
    const ok = g === want; if (!ok) fails++;
    console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `got ${g} want ${want}`);
  }
  // Trade page and server functions are never answered by the worker.
  let answered = false;
  handler({ request: { url: ORIGIN + '/trade/', method: 'GET', mode: 'navigate', headers: { has: () => false } }, respondWith: () => { answered = true; } });
  console.log(!answered ? 'PASS' : 'FAIL', 'trade page left to the network'); if (answered) fails++;
  console.log(fails ? `${fails} failed` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
