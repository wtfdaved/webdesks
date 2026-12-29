// Money and Bills bank file import. Made-up files only; nothing is saved.
// Loads life.js and money.js into a stub page and checks how CSV text, dates,
// amounts, column names and duplicate checks are read.
// Run: node .github/scripts/check-money-import.cjs
const fs = require('fs'), vm = require('vm'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, '..', '..');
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
for (const f of ['life.js', 'money.js']) {
  try { vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }); }
  catch (e) { console.log('load', f, 'error:', e.message); }
}
const app = ctx.app;
let fails = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`); };
const plain = rows => rows.map(r => [...r]);
app.money = { subs: [], txns: [], accounts: [], goals: [], budgets: {}, prefs: {}, rules: [] };

// Splitting files into rows.
eq('comma file', plain(app._parseCSV('Date,Description,Amount\n2027-01-05,Coffee,-4.50\n')), [['Date', 'Description', 'Amount'], ['2027-01-05', 'Coffee', '-4.50']]);
eq('semicolon file with a quoted comma', plain(app._parseCSV('Date;Description;Amount\n05/01/2027;"Shop, Inc";-12,50\n')), [['Date', 'Description', 'Amount'], ['05/01/2027', 'Shop, Inc', '-12,50']]);
eq('semicolon file with comma decimals', plain(app._parseCSV('Datum;Omschrijving;Bedrag\n05-01-2027;Bakker;-3,20\n06-01-2027;Salaris;1.234,56\n')), [['Datum', 'Omschrijving', 'Bedrag'], ['05-01-2027', 'Bakker', '-3,20'], ['06-01-2027', 'Salaris', '1.234,56']]);
eq('comma line above a semicolon header', plain(app._parseCSV('Account Number,1234\nDatum;Omschrijving;Bedrag\n05-01-2027;Bakker;-3,20\n06-01-2027;Salaris;1.234,56\n')).slice(1), [['Datum', 'Omschrijving', 'Bedrag'], ['05-01-2027', 'Bakker', '-3,20'], ['06-01-2027', 'Salaris', '1.234,56']]);
eq('comma file with a semicolon in one description', plain(app._parseCSV('Date,Description,Amount\n2027-01-05,Shop; Inc,-4.50\n2027-01-06,Gas,-30\n'))[1], ['2027-01-05', 'Shop; Inc', '-4.50']);
eq('tab file', plain(app._parseCSV('Date\tPayee\tAmount\n2027-01-05\tGas\t-30\n')), [['Date', 'Payee', 'Amount'], ['2027-01-05', 'Gas', '-30']]);
eq('quoted comma, quote and line break', plain(app._parseCSV('Date,Description,Amount\r\n2027-01-05,"Joe\'s ""Best"", Diner\nRef 9",-20.00\r\n')), [['Date', 'Description', 'Amount'], ['2027-01-05', 'Joe\'s "Best", Diner\nRef 9', '-20.00']]);
eq('file cut off inside a quote is marked incomplete', app._parseCSV('Date,Description,Amount\n2027-01-05,"Coffee,-4.50\n').incomplete, true);
eq('ordinary file is not incomplete', app._parseCSV('a,b\n1,2').incomplete, false);
eq('byte order mark removed', app._parseCSV('\uFEFFDate,Amount\n2027-01-05,1')[0][0], 'Date');

// Amounts.
const nums = ['12', '-4.50', '$1,234.56', '(12.50)', '12.50-', '12,50', '-3,20', '1.234,56', '1.234.567', '.5', '+7', '€ 9,99', '1,234', 'USD 15.00'];
eq('amounts that are read', nums.map(n => app._num(n)), [12, -4.5, 1234.56, -12.5, -12.5, 12.5, -3.2, 1234.56, 1234567, 0.5, 7, 9.99, 1234, 15]);
eq('symbols or spaces inside an amount are turned away', ['1$2', '1 2', '12 3', '1 2345', '$1$2', '1€2,50'].map(n => app._num(n)), [null, null, null, null, null, null]);
eq('grouped and spaced amounts still read', ['1 234.56', '-1 234,56', '$ 12.50', '12.50 $', '- 4.50', '(1 234.00)', 'USD 1 000'].map(n => app._num(n)), [1234.56, -1234.56, 12.5, 12.5, -4.5, -1234, 1000]);
eq('impossible times make a date unreadable', ['2027-01-31T99:99:99Z', '2027-01-31 24:00', '2027-01-31 13:00 PM', '2027-01-31T08:60', '2027-01-31T08:15:00+25:00'].map(d => app._parseDate(d)), [null, null, null, null, null]);
eq('real times still read', ['2027-01-31T23:59:59Z', '2027-01-31 12:30 PM', '01/31/2027 08:15', '2027-01-31T08:15:00-07:00'].map(d => app._parseDate(d)), ['2027-01-31', '2027-01-31', '2027-01-31', '2027-01-31']);
eq('partial or mixed amounts are turned away', ['12abc', '1.2.3', 'abc', '', '12,3456', '--5', '1,23,4', 'N/A'].map(n => app._num(n)), [null, null, null, null, null, null, null, null]);

// Dates.
eq('dates that are read', ['2027-01-31', '2027-01-31T08:15:00Z', '2027-01-31 08:15', '1/31/2027', '31/01/2027', '01/31/27', 'Jan 31, 2027', '31 Jan 2027', '2028-02-29'].map(d => app._parseDate(d)), ['2027-01-31', '2027-01-31', '2027-01-31', '2027-01-31', '2027-01-31', '2027-01-31', '2027-01-31', '2027-01-31', '2028-02-29']);
eq('impossible dates are turned away', ['2027-02-30', '2027-13-01', '2027-02-29', '31/02/2027', '2027-01-31 garbage', 'Smarch 3, 2027', '00/10/2027', 'pending'].map(d => app._parseDate(d)), [null, null, null, null, null, null, null, null]);
eq('03/04 as month/day by default', app._parseDate('03/04/2027'), '2027-03-04');
eq('03/04 as day/month when chosen', app._parseDate('03/04/2027', 'dmy'), '2027-04-03');
eq('date order guessed from the whole file', app._importDateOrder(['03/04/2027', '15/04/2027', '01/05/2027']), 'dmy');
eq('US date order stays the default', app._importDateOrder(['03/04/2027', '04/15/2027']), 'mdy');

// Column names.
const g = h => { const x = app._importGuess(h); return { date: x.date, desc: x.desc, amount: x.amount, debit: x.debit, credit: x.credit }; };
eq('running balance is never a credit column', g(['Date', 'Description', 'Debit', 'Running Balance']), { date: 0, desc: 1, amount: -1, debit: 2, credit: -1 });
eq('outstanding balance is never a debit column', g(['Date', 'Description', 'Credit', 'Outstanding Balance']), { date: 0, desc: 1, amount: -1, debit: -1, credit: 2 });
eq('money in and money out', g(['Date', 'Details', 'Money Out', 'Money In', 'Balance']), { date: 0, desc: 1, amount: -1, debit: 2, credit: 3 });
eq('one amount column wins', g(['Posting Date', 'Transaction Date', 'Description', 'Amount', 'Type', 'Balance']), { date: 1, desc: 2, amount: 3, debit: -1, credit: -1 });
eq('description before account name', g(['Account Name', 'Date', 'Description', 'Amount']), { date: 1, desc: 2, amount: 3, debit: -1, credit: -1 });
eq('balance is never the amount', g(['Date', 'Memo', 'Balance']).amount, -1);

// Finding the header row.
const rowsOf = t => plain(app._parseCSV(t));
eq('header: Dutch file with a data row that says "date"', app._importHeaderRow(rowsOf('Datum;Omschrijving;Bedrag;Saldo\n05/01/2027;"Bakker, De Hoek";-3,20;100,00\n30/02/2027;Bad date;-5,00;0\n')), 0);
eq('header: account lines before the header', app._importHeaderRow(rowsOf('Account,Checking 1234\nExported,2027-01-10\n\nDate,Description,Amount\n2027-01-05,Update date fee,-1\n')), 2);
eq('header: plain US file', app._importHeaderRow(rowsOf('Date,Description,Amount\n2027-01-05,Coffee,-4.50\n')), 0);
eq('header: description column holds the word date', app._importHeaderRow(rowsOf('Posted,Details,Debit,Credit\n01/05/2027,Due date reminder fee,2.00,\n')), 0);
eq('Spanish column names', g(['Fecha', 'Descripción', 'Importe', 'Saldo']), { date: 0, desc: 1, amount: 2, debit: -1, credit: -1 });
eq('Dutch column names, balance not the amount', g(['Datum', 'Omschrijving', 'Bedrag', 'Saldo']), { date: 0, desc: 1, amount: 2, debit: -1, credit: -1 });

// Planning an import.
const opts = o => Object.assign({ date: 0, desc: 1, amount: 2, debit: -1, credit: -1, cat: -1, flip: false, order: 'mdy', acct: '', dedupe: true }, o);
const amounts = p => p.ready.map(t => t.amount);
let p = app._importPlan([['2027-01-05', 'Coffee', '-4.50'], ['2027-02-30', 'Bad date', '-1'], ['2027-01-06', 'Bad amt', '12abc'], ['2027-01-07', 'Zero', '0']], opts());
eq('plan: good row ready, others skipped with reasons', [amounts(p), p.skipped], [[-4.5], { date: 1, amount: 1, both: 0, zero: 1 }]);
p = app._importPlan([['2027-01-05', 'Shop', '10', ''], ['2027-01-06', 'Pay', '', '20']], opts({ amount: -1, debit: 2, credit: 3 }));
eq('plan: debit and credit columns', amounts(p), [-10, 20]);
p = app._importPlan([['2027-01-05', 'Odd', 'abc', '20']], opts({ amount: -1, debit: 2, credit: 3 }));
eq('plan: a bad debit is skipped, not read as zero', [amounts(p), p.skipped.amount], [[], 1]);
p = app._importPlan([['2027-01-05', 'Both', '10', '20']], opts({ amount: -1, debit: 2, credit: 3 }));
eq('plan: a row with both a debit and a credit is skipped', [amounts(p), p.skipped.both], [[], 1]);
p = app._importPlan([['2027-01-05', 'Card buy', '25.00']], opts({ flip: true }));
eq('plan: positive spending flipped', amounts(p), [-25]);
p = app._importPlan([['05/01/2027', 'Bakker', '-3,20']], opts({ order: 'dmy' }));
eq('plan: day/month and comma decimal', [p.ready[0].date, p.ready[0].amount], ['2027-01-05', -3.2]);

// Duplicates: same account, date, amount and full description, counted once each.
app.money.txns = [];
p = app._importPlan([['2027-01-05', 'Bus fare', '-2.50'], ['2027-01-05', 'Bus fare', '-2.50']], opts({ acct: 'A' }));
eq('dupes: two identical charges in a new file both import', [p.ready.length, p.dupes], [2, 0]);
app.money.txns = p.ready.map(t => Object.assign({}, t, { acct: 'A' }));
p = app._importPlan([['2027-01-05', 'Bus fare', '-2.50'], ['2027-01-05', 'Bus fare', '-2.50']], opts({ acct: 'A' }));
eq('dupes: importing the same file again skips both', [p.ready.length, p.dupes], [0, 2]);
app.money.txns = [{ date: '2027-01-05', amount: -2.5, payee: 'Bus fare', acct: 'A' }];
p = app._importPlan([['2027-01-05', 'Bus fare', '-2.50'], ['2027-01-05', 'Bus fare', '-2.50']], opts({ acct: 'A' }));
eq('dupes: one already there and two in the file adds one', [p.ready.length, p.dupes], [1, 1]);
p = app._importPlan([['2027-01-05', 'Bus fare', '-2.50']], opts({ acct: 'B' }));
eq('dupes: another account never counts as a duplicate', [p.ready.length, p.dupes], [1, 0]);
app.money.txns = [{ date: '2027-01-05', amount: -9, payee: 'Amazon Mktp US order 1', acct: 'A' }];
p = app._importPlan([['2027-01-05', 'Amazon Mktp US order 2', '-9']], opts({ acct: 'A' }));
eq('dupes: different full descriptions both kept', [p.ready.length, p.dupes], [1, 0]);
p = app._importPlan([['2027-01-05', 'Amazon Mktp US order 1', '-9']], opts({ acct: 'A', dedupe: false }));
eq('dupes: turning the check off imports everything', [p.ready.length, p.dupes], [1, 0]);
eq('dupes: existing transactions left as they are', app.money.txns, [{ date: '2027-01-05', amount: -9, payee: 'Amazon Mktp US order 1', acct: 'A' }]);

eq('no localStorage writes during tests', Object.keys(store).filter(k => k.startsWith('wd_money')), []);
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
