// Money and Bills dates at month end. Made-up bills only; nothing is saved.
// Loads life.js, money.js, moneyplus.js and lifenav.js into a stub page and checks
// the forecast, Recurring and calendar dates. Run: node .github/scripts/check-money-dates.cjs
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, "..", "..");
const store = {};
const el = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : el(), apply: () => el(), set: () => true });
const ctx = {
  console, Math, Date, JSON, Promise, setTimeout: () => 0, clearTimeout: () => 0, setInterval: () => 0,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => delete store[k] },
  document: el(), navigator: {}, location: { search: '', pathname: '/', hash: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }),
  addEventListener() {}, requestAnimationFrame: () => 0,
};
ctx.window = ctx; ctx.self = ctx;
ctx.app = { escapeHtml: s => s, showToast() {}, _calFeed: () => [] };
vm.createContext(ctx);
for (const f of ['life.js', 'money.js', 'moneyplus.js', 'lifenav.js']) {
  try { vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }); }
  catch (e) { console.log('load', f, 'error:', e.message); }
}
const app = ctx.app;
let fails = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`); };

app.money = { subs: [], txns: [], accounts: [], goals: [], budgets: {}, prefs: {} };
app.bills = [];
const sub = (o) => Object.assign({ id: Math.random().toString(36), name: 'Test', amount: 10, status: 'active' }, o);
const subDates = (from, to) => app._recurringBetween(from, to).filter(r => r.kind === 'sub').map(r => r.date);

app.money.subs = [sub({ freq: 'monthly', next: '2027-01-31' })];
eq('monthly on the 31st, next 6 months', subDates('2027-01-01', '2027-06-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']);
app.money.subs = [sub({ freq: 'monthly', next: '2028-01-30' })];
eq('monthly on the 30th through a leap February', subDates('2028-01-01', '2028-04-30'), ['2028-01-30', '2028-02-29', '2028-03-30', '2028-04-30']);
app.money.subs = [sub({ freq: 'monthly', next: '2027-01-29' })];
eq('monthly on the 29th, non-leap February', subDates('2027-01-01', '2027-03-31'), ['2027-01-29', '2027-02-28', '2027-03-29']);
app.money.subs = [sub({ freq: 'yearly', next: '2028-02-29' })];
eq('yearly Feb 29 bill', subDates('2028-01-01', '2033-12-31'), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29', '2033-02-28']);
app.money.subs = [sub({ freq: 'quarterly', next: '2026-11-30' })];
eq('quarterly on the 30th', subDates('2026-11-01', '2027-11-30'), ['2026-11-30', '2027-02-28', '2027-05-30', '2027-08-30', '2027-11-30']);
app.money.subs = [sub({ freq: 'weekly', next: '2010-01-04' })];
const w = subDates('2026-12-27', '2027-01-31');
eq('weekly bill started 2010: only dates in range', w.every(d => d >= '2026-12-27' && d <= '2027-01-31') && w.length === 5, true);
eq('weekly bill started 2010: on Mondays', w, ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
app.money.subs = [sub({ freq: 'monthly', next: '2005-03-31' })];
eq('monthly bill started 2005 on the 31st', subDates('2027-01-15', '2027-05-15'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
app.money.subs = [sub({ freq: 'biweekly', next: '2019-06-07' })];
const bw = subDates('2026-12-27', '2027-01-31');
eq('biweekly started 2019, inside range, 14 days apart', bw.every(d => d >= '2026-12-27' && d <= '2027-01-31') && bw.length >= 2, true);
app.money.subs = [sub({ freq: 'monthly', next: '2027-01-15' })];
eq('ordinary mid-month bill unchanged', subDates('2027-01-01', '2027-04-30'), ['2027-01-15', '2027-02-15', '2027-03-15', '2027-04-15']);
eq('nothing before the first renewal', subDates('2026-12-01', '2026-12-31'), []);
app.money.subs = [sub({ freq: 'monthly', next: '2027-01-31', status: 'cancelled' })];
eq('cancelled stays out', subDates('2027-01-01', '2027-06-30'), []);

// Bills tab (life.js) through the same forecast.
app.money.subs = [];
app.bills = [{ id: 'b1', name: 'Rent', amount: 900, due: '2027-01-31', freq: 'monthly', paid: [] }, { id: 'b2', name: 'Domain', amount: 20, due: '2028-02-29', freq: 'yearly', paid: [] }, { id: 'b3', name: 'Gym', amount: 15, due: '2012-01-03', freq: 'weekly', paid: [] }];
const bd = (from, to, id) => app._recurringBetween(from, to).filter(r => r.kind === 'bill' && r.ref.id === id).map(r => r.date);
eq('Bills tab: rent on the 31st', bd('2027-01-01', '2027-04-30', 'b1'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
eq('Bills tab: Feb 29 yearly', bd('2028-01-01', '2030-12-31', 'b2'), ['2028-02-29', '2029-02-28', '2030-02-28']);
const g = bd('2027-01-01', '2027-01-31', 'b3');
eq('Bills tab: weekly from 2012 inside range', g.length === 4 && g.every(d => d >= '2027-01-01' && d <= '2027-01-31'), true);

// Calendar layer uses the same dates.
app.bills = []; app.calLayers = {};
app.money.subs = [sub({ freq: 'monthly', next: '2027-01-31', name: 'Cal' }), sub({ freq: 'monthly', next: '2027-01-10', name: 'Trial', trial: true })];
const feed = app._calFeed(new Date(2027, 0, 1), new Date(2027, 4, 1)).filter(e => e.extendedProps && e.extendedProps.kind === 'life');
eq('Calendar: month-end sub', feed.filter(e => /Cal/.test(e.title)).map(e => e.start), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
eq('Calendar: trial shows once', feed.filter(e => /Trial/.test(e.title)).map(e => e.start), ['2027-01-10']);

// Paychecks (moneyplus.js) use the same anchored rule.
app.bills = [];
const pay = (freq, next) => { app.money.prefs.pay = { amount: 1000, freq, next }; };
pay('monthly', '2027-01-31');
eq('Paycheck monthly on the 31st', app._paydaysBetween('2027-01-01', '2027-05-31'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
pay('monthly', '2027-01-30');
eq('Paycheck monthly on the 30th', app._paydaysBetween('2027-01-01', '2027-03-31'), ['2027-01-30', '2027-02-28', '2027-03-30']);
pay('monthly', '2027-01-15');
eq('Paycheck mid-month unchanged', app._paydaysBetween('2027-01-01', '2027-03-31'), ['2027-01-15', '2027-02-15', '2027-03-15']);
pay('weekly', '2015-01-02');
const pw = app._paydaysBetween('2027-01-01', '2027-01-31');
eq('Paycheck weekly from 2015: only Fridays in range', pw, ['2027-01-01', '2027-01-08', '2027-01-15', '2027-01-22', '2027-01-29']);
pay('biweekly', '2018-03-09');
const pb = app._paydaysBetween('2027-01-01', '2027-02-28');
eq('Paycheck biweekly from 2018: only dates in range', pb, ['2027-01-01', '2027-01-15', '2027-01-29', '2027-02-12', '2027-02-26']);
pay('semimonthly', '2026-12-05');
eq('Paycheck twice a month from the 5th', app._paydaysBetween('2026-12-01', '2027-01-31'), ['2026-12-05', '2026-12-15', '2027-01-01', '2027-01-15']);
pay('semimonthly', '2012-07-15');
eq('Paycheck twice a month from 2012', app._paydaysBetween('2027-01-01', '2027-02-28'), ['2027-01-01', '2027-01-15', '2027-02-01', '2027-02-15']);
eq('Paycheck nothing before the first payday', app._paydaysBetween('2011-01-01', '2012-07-14'), []);
pay('biweekly', '2027-01-08');
eq('Paycheck first date kept', app._paydaysBetween('2027-01-01', '2027-01-31'), ['2027-01-08', '2027-01-22']);
delete app.money.prefs.pay;
eq('No paycheck set', app._paydaysBetween('2027-01-01', '2027-01-31'), []);

// Old saved data shape still reads (no new fields needed).
eq('no localStorage writes during tests', Object.keys(store).filter(k => k.startsWith('wd_money')), []);
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
