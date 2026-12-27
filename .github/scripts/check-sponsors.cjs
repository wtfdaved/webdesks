// Desk Sponsor slot (growth.js). Made-up sponsor records only; no network.
// Run: node .github/scripts/check-sponsors.cjs
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..', '..');
const mkStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
const slot = { innerHTML: '', querySelector: () => ({ addEventListener() {} }) };
const ctx = { console, Math, Date, JSON, URL, encodeURIComponent, isFinite, parseInt, String, Number, Array, Object, Promise, setTimeout: () => 0, setInterval: () => 0, fetch: () => Promise.reject(new Error('no network')) };
ctx.window = ctx; ctx.self = ctx;
ctx.document = { getElementById: id => (id === 'desk-sponsor' ? slot : null), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add() {} }, setAttribute() {}, appendChild() {} }), body: { appendChild() {} }, head: { appendChild() {} } };
ctx.location = { search: '', pathname: '/', hash: '', href: 'https://webdesks.app/' };
ctx.history = { replaceState() {} };
ctx.localStorage = mkStore(); ctx.sessionStorage = mkStore();
ctx.app = { escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'), init() {}, renderAccountButton() {}, _paletteItems: () => [], applyDeskPreset() {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'growth.js'), 'utf8'), ctx, { filename: 'growth.js' });
const app = ctx.app;
const events = [];
app._sponsorEvent = (id, kind) => events.push(kind + ':' + id);
let fails = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`); };
const rec = o => Object.assign({ id: 'acme', name: 'Acme', url: 'https://example.com/', label: 'Sponsor', start: '2020-01-01', weight: 1 }, o);
const render = sponsors => { app._sponsorCfg = { sponsors }; slot.innerHTML = ''; app.renderSponsor(); return slot.innerHTML; };
const href = html => { const m = html.match(/class="sponsor-card" href="([^"]+)"/); return m ? m[1].replace(/&amp;/g, '&') : null; };
const house = html => /Desk Sponsor · open/.test(html);

eq('plain link gets tags', href(render([rec({})])), 'https://example.com/?utm_source=webdesks&utm_medium=desk_sponsor&utm_campaign=acme');
eq('tags go before the #anchor', href(render([rec({ url: 'https://example.com/page#details' })])), 'https://example.com/page?utm_source=webdesks&utm_medium=desk_sponsor&utm_campaign=acme#details');
eq('existing query and anchor kept', href(render([rec({ url: 'https://example.com/p?ref=wd&x=a%20b#top' })])), 'https://example.com/p?ref=wd&x=a%20b&utm_source=webdesks&utm_medium=desk_sponsor&utm_campaign=acme#top');
eq('link that already has utm tags left exactly as is', href(render([rec({ url: 'https://example.com/?utm_source=partner&utm_campaign=x#a' })])), 'https://example.com/?utm_source=partner&utm_campaign=x#a');
const amazon = 'https://www.amazon.com/dp/B076VNFZJG?tag=webdesks-20';
eq('Amazon link and tag exactly as built', href(render([rec({ id: 'amazon-benq-screenbar', url: amazon, label: 'Affiliate' })])), amazon);
eq('blank name skipped', house(render([rec({ name: '   ' })])), true);
eq('bad web address skipped', house(render([rec({ url: 'https://' })])), true);
eq('address with no dot in the host skipped', house(render([rec({ url: 'https://localhost/x' })])), true);
eq('address with a user name in it skipped', house(render([rec({ url: 'https://user:pw@example.com/' })])), true);
eq('http address skipped', house(render([rec({ url: 'http://example.com/' })])), true);
eq('zero weight skipped', house(render([rec({ weight: 0 })])), true);
eq('missing weight counts as one', house(render([rec({ weight: undefined })])), false);
eq('ended sponsor skipped', house(render([rec({ end: '2020-01-31' })])), true);
eq('good record shows next to a broken one', href(render([rec({ id: 'bad', name: '' }), rec({ id: 'good' })])), 'https://example.com/?utm_source=webdesks&utm_medium=desk_sponsor&utm_campaign=good');
events.length = 0; ctx.sessionStorage = mkStore();
render([rec({})]); render([rec({})]);
eq('one view per session', events, ['view:acme']);
ctx.localStorage = blocked; ctx.sessionStorage = blocked; events.length = 0;
let ok = true; try { render([rec({})]); } catch (e) { ok = false; }
eq('storage blocked: card still shows', ok && !!href(slot.innerHTML), true);
eq('storage blocked: no view counted', events, []);
// The live sponsors.json still shows its three Amazon cards unchanged.
ctx.localStorage = mkStore(); ctx.sessionStorage = mkStore();
const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'sponsors.json'), 'utf8'));
const shown = new Set();
for (let seed = 1; seed <= 1000; seed++) { ctx.localStorage.setItem('wdl_sponsor_seed', String(seed)); app._sponsorCfg = cfg; app.renderSponsor(); shown.add(href(slot.innerHTML)); }
eq('live config: the three Amazon links', [...shown].sort(), cfg.sponsors.map(s => s.url).sort());
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
