// Calendar export (.ics) keeps the dates WebDesks shows. Made-up events and
// bills only; nothing is saved or downloaded. Run: node .github/scripts/check-calendar-export.cjs
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..', '..');
const store = {};
const el = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : el(), apply: () => el(), set: () => true });
let ics = '';
const ctx = {
  console, Math, Date, JSON, Promise, TextEncoder, setTimeout: () => 0, clearTimeout: () => 0, setInterval: () => 0,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => delete store[k] },
  document: el(), navigator: {}, location: { search: '', pathname: '/', hash: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }),
  addEventListener() {}, requestAnimationFrame: () => 0,
  Blob: class { constructor(parts) { ics = parts.join(''); } }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
};
ctx.window = ctx; ctx.self = ctx;
ctx.app = { escapeHtml: s => s, showToast() {}, _calFeed: () => [] };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'life.js'), 'utf8'), ctx, { filename: 'life.js' });
const app = ctx.app;
let fails = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`); };
const exportOf = (calEvents, bills) => { app.calEvents = calEvents; app.bills = bills; ics = ''; app.exportICS(); return ics.split('\r\n'); };
const block = (lines, uid) => { const i = lines.findIndex(l => l === `UID:${uid}@webdesks.app`); return lines.slice(i, lines.indexOf('END:VEVENT', i)); };
const field = (b, name) => (b.find(l => l.startsWith(name + ':') || l.startsWith(name + ';')) || null);

let L = exportOf([
  { id: 'm31', title: 'Rent reminder', start: '2027-01-31T09:00', end: '2027-01-31T09:30', repeat: { freq: 'monthly' } },
  { id: 'm15', title: 'Mid month', start: '2027-01-15T09:00', end: '2027-01-15T10:00', repeat: { freq: 'monthly' } },
  { id: 'until', title: 'Class', start: '2027-01-04T18:00', end: '2027-01-04T19:00', repeat: { freq: 'weekly', until: '2027-03-01' } },
  { id: 'allday', title: 'Trip', allDay: true, start: '2027-02-01', end: '2027-02-03', repeat: { freq: 'weekly', until: '2027-03-01' } },
  { id: 'zero', title: 'Call', start: '2027-01-05T10:00', end: '2027-01-05T10:00' },
  { id: 'noend', title: 'Ping', start: '2027-01-05T11:00' },
  { id: 'skip', title: 'Standup', start: '2027-01-04T09:00', end: '2027-01-04T09:15', repeat: { freq: 'daily', skip: ['2027-01-06'] } },
], [
  { id: 'b31', name: 'Rent', amount: 900, due: '2027-01-31', freq: 'monthly' },
  { id: 'b30', name: 'Phone', amount: 40, due: '2027-01-30', freq: 'monthly' },
  { id: 'q31', name: 'Water', amount: 60, due: '2027-01-31', freq: 'quarterly' },
  { id: 'y29', name: 'Domain', amount: 20, due: '2028-02-29', freq: 'yearly' },
  { id: 'y10', name: 'Insurance', amount: 300, due: '2027-03-10', freq: 'yearly' },
  { id: 'b15', name: 'Gym', amount: 15, due: '2027-01-15', freq: 'monthly' },
]);
eq('monthly event on the 31st uses the last day', field(block(L, 'm31'), 'RRULE'), 'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
eq('mid-month event unchanged', field(block(L, 'm15'), 'RRULE'), 'RRULE:FREQ=MONTHLY');
eq('timed repeat end is a date and time', field(block(L, 'until'), 'RRULE'), 'RRULE:FREQ=WEEKLY;UNTIL=20270301T235900');
eq('all-day repeat end stays a date', field(block(L, 'allday'), 'RRULE'), 'RRULE:FREQ=WEEKLY;UNTIL=20270301');
eq('all-day end is the day after', field(block(L, 'allday'), 'DTEND'), 'DTEND;VALUE=DATE:20270204');
eq('zero-length event has no end', field(block(L, 'zero'), 'DTEND'), null);
eq('event with no end has no end', field(block(L, 'noend'), 'DTEND'), null);
eq('ordinary event keeps its end', field(block(L, 'm15'), 'DTEND'), 'DTEND:20270115T100000');
eq('skipped day still exported', field(block(L, 'skip'), 'EXDATE'), 'EXDATE:20270106T090000');
eq('monthly bill on the 31st', field(block(L, 'bill-b31'), 'RRULE'), 'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
eq('monthly bill on the 30th', field(block(L, 'bill-b30'), 'RRULE'), 'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1');
eq('quarterly bill on the 31st', field(block(L, 'bill-q31'), 'RRULE'), 'RRULE:FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
eq('Feb 29 yearly bill', field(block(L, 'bill-y29'), 'RRULE'), 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1');
eq('ordinary yearly bill unchanged', field(block(L, 'bill-y10'), 'RRULE'), 'RRULE:FREQ=YEARLY');
eq('mid-month bill unchanged', field(block(L, 'bill-b15'), 'RRULE'), 'RRULE:FREQ=MONTHLY');
eq('bill start date unchanged', field(block(L, 'bill-b31'), 'DTSTART'), 'DTSTART;VALUE=DATE:20270131');
// Long text with accents and emoji, stray line breaks, and a Feb 29 yearly event.
const long = 'Cumpleaños de Begoña en el café de la esquina 🎂🎉 — traer regalos y pastel '.repeat(3);
const raw = (() => { app.calEvents = [
  { id: 'long', title: long, start: '2027-01-05T10:00', end: '2027-01-05T11:00', notes: 'Line one\r\nLine two\rLine three\u0007' },
  { id: 'e29', title: 'Leap day party', allDay: true, start: '2028-02-29', end: '2028-02-29', repeat: { freq: 'yearly' } },
]; app.bills = []; ics = ''; app.exportICS(); return ics; })();
const enc = new TextEncoder();
eq('every exported line is at most 75 bytes', raw.split('\r\n').every(l => enc.encode(l).length <= 75), true);
const unfolded = raw.replace(/\r\n /g, '').split('\r\n');
eq('folding keeps the title whole', field(block(unfolded, 'long'), 'SUMMARY'), 'SUMMARY:' + long.replace(/[\\;,]/g, m => '\\' + m));
eq('stray line breaks in notes become \\n', field(block(unfolded, 'long'), 'DESCRIPTION'), 'DESCRIPTION:Line one\\nLine two\\nLine three');
eq('Feb 29 yearly event falls on Feb 28 in other years', field(block(unfolded, 'e29'), 'RRULE'), 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1');
eq('nothing saved', Object.keys(store).length, 0);
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
