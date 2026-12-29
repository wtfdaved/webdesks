// Tool addresses: every real tool address opens its page, the tools index
// answers at /tools/, /tools/index.html and /tools/index.htm, and anything else
// under /tools/ gets the 404 page with a 404 status. Runs the real Cloudflare
// handler (functions/tools/[[path]].js) with a stand-in for the site's files.
// Run: node .github/scripts/check-tool-routes.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const R = require(path.join(dir, 'tool-routes.js'));
const { onRequestGet } = await import(pathToFileURL(path.join(dir, 'functions', 'tools', '[[path]].js')).href);
const INDEX = readFileSync(path.join(dir, 'index.html'), 'utf8');

const env = {
  ASSETS: {
    async fetch(url) {
      const p = new URL(url).pathname;
      if (p === '/') return new Response(INDEX, { status: 200 });
      if (p === '/404') return new Response('<title>Not found</title>', { status: 200 });
      return new Response('missing', { status: 404 });
    },
  },
};
// Cloudflare hands the function the path after /tools/ as segments.
async function get(address) {
  const rest = address.replace(/^\/tools\/?/, '');
  const params = rest === '' ? {} : { path: rest.split('/') };
  const res = await onRequestGet({ request: new Request('https://webdesks.app' + address), env, params });
  return { status: res.status, body: await res.text() };
}

let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) { fails++; console.log('FAIL', name, detail); } };

// Every tool, five ways of writing its address.
for (const r of R.ROUTES) {
  for (const a of [`/tools/${r.slug}`, `/tools/${r.slug}/`, `/tools/${r.slug.toUpperCase()}`, `/tools/${r.slug}.html`, `/tools/${r.slug}/index.html`]) {
    const res = await get(a);
    const canonical = res.body.includes(`<link rel="canonical" href="https://webdesks.app/tools/${r.slug}"`);
    ok(`${a} opens ${r.slug}`, res.status === 200 && canonical, `status ${res.status}, canonical ${canonical}`);
  }
}
// The tools index.
for (const a of ['/tools/', '/tools/index.html', '/tools/INDEX.HTM', '/tools/index.htm']) {
  const res = await get(a);
  ok(`${a} is the tools index`, res.status === 200 && res.body.includes('href="/tools/json-formatter"'), `status ${res.status}`);
}
// Not tools: the 404 page, with a 404 status.
for (const a of ['/tools/constructor', '/tools/toString', '/tools/__proto__', '/tools/hasOwnProperty', '/tools/valueOf',
  '/tools/not-a-tool', '/tools/json-formatter/extra', '/tools//json-formatter', '/tools/json_formatter', '/tools/index', '/tools/index.php',
  '/tools/json-formatter.php', '/tools/%2e%2e']) {
  const res = await get(a);
  ok(`${a} is not found`, res.status === 404 && res.body.includes('Not found'), `status ${res.status}`);
}
// The shared helpers never reach Object's built-ins.
for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
  ok(`fromPath(/tools/${key}) is null`, R.fromPath(`/tools/${key}`) === null);
  ok(`pathFor(${key}) is the home page`, R.pathFor(key) === '/', R.pathFor(key));
  let html; try { html = R.gearHtml(key); } catch (e) { html = 'threw ' + e.message; }
  ok(`gearHtml(${key}) is empty`, html === '', html);
}
ok('gearHtml(pomodoro-timer) still lists its gear', R.gearHtml('pomodoro-timer').includes('Gear for this tool'));
// The four planner tools link their paper versions; other tools don't. Prices,
// paid links and disclosures stay as they are.
const PAPER = 'href="/printables">Prefer paper? See free printable planners and worksheets</a>';
for (const slug of ['daily-planner', 'calendar', 'chore-chart', 'budget-planner']) {
  const res = await get(`/tools/${slug}`);
  const about = (res.body.match(/<div class="tool-about-links">[\s\S]*?<\/div>/) || [''])[0];
  ok(`/tools/${slug} links the printables in its related links`, res.status === 200 && about.includes(PAPER), about.slice(0, 200));
  ok(`/tools/${slug} links the printables once`, res.body.split(PAPER).length === 2);
}
for (const slug of ['notes', 'pomodoro-timer', 'json-formatter']) {
  const res = await get(`/tools/${slug}`);
  ok(`/tools/${slug} has no printables line`, !res.body.includes(PAPER));
}
ok('printHtml(constructor) is empty', R.printHtml('constructor') === '');
ok('the gear box keeps its affiliate disclosure', R.gearHtml('pomodoro-timer').includes('As an Amazon Associate I earn from qualifying purchases'));
ok('pathFor(devtools, json) is the JSON formatter', R.pathFor('devtools', 'json') === '/tools/json-formatter', R.pathFor('devtools', 'json'));

console.log(fails ? `${fails} of ${checks} route checks failed` : `all ${checks} route checks passed`);
process.exit(fails ? 1 : 0);
