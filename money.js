// ═══════════════════════════════════════════════════════════════
// MONEY — a private, in-browser personal finance hub
//
// The Life Planner's Bills tab tracks due dates; Money is the whole
// picture, modelled on what people use Rocket Money, Monarch, Copilot
// and YNAB for — without linking a bank or uploading anything:
//
//   Overview      safe-to-spend, cash-flow pace, insights, what's next
//   Transactions  quick add, bank CSV import, auto-categorise rules,
//                 search / filters, tags, notes, exclude, CSV export
//   Budgets       monthly limits per category, pace marker, rollover
//   Recurring     subscriptions + bills, detection from transactions,
//                 price-hike alerts, cancel helper, negotiate helper,
//                 savings counter
//   Net worth     accounts (cash, cards, loans, investments, property),
//                 balance history, assets vs debts
//   Goals         savings goals, monthly need, round-up suggestions
//   Debt          snowball vs avalanche payoff planner
//   Credit        score log, bands, card utilisation
//   Reports       income vs spending, cash flow, category trends,
//                 daily heatmap, top merchants, day-of-week, savings rate
//
// Storage (all localStorage, synced like every other wd_ key):
//   wd_money_txns  wd_money_accounts  wd_money_budgets  wd_money_rules
//   wd_money_goals wd_money_subs      wd_money_credit   wd_money_nw
//   wd_money_prefs
// ═══════════════════════════════════════════════════════════════
(() => {
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
    const todayStr = () => ymd(new Date());
    const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
    const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
    const ym = s => String(s).slice(0, 7);
    const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
    const monthName = (m, long) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' }); };
    const daysIn = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
    const fmtDay = s => parse(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const load = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch (e) { return fb; } };
    const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { app.showToast('Storage is full — export something and clear space'); } };
    const esc = s => app.escapeHtml(String(s ?? ''));
    const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
    // Currency follows the one picked in Money settings (shared with the Dashboard money widget).
    const cur = () => { const c = localStorage.getItem('wd_money_cur') || 'USD'; return /^[A-Z]{3}$/.test(c) ? c : 'USD'; };
    const $m = n => { try { return (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: cur() }); } catch (e) { return (Number(n) || 0).toFixed(2); } };
    const $0 = n => { try { return (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: cur(), maximumFractionDigits: 0 }); } catch (e) { return String(Math.round(n || 0)); } };
    const M = n => `<span class="wd-amt">${$m(n)}</span>`;
    const M0 = n => `<span class="wd-amt">${$0(n)}</span>`;
    const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'JPY', 'CHF', 'SEK', 'NOK', 'DKK', 'INR', 'MXN', 'BRL', 'ZAR', 'SGD', 'HKD', 'PHP', 'PLN', 'ILS', 'AED', 'KRW', 'CNY'];
    const sum = (arr, f = x => x) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
    const V = () => window.WDViz;

    // ── Categories (emoji, kind, keywords for auto-categorising) ─────
    const CATS = {
        'Income':            { e: '💰', kind: 'income', kw: 'payroll salary paycheck direct dep deposit income interest dividend refund reimburse venmo cashout zelle from bonus' },
        'Housing':           { e: '🏠', kw: 'rent mortgage hoa landlord apartment property mgmt' },
        'Utilities':         { e: '💡', kw: 'electric power energy water sewer gas co utility pg&e coned duke trash waste' },
        'Phone & internet':  { e: '📶', kw: 'verizon at&t att t-mobile tmobile comcast xfinity spectrum cox internet wireless mobile fiber' },
        'Groceries':         { e: '🛒', kw: 'grocery groceries market kroger safeway whole foods trader joe aldi publix wegmans heb costco sams club food lion giant instacart sprouts' },
        'Dining & drinks':   { e: '🍔', kw: 'restaurant cafe coffee starbucks dunkin mcdonald chipotle pizza doordash uber eats grubhub bar grill taco burger sushi bakery diner kitchen' },
        'Transportation':    { e: '🚗', kw: 'uber lyft shell chevron exxon bp gas station fuel parking toll transit metro subway train bus auto car wash dmv' },
        'Shopping':          { e: '🛍️', kw: 'amazon amzn target walmart best buy ebay etsy shop store mall nike apple store ikea home depot lowes' },
        'Subscriptions':     { e: '🔁', kw: 'netflix spotify hulu disney max hbo youtube premium apple.com icloud google storage prime membership adobe microsoft dropbox patreon audible subscription' },
        'Entertainment':     { e: '🎬', kw: 'movie cinema amc theater ticketmaster steam playstation xbox nintendo concert game' },
        'Health & wellness': { e: '🩺', kw: 'pharmacy cvs walgreens rite aid doctor dental dentist clinic hospital medical vision optometry therapy copay gym fitness planet' },
        'Personal care':     { e: '🧴', kw: 'salon barber spa sephora ulta beauty nail cosmetics' },
        'Insurance':         { e: '🛡️', kw: 'insurance geico progressive state farm allstate premium lemonade' },
        'Debt payments':     { e: '💳', kw: 'loan payment student loan navient sallie car payment credit card payment autopay pmt' },
        'Kids & family':     { e: '🧸', kw: 'daycare childcare school tuition kids toy babysitter' },
        'Pets':              { e: '🐾', kw: 'petco petsmart chewy vet veterinary pet' },
        'Travel':            { e: '✈️', kw: 'airline airlines delta united southwest american air hotel airbnb expedia booking marriott hilton' },
        'Education':         { e: '🎓', kw: 'course udemy coursera books textbook tuition' },
        'Gifts & giving':    { e: '🎁', kw: 'gift donation charity church gofundme' },
        'Fees & charges':    { e: '🧾', kw: 'fee overdraft atm late charge interest charge' },
        'Taxes':             { e: '🏛️', kw: 'irs tax franchise tax board' },
        'Savings':           { e: '🐖', kind: 'save', kw: 'savings transfer to savings' },
        'Transfer':          { e: '🔄', kind: 'transfer', kw: 'transfer xfer credit card payment thank you' },
        'Other':             { e: '📦', kw: '' }
    };
    const CAT_NAMES = Object.keys(CATS);
    const SPEND_CATS = CAT_NAMES.filter(c => !CATS[c].kind);
    const catColor = c => { const i = SPEND_CATS.indexOf(c); return i < 0 ? 'var(--vz-other)' : i < 8 ? V().color(i) : 'var(--vz-other)'; };
    const ACCT_TYPES = {
        checking: { label: 'Checking', icon: '🏦', asset: true }, savings: { label: 'Savings', icon: '🐖', asset: true },
        cash: { label: 'Cash', icon: '💵', asset: true }, investment: { label: 'Investments / retirement', icon: '📈', asset: true },
        property: { label: 'Home / car / property', icon: '🏡', asset: true }, credit: { label: 'Credit card', icon: '💳', asset: false },
        loan: { label: 'Loan / mortgage', icon: '🧾', asset: false }, other: { label: 'Other', icon: '📦', asset: true }
    };
    const FREQ = { weekly: ['Weekly', 7, 52 / 12], biweekly: ['Every 2 weeks', 14, 26 / 12], monthly: ['Monthly', 0, 1], quarterly: ['Every 3 months', 0, 1 / 3], yearly: ['Yearly', 0, 1 / 12] };
    // The k-th renewal after an anchor date. Monthly, quarterly and yearly
    // steps keep the anchor's day of the month and use the last day of a
    // shorter month: a bill on the 31st lands on Feb 28 and Apr 30, and a
    // Feb 29 yearly bill on Feb 28 in other years, without drifting later.
    const monthStepOf = freq => freq === 'quarterly' ? 3 : freq === 'yearly' ? 12 : 1;
    const nthOn = (anchor, freq, k) => {
        const a = parse(anchor);
        const days = FREQ[freq] && FREQ[freq][1];
        if (days) { a.setDate(a.getDate() + days * k); return ymd(a); }
        const y = a.getFullYear(), mo = a.getMonth() + monthStepOf(freq) * k;
        return ymd(new Date(y, mo, Math.min(a.getDate(), new Date(y, mo + 1, 0).getDate())));
    };
    const nextOn = (date, freq) => nthOn(date, freq, 1);
    // Renewal dates from `anchor` on that fall between from and to, both
    // included, however long ago the anchor date is.
    const renewalsBetween = (anchor, freq, from, to) => {
        const out = [];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(anchor)) || !from || !to || from > to) return out;
        let k = 0;
        if (anchor < from) {
            // Start just before the range: a month is at most 31 days, so this never skips one.
            const days = FREQ[freq] && FREQ[freq][1];
            k = Math.max(0, Math.floor(diffDays(anchor, from) / (days || monthStepOf(freq) * 31)));
        }
        for (let guard = 0; guard < 5000; k++, guard++) {
            const d = nthOn(anchor, freq, k);
            if (d > to) break;
            if (d >= from) out.push(d);
        }
        return out;
    };
    const VIEWS = [
        ['overview', 'Overview', 'layout-dashboard'], ['bills', 'Bills', 'receipt'], ['cashflow', 'Cash flow', 'calendar-range'], ['transactions', 'Transactions', 'list'], ['budgets', 'Budgets', 'pie-chart'],
        ['recurring', 'Recurring', 'repeat'], ['networth', 'Net worth', 'landmark'], ['goals', 'Goals', 'target'],
        ['debt', 'Debt payoff', 'trending-down'], ['credit', 'Credit', 'gauge'], ['reports', 'Reports', 'bar-chart-3']
    ];
    const normPayee = s => String(s || '').toLowerCase().replace(/[#*]\s*\d+|\d{3,}|pos |debit |purchase |card \d+|ach |www\.|\.com|[^a-z&' ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
    const titleCase = s => String(s).replace(/\b\w/g, c => c.toUpperCase());

    Object.assign(app, {
        money: null,
        _moneyView: 'overview',
        _txnFilter: { q: '', month: '', cat: '', acct: '', type: '' },

        initMoney() {
            this.money = {
                txns: load('wd_money_txns', []), accounts: load('wd_money_accounts', []), budgets: load('wd_money_budgets', {}),
                rules: load('wd_money_rules', []), goals: load('wd_money_goals', []), subs: load('wd_money_subs', []),
                credit: load('wd_money_credit', []), nw: load('wd_money_nw', []),
                prefs: Object.assign({ income: 0, lowBalance: 100, logBills: true, rollover: false, strategy: 'avalanche', extra: 100, saved: 0, savedLog: [] }, load('wd_money_prefs', {}))
            };
            this._moneyView = localStorage.getItem('wd_money_view') || 'overview';
        },
        _saveMoney(...which) {
            const m = this.money;
            (which.length ? which : ['txns', 'accounts', 'budgets', 'rules', 'goals', 'subs', 'credit', 'nw', 'prefs']).forEach(k => save('wd_money_' + k, m[k]));
        },
        moneyCats: () => CATS,
        _renewalsBetween: renewalsBetween,
        moneyFmt: { $m: n => $m(n), $0: n => $0(n), cur: () => cur(), CURRENCIES },

        // ── Derived numbers ─────────────────────────────────────────
        _isSpend: t => t.amount < 0 && !t.excluded && !CATS[t.cat]?.kind,
        _isIncome: t => t.amount > 0 && !t.excluded && t.cat !== 'Transfer',
        _txIn(month) { return this.money.txns.filter(t => ym(t.date) === month); },
        _spentIn(month, cat) { return -sum(this._txIn(month).filter(t => this._isSpend(t) && (!cat || t.cat === cat)), t => t.amount); },
        _incomeIn(month) { return sum(this._txIn(month).filter(t => this._isIncome(t)), t => t.amount); },
        _guessCat(payee, amount) {
            const p = ' ' + String(payee || '').toLowerCase() + ' ';
            const rule = this.money.rules.find(r => r.match && p.includes(r.match.toLowerCase()));
            if (rule) return rule.cat;
            // Learn from your own history first: the last category used for this payee.
            const n = normPayee(payee);
            if (n) { const prev = [...this.money.txns].reverse().find(t => normPayee(t.payee) === n && t.cat); if (prev) return prev.cat; }
            let best = null, bestLen = 0;
            for (const [c, def] of Object.entries(CATS)) {
                if (c === 'Income' && amount < 0) continue;
                def.kw.split(' ').forEach(k => { if (k.length > 2 && p.includes(k) && k.length > bestLen) { best = c; bestLen = k.length; } });
            }
            return best || (amount > 0 ? 'Income' : 'Other');
        },
        _netWorth() {
            const a = this.money.accounts.filter(x => !x.hidden);
            const assets = sum(a.filter(x => ACCT_TYPES[x.type]?.asset), x => x.balance);
            const debts = sum(a.filter(x => !ACCT_TYPES[x.type]?.asset), x => Math.abs(x.balance));
            return { assets, debts, net: assets - debts };
        },
        _snapNetWorth() {
            const { assets, debts } = this._netWorth();
            const d = todayStr();
            const nw = this.money.nw.filter(x => x.d !== d);
            nw.push({ d, assets: round2(assets), debts: round2(debts) });
            this.money.nw = nw.sort((a, b) => a.d.localeCompare(b.d)).slice(-730);
            this._saveMoney('nw');
        },
        // Every recurring outflow between two dates: tracked subscriptions + Bills.
        _recurringBetween(from, to) {
            const out = [];
            this.money.subs.filter(s => s.status !== 'cancelled' && s.next).forEach(s => {
                renewalsBetween(s.next, s.freq, from, to).forEach(d => out.push({ date: d, name: s.name, amount: Number(s.amount) || 0, kind: 'sub', ref: s }));
            });
            if (this._billsBetween) this._billsBetween(from, to).forEach(o => out.push({ date: o.date, name: o.bill.name, amount: Number(o.bill.amount) || 0, kind: 'bill', ref: o.bill, paid: o.paid }));
            return out.sort((a, b) => a.date.localeCompare(b.date));
        },
        _monthlyRecurring() {
            const subs = sum(this.money.subs.filter(s => s.status !== 'cancelled'), s => s.amount * (FREQ[s.freq]?.[2] ?? 1));
            const per = { once: 0, weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };
            const bills = sum(this.bills || [], b => b.amount * (per[b.freq] ?? 1));
            return { subs, bills, total: subs + bills };
        },
        _safeToSpend() {
            const today = todayStr(), month = ym(today);
            const end = `${month}-${pad(daysIn(month))}`;
            const income = Math.max(this._incomeIn(month), Number(this.money.prefs.income) || 0, this._payMonthly ? this._payMonthly() : 0);
            const spent = this._spentIn(month);
            const upcoming = sum(this._recurringBetween(today, end).filter(r => !r.paid), r => r.amount);
            const goalPlan = sum(this.money.goals.filter(g => !g.done), g => this._goalNeed(g));
            const left = income - spent - upcoming - goalPlan;
            const daysLeft = daysIn(month) - parse(today).getDate() + 1;
            return { income, spent, upcoming, goalPlan, left, perDay: left / daysLeft, daysLeft };
        },
        _goalNeed(g) {
            const left = Math.max(0, g.target - g.saved);
            if (!g.date || !left) return 0;
            const months = Math.max(1, (parse(g.date).getFullYear() - new Date().getFullYear()) * 12 + parse(g.date).getMonth() - new Date().getMonth());
            return left / months;
        },
        _budgetFor(cat, month) {
            const base = Number(this.money.budgets[cat]) || 0;
            if (!base || !this.money.prefs.rollover) return base;
            const prev = addMonths(month, -1);
            if (!this.money.txns.some(t => ym(t.date) <= prev)) return base;
            return base + Math.max(-base, base - this._spentIn(prev, cat));
        },
        // Charges from the same payee at a steady rhythm and similar amount that aren't tracked yet.
        _detectRecurring() {
            const groups = {};
            this.money.txns.filter(t => t.amount < 0 && !t.excluded && !CATS[t.cat]?.kind).forEach(t => { const k = normPayee(t.payee); if (k) (groups[k] = groups[k] || []).push(t); });
            const tracked = new Set(this.money.subs.map(s => normPayee(s.name)).concat((this.bills || []).map(b => normPayee(b.name))));
            const dismissed = new Set(this.money.prefs.dismissedRec || []);
            const out = [];
            Object.entries(groups).forEach(([k, list]) => {
                if (list.length < 2 || tracked.has(k) || dismissed.has(k)) return;
                list.sort((a, b) => a.date.localeCompare(b.date));
                const gaps = list.slice(1).map((t, i) => diffDays(list[i].date, t.date));
                const avg = sum(gaps) / gaps.length;
                const freq = avg >= 5 && avg <= 9 ? 'weekly' : avg >= 12 && avg <= 16 ? 'biweekly' : avg >= 26 && avg <= 35 ? 'monthly' : avg >= 85 && avg <= 95 ? 'quarterly' : avg >= 350 && avg <= 380 ? 'yearly' : null;
                if (!freq) return;
                const amts = list.map(t => -t.amount);
                const last = amts[amts.length - 1];
                if (Math.max(...amts) - Math.min(...amts) > Math.max(3, last * 0.2)) return;
                out.push({ key: k, name: titleCase(k), amount: last, freq, last: list[list.length - 1].date, count: list.length, cat: list[list.length - 1].cat, hike: amts.length > 1 && last > amts[amts.length - 2] + 0.01 ? last - amts[amts.length - 2] : 0 });
            });
            return out.sort((a, b) => b.amount - a.amount);
        },
        _insights() {
            const today = todayStr(), month = ym(today), prev = addMonths(month, -1);
            const dom = parse(today).getDate();
            const out = [];
            const thisBy = {}, prevBy = {};
            this._txIn(month).filter(t => this._isSpend(t)).forEach(t => { thisBy[t.cat] = (thisBy[t.cat] || 0) - t.amount; });
            this._txIn(prev).filter(t => this._isSpend(t) && parse(t.date).getDate() <= dom).forEach(t => { prevBy[t.cat] = (prevBy[t.cat] || 0) - t.amount; });
            Object.entries(thisBy).forEach(([c, v]) => {
                const p = prevBy[c] || 0;
                if (p > 20 && v > p * 1.25 && v - p > 25) out.push({ tone: 'warn', icon: '📈', text: `${CATS[c]?.e || ''} ${c} is up ${M0(v - p)} versus this point last month.` });
                if (p > 40 && v < p * 0.7) out.push({ tone: 'good', icon: '🎉', text: `${CATS[c]?.e || ''} ${c} is down ${M0(p - v)} versus this point last month. Nice.` });
            });
            SPEND_CATS.forEach(c => {
                const lim = this._budgetFor(c, month);
                if (lim && (thisBy[c] || 0) > lim) out.push({ tone: 'bad', icon: '🚨', text: `Over budget on ${c}: ${M0(thisBy[c])} of ${M0(lim)}.` });
                else if (lim && (thisBy[c] || 0) > lim * 0.85) out.push({ tone: 'warn', icon: '⚠️', text: `${c} is at ${Math.round(thisBy[c] / lim * 100)}% of budget with ${daysIn(month) - dom} days to go.` });
            });
            const big = this._txIn(month).filter(t => this._isSpend(t)).sort((a, b) => a.amount - b.amount)[0];
            if (big && -big.amount > 100) out.push({ tone: 'info', icon: '🧾', text: `Biggest purchase this month: ${esc(big.payee)} (${M(-big.amount)}).` });
            const rec = this._detectRecurring();
            if (rec.length) out.push({ tone: 'info', icon: '🔍', text: `Found ${rec.length} repeating charge${rec.length > 1 ? 's' : ''} you're not tracking yet.`, action: `app.setMoneyView('recurring')`, label: 'Review' });
            rec.filter(r => r.hike).forEach(r => out.push({ tone: 'warn', icon: '⬆️', text: `${esc(r.name)} went up by ${M(r.hike)} on its last charge.` }));
            this.money.subs.filter(s => s.status === 'active' && s.priceHistory?.length > 1).forEach(s => {
                const h = s.priceHistory, d = h[h.length - 1].a - h[h.length - 2].a;
                if (d > 0 && diffDays(h[h.length - 1].d, today) < 60) out.push({ tone: 'warn', icon: '⬆️', text: `${esc(s.name)} raised its price by ${M(d)} (${M(d * 12 / (FREQ[s.freq]?.[2] ? 1 / FREQ[s.freq][2] : 1))}/yr).` });
            });
            const subsYear = this._monthlyRecurring().subs * 12;
            if (subsYear > 0) out.push({ tone: 'info', icon: '🔁', text: `Subscriptions cost you ${M0(subsYear)} a year. Anything you haven't used in a month?`, action: `app.setMoneyView('recurring')`, label: 'Audit' });
            this.money.accounts.filter(a => (a.type === 'checking') && a.balance < (this.money.prefs.lowBalance || 0)).forEach(a => out.push({ tone: 'bad', icon: '🪫', text: `${esc(a.name)} is low: ${M(a.balance)}.` }));
            const cards = this.money.accounts.filter(a => a.type === 'credit' && a.limit > 0);
            if (cards.length) {
                const util = sum(cards, a => Math.abs(a.balance)) / sum(cards, a => a.limit);
                if (util > 0.3) out.push({ tone: 'warn', icon: '💳', text: `Card utilisation is ${Math.round(util * 100)}%. Under 30% usually helps your credit score.` });
            }
            const ru = this._roundUps(month);
            if (ru > 3 && this.money.goals.some(g => !g.done)) out.push({ tone: 'good', icon: '🪙', text: `Rounding up this month's purchases would save ${M(ru)}.`, action: 'app.openRoundUp()', label: 'Save it' });
            return out;
        },
        _roundUps(month) { return round2(sum(this._txIn(month).filter(t => this._isSpend(t)), t => { const a = -t.amount; return Math.ceil(a) - a; })); },

        // ── Shell ───────────────────────────────────────────────────
        setMoneyView(v) {
            this._moneyView = v;
            localStorage.setItem('wd_money_view', v);
            if (this.currentTab !== 'money') this.switchTab('money'); else this.renderMoneyTab();
            document.getElementById('money')?.scrollTo?.({ top: 0 });
        },
        renderMoneyTab() {
            const root = document.getElementById('money-root');
            if (!root || !this.money) return;
            const v = VIEWS.find(x => x[0] === this._moneyView) ? this._moneyView : 'overview';
            const hasData = this.money.txns.length || this.money.accounts.length || this.money.subs.length || (this.bills || []).length;
            const body = this['_mv_' + v]();
            root.innerHTML = `
            <div class="max-w-6xl mx-auto pb-24 md:pb-10">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                        <h2 class="text-3xl font-black">Money &amp; Bills</h2>
                        <p class="text-sm text-slate-500">Bills, budgets, subscriptions, net worth and more — private, on this device. No bank login needed.</p>
                    </div>
                    <div class="flex flex-wrap gap-2">
                        <button onclick="app.toggleHideAmounts()" class="${this._ghostBtnCls} flex items-center gap-2" title="Blur amounts for screen sharing (Shift+H)"><i data-lucide="${document.body.classList.contains('wd-private') ? 'eye' : 'eye-off'}" class="w-4 h-4"></i><span class="hidden sm:inline">${document.body.classList.contains('wd-private') ? 'Show' : 'Hide'} amounts</span></button>
                        <button onclick="app.openMoneySettings()" class="${this._ghostBtnCls} !px-3" title="Money settings — income, currency, paychecks" aria-label="Money settings"><i data-lucide="settings-2" class="w-4 h-4"></i></button>
                        <button onclick="app.openTxnModal()" class="${this._btnCls} flex items-center gap-2"><i data-lucide="plus" class="w-4 h-4"></i> Add transaction</button>
                    </div>
                </div>
                <div class="mn-tabs flex gap-1 overflow-x-auto no-scrollbar mb-6 glass p-1 rounded-2xl" role="tablist">
                    ${VIEWS.map(([id, label, icon]) => `<button role="tab" aria-selected="${id === v}" onclick="app.setMoneyView('${id}')" class="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold ${id === v ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:bg-white/60 dark:hover:bg-slate-800/60'}"><i data-lucide="${icon}" class="w-4 h-4"></i>${label}</button>`).join('')}
                </div>
                ${this._demoBanner()}
                ${!hasData && v === 'overview' ? this._moneyEmpty() : body}
            </div>`;
            this._rebuildIcons();
            if (this._afterMoneyRender) { const f = this._afterMoneyRender; this._afterMoneyRender = null; f(); }
        },
        _moneyEmpty() {
            return `<div class="glass p-8 rounded-3xl text-center max-w-2xl mx-auto">
                <div class="text-5xl mb-3">🧭</div>
                <div class="font-black text-2xl mb-2">See all your money in one calm place</div>
                <p class="text-slate-500 mb-6">Start any way you like. Everything stays in this browser (and your account, if you sync).</p>
                <div class="grid sm:grid-cols-2 gap-3 text-left mb-6">
                    <button onclick="app.openImportCSV()" class="glass p-4 rounded-2xl hover:ring-2 hover:ring-indigo-400"><div class="font-bold">📥 Import a bank CSV</div><div class="text-xs text-slate-500">Download transactions from your bank's website, drop the file here. We auto-categorise.</div></button>
                    <button onclick="app.openAccountModal()" class="glass p-4 rounded-2xl hover:ring-2 hover:ring-indigo-400"><div class="font-bold">🏦 Add your accounts</div><div class="text-xs text-slate-500">Checking, savings, cards, loans — see your net worth.</div></button>
                    <button onclick="app.openSubModal()" class="glass p-4 rounded-2xl hover:ring-2 hover:ring-indigo-400"><div class="font-bold">🔁 List your subscriptions</div><div class="text-xs text-slate-500">See what they cost per year and get help cancelling.</div></button>
                    <button onclick="app.openTxnModal()" class="glass p-4 rounded-2xl hover:ring-2 hover:ring-indigo-400"><div class="font-bold">✍️ Log spending as you go</div><div class="text-xs text-slate-500">Or type “$12 lunch” in Smart capture (press <kbd>Q</kbd>).</div></button>
                </div>
                <button onclick="app.loadMoneyDemo()" class="text-sm font-bold text-indigo-500 hover:underline">Just exploring? Load sample data →</button>
            </div>`;
        },
        _card(title, body, extra = '', cls = '') {
            return `<section class="glass p-5 rounded-2xl ${cls}"><div class="flex items-center justify-between gap-2 mb-3"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">${title}</h3>${extra}</div>${body}</section>`;
        },
        _stat(label, value, sub, extra = '') {
            return `<div class="glass p-4 rounded-2xl min-w-0"><div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="text-[11px] font-bold uppercase tracking-widest text-slate-400">${label}</div><div class="text-2xl font-black mt-1 tabular-nums truncate">${value}</div>${sub ? `<div class="text-xs text-slate-400 mt-0.5">${sub}</div>` : ''}</div>${extra}</div></div>`;
        },

        // ── Overview ───────────────────────────────────────────────
        _mv_overview() {
            const today = todayStr(), month = ym(today), prev = addMonths(month, -1);
            const s = this._safeToSpend();
            const nw = this._netWorth();
            const spent = s.spent, lastAtPoint = -sum(this._txIn(prev).filter(t => this._isSpend(t) && parse(t.date).getDate() <= parse(today).getDate()), t => t.amount);
            const budgetTotal = sum(SPEND_CATS, c => this._budgetFor(c, month));
            // Cumulative spend, this month vs last.
            const dim = Math.max(daysIn(month), daysIn(prev)), dayNow = parse(today).getDate();
            const cum = (m, upTo) => { const by = {}; this._txIn(m).filter(t => this._isSpend(t)).forEach(t => { const d = parse(t.date).getDate(); by[d] = (by[d] || 0) - t.amount; }); let acc = 0; return Array.from({ length: dim }, (_, i) => { if (i + 1 > Math.min(upTo, daysIn(m))) return null; acc += by[i + 1] || 0; return round2(acc); }); };
            const series = [{ name: monthName(month), values: cum(month, dayNow), color: 'var(--vz-s1)' }, { name: monthName(prev), values: cum(prev, 99), color: 'var(--vz-other)', dashed: true }];
            const byCat = {};
            this._txIn(month).filter(t => this._isSpend(t)).forEach(t => { byCat[t.cat] = (byCat[t.cat] || 0) - t.amount; });
            const next = this._recurringBetween(today, addDays(today, 14)).filter(r => !r.paid).slice(0, 8);
            const ins = this._insights().slice(0, 6);
            const tone = { good: 'text-emerald-600', bad: 'text-rose-500', warn: 'text-amber-600', info: 'text-slate-500' };
            const recent = [...this.money.txns].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
            const nwHist = this.money.nw.slice(-30).map(x => x.assets - x.debts);
            return `
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                ${this._stat('Safe to spend', `<span class="${s.left < 0 ? 'text-rose-500' : ''}">${M0(s.left)}</span>`, `${M0(Math.max(0, s.perDay))}/day for ${s.daysLeft} days`, `<button onclick="app.explainSafe()" class="text-slate-400 hover:text-indigo-500" aria-label="How is this worked out?"><i data-lucide="info" class="w-4 h-4"></i></button>`)}
                ${this._stat('Spent this month', M0(spent), lastAtPoint ? `${spent > lastAtPoint ? '▲' : '▼'} ${M0(Math.abs(spent - lastAtPoint))} vs last month` : budgetTotal ? `of ${M0(budgetTotal)} budgeted` : 'No spending logged yet')}
                ${this._stat('Income this month', M0(this._incomeIn(month)), this.money.prefs.income ? `Expected ${M0(this.money.prefs.income)}` : '<button onclick="app.openMoneySettings()" class="text-indigo-500 font-bold">Set expected income</button>')}
                ${this._stat('Net worth', M0(nw.net), `${M0(nw.assets)} assets · ${M0(nw.debts)} debts`, V().spark(nwHist, { color: nw.net >= 0 ? 'var(--vz-good)' : 'var(--vz-bad)' }))}
            </div>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 space-y-6">
                    ${this._card('Spending pace · this month vs last', V().line(Array.from({ length: dim }, (_, i) => `${monthName(month)} ${i + 1}`), series, { title: 'Cumulative spending', target: budgetTotal }) + (budgetTotal ? `<p class="text-xs text-slate-400 mt-2">Budget for the month: ${M0(budgetTotal)}</p>` : ''))}
                    ${this._card('Where it went', V().donut(Object.entries(byCat).map(([c, v]) => ({ label: `${CATS[c]?.e || ''} ${c}`, value: round2(v), color: catColor(c) })), { sub: 'spent', title: 'Spending by category', empty: 'No spending logged this month' }), `<button onclick="app.setMoneyView('reports')" class="text-[11px] font-bold text-indigo-500 hover:underline">Reports →</button>`)}
                    ${this._card('Recent transactions', recent.length ? recent.map(t => this._txnRow(t)).join('') : '<p class="text-sm text-slate-400">No transactions yet.</p>', `<button onclick="app.setMoneyView('transactions')" class="text-[11px] font-bold text-indigo-500 hover:underline">All →</button>`)}
                </div>
                <div class="space-y-6">
                    ${this._card('Insights', ins.length ? `<ul class="space-y-2.5">${ins.map(i => `<li class="flex gap-2 text-sm"><span>${i.icon}</span><span class="flex-1 ${tone[i.tone]}">${i.text}${i.action ? ` <button onclick="${i.action}" class="font-bold text-indigo-500 hover:underline">${i.label} →</button>` : ''}</span></li>`).join('')}</ul>` : '<p class="text-sm text-slate-400">Insights appear as you log spending.</p>')}
                    ${this._card('Coming up · 14 days', next.length ? next.map(r => `<div class="flex items-center gap-2 py-1.5 text-sm"><span class="w-14 text-[11px] font-bold ${r.date === today ? 'text-amber-600' : 'text-slate-400'}">${r.date === today ? 'Today' : parse(r.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span><span class="flex-1 truncate">${esc(r.name)}</span><span class="text-[10px] uppercase font-bold text-slate-400">${r.kind}</span><b class="tabular-nums">${M(r.amount)}</b></div>`).join('') + `<div class="text-xs text-slate-400 mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">Total ${M(sum(next, r => r.amount))}</div>` : '<p class="text-sm text-slate-400">Nothing recurring in the next two weeks.</p>', `<button onclick="app.setMoneyView('recurring')" class="text-[11px] font-bold text-indigo-500 hover:underline">Recurring →</button>`)}
                    ${this._card('Budgets', this._budgetMini(month), `<button onclick="app.setMoneyView('budgets')" class="text-[11px] font-bold text-indigo-500 hover:underline">Edit →</button>`)}
                    ${this.money.goals.length ? this._card('Goals', `<div class="flex flex-wrap gap-3">${this.money.goals.slice(0, 4).map(g => `<button onclick="app.setMoneyView('goals')" class="text-center">${V().ring(g.saved / (g.target || 1), { size: 70, label: g.name, center: g.emoji || '🎯' })}<div class="text-[11px] font-bold mt-1 truncate max-w-[70px]">${esc(g.name)}</div></button>`).join('')}</div>`) : ''}
                </div>
            </div>`;
        },
        explainSafe() {
            const s = this._safeToSpend();
            this.lifeModal('How “safe to spend” works', `
                <div class="space-y-2 text-sm">
                    <div class="flex justify-between"><span>Income this month (actual or expected, whichever is higher)</span><b>${M(s.income)}</b></div>
                    <div class="flex justify-between"><span>− Spent so far</span><b>${M(s.spent)}</b></div>
                    <div class="flex justify-between"><span>− Bills & subscriptions still due this month</span><b>${M(s.upcoming)}</b></div>
                    <div class="flex justify-between"><span>− Monthly saving for your goals</span><b>${M(s.goalPlan)}</b></div>
                    <div class="flex justify-between border-t pt-2 border-slate-200 dark:border-slate-700 text-base"><span class="font-bold">= Safe to spend</span><b>${M(s.left)}</b></div>
                    <p class="text-slate-500 pt-2">Spread over the ${s.daysLeft} days left, that's about <b>${M(Math.max(0, s.perDay))}</b> a day.</p>
                </div>
                <div class="flex justify-end gap-2 mt-5"><button onclick="app.openMoneySettings()" class="${this._ghostBtnCls}">Set expected income</button><button onclick="app.closeLifeModal()" class="${this._btnCls}">Got it</button></div>`);
        },
        _budgetMini(month) {
            const rows = SPEND_CATS.filter(c => this._budgetFor(c, month)).map(c => ({ c, lim: this._budgetFor(c, month), sp: this._spentIn(month, c) })).sort((a, b) => b.sp / b.lim - a.sp / a.lim).slice(0, 5);
            if (!rows.length) return `<p class="text-sm text-slate-400 mb-2">No budgets yet.</p><button onclick="app.autoBudgets()" class="text-sm font-bold text-indigo-500 hover:underline">✨ Suggest budgets from my spending</button>`;
            return rows.map(r => this._budgetBar(r.c, r.sp, r.lim, month, true)).join('');
        },
        _budgetBar(cat, spent, lim, month, compact) {
            const pct = lim ? spent / lim : 0;
            const pace = month === ym(todayStr()) ? parse(todayStr()).getDate() / daysIn(month) : 1;
            const col = pct > 1 ? 'var(--vz-bad)' : pct > pace + 0.1 ? 'var(--vz-warn)' : catColor(cat);
            return `<div class="${compact ? 'mb-2.5' : 'mb-4'}" data-vz-tip data-tip="${esc(cat)}\n${$m(spent)} of ${$m(lim)}\n${pct > 1 ? 'Over by ' + $m(spent - lim) : $m(lim - spent) + ' left'}\nPace marker: where you'd be if spending evenly">
                <div class="flex justify-between text-sm mb-1"><span class="truncate">${CATS[cat]?.e || ''} ${esc(cat)}</span><span class="tabular-nums text-xs ${pct > 1 ? 'text-rose-500 font-bold' : 'text-slate-500'}">${M0(spent)} / ${M0(lim)}</span></div>
                <div class="relative h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-visible"><div class="h-full rounded-full" style="width:${Math.min(100, pct * 100).toFixed(1)}%;background:${col}"></div><div class="absolute -top-1 h-4 w-0.5 bg-slate-500/70 dark:bg-slate-300/70 rounded" style="left:${(pace * 100).toFixed(1)}%" aria-hidden="true"></div></div>
                ${!compact ? `<div class="text-[11px] text-slate-400 mt-1">${pct > 1 ? `<span class="text-rose-500 font-bold">Over by ${M(spent - lim)}</span>` : `${M(lim - spent)} left`}${month === ym(todayStr()) && pct <= 1 ? ` · ${M0((lim - spent) / Math.max(1, daysIn(month) - parse(todayStr()).getDate() + 1))}/day` : ''}</div>` : ''}
            </div>`;
        },

        // ── Bills (the old Bills tab, now a Money section) ────────────
        _mv_bills() {
            this._afterMoneyRender = () => this.renderBills();
            return '<div id="bills-root" class="mn-bills"></div>';
        },

        // ── Transactions ───────────────────────────────────────────
        _txnRow(t, full) {
            const c = CATS[t.cat] || CATS.Other;
            const acct = full && t.acct ? this.money.accounts.find(a => a.id === t.acct) : null;
            const sel = full && this._txnSelect;
            const on = sel && this._txnSel.has(t.id);
            return `<${sel ? 'label' : 'button'} ${sel ? '' : `onclick="app.openTxnModal('${t.id}')"`} class="w-full flex items-center gap-3 py-2 text-left hover:bg-white/40 dark:hover:bg-slate-800/40 rounded-xl px-1 cursor-pointer ${t.excluded ? 'opacity-50' : ''} ${on ? 'bg-indigo-50 dark:bg-indigo-900/30' : ''}">
                ${sel ? `<input type="checkbox" ${on ? 'checked' : ''} onchange="app.txnToggleSel('${t.id}', this.checked)" class="w-5 h-5 accent-indigo-600 shrink-0" aria-label="Select ${esc(t.payee || 'transaction')}">` : ''}
                <span class="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-lg" style="background:color-mix(in srgb, ${catColor(t.cat)} 18%, transparent)">${c.e}</span>
                <span class="flex-1 min-w-0"><span class="block truncate font-medium">${esc(t.payee || '(no description)')}</span><span class="block text-[11px] text-slate-400 truncate">${fmtDay(t.date)} · ${esc(t.cat)}${acct ? ' · ' + esc(acct.name) : ''}${t.tags?.length ? ' · ' + t.tags.map(x => '#' + esc(x)).join(' ') : ''}${t.note ? ' · ' + esc(t.note) : ''}${t.excluded ? ' · excluded' : ''}${t.splitOf ? ' · ✂️ split' : ''}</span></span>
                ${t.demo ? '<span class="mn-sample">Sample</span>' : ''}
                <span class="font-bold tabular-nums ${t.amount > 0 ? 'text-emerald-600' : ''}">${t.amount > 0 ? '+' : ''}${M(t.amount)}</span>
            </${sel ? 'label' : 'button'}>`;
        },
        _filteredTxns() {
            const f = this._txnFilter, q = f.q.toLowerCase();
            return this.money.txns.filter(t => (!f.month || ym(t.date) === f.month) && (!f.cat || t.cat === f.cat) && (!f.acct || t.acct === f.acct)
                && (!f.type || (f.type === 'spend' ? t.amount < 0 : t.amount > 0))
                && (!q || [t.payee, t.note, t.cat, ...(t.tags || [])].join(' ').toLowerCase().includes(q) || String(Math.abs(t.amount)).includes(q)))
                .sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
        },
        setTxnFilter(k, v) { this._txnFilter[k] = v; this._renderTxnList(); },
        _renderTxnList() {
            const el = document.getElementById('mn-txn-list');
            if (!el) return this.renderMoneyTab();
            const list = this._filteredTxns();
            const out = -sum(list.filter(t => this._isSpend(t)), t => t.amount), inc = sum(list.filter(t => this._isIncome(t)), t => t.amount);
            const shown = list.slice(0, this._txnLimit || 150);
            let lastDay = '';
            this._txnVisible = list.map(t => t.id);
            el.innerHTML = this._bulkBar() + `<div class="flex flex-wrap gap-4 text-xs text-slate-500 mb-3"><span>${list.length} transaction${list.length === 1 ? '' : 's'}</span><span>Spent <b class="text-slate-700 dark:text-slate-200">${M(out)}</b></span><span>Income <b class="text-emerald-600">${M(inc)}</b></span><span>Net <b>${M(inc - out)}</b></span></div>` +
                (shown.map(t => { const head = t.date !== lastDay ? `<div class="text-[11px] font-bold uppercase tracking-widest text-slate-400 mt-3 mb-1">${fmtDay(t.date)}</div>` : ''; lastDay = t.date; return head + this._txnRow(t, true); }).join('') || '<p class="text-sm text-slate-400 py-6 text-center">No transactions match.</p>') +
                (list.length > shown.length ? `<button onclick="app._txnLimit=(app._txnLimit||150)+200;app._renderTxnList()" class="w-full mt-3 ${this._ghostBtnCls}">Show more (${list.length - shown.length})</button>` : '');
            this._rebuildIcons();
        },
        _mv_transactions() {
            const months = [...new Set(this.money.txns.map(t => ym(t.date)))].sort().reverse();
            const f = this._txnFilter;
            const sel = 'bg-white/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm';
            this._afterMoneyRender = () => this._renderTxnList();
            return `<div class="grid grid-cols-1 lg:grid-cols-4 gap-6">
                <div class="lg:col-span-3 glass p-5 rounded-2xl">
                    <div class="flex flex-wrap gap-2 mb-2">
                        <input type="search" value="${esc(f.q)}" oninput="app.setTxnFilter('q', this.value)" placeholder="Search payee, note, #tag, amount…" class="${sel} flex-1 min-w-[180px]">
                        <select onchange="app.setTxnFilter('month', this.value)" class="${sel}"><option value="">All months</option>${months.map(m => `<option value="${m}" ${f.month === m ? 'selected' : ''}>${monthName(m, true)}</option>`).join('')}</select>
                        <select onchange="app.setTxnFilter('cat', this.value)" class="${sel}"><option value="">All categories</option>${CAT_NAMES.map(c => `<option ${f.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
                        ${this.money.accounts.length ? `<select onchange="app.setTxnFilter('acct', this.value)" class="${sel}"><option value="">All accounts</option>${this.money.accounts.map(a => `<option value="${a.id}" ${f.acct === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>` : ''}
                        <select onchange="app.setTxnFilter('type', this.value)" class="${sel}"><option value="">In & out</option><option value="spend" ${f.type === 'spend' ? 'selected' : ''}>Money out</option><option value="income" ${f.type === 'income' ? 'selected' : ''}>Money in</option></select>
                    </div>
                    <div id="mn-txn-list"></div>
                </div>
                <div class="space-y-4">
                    ${this._card('Add & import', `<div class="grid gap-2">
                        <button onclick="app.openTxnModal()" class="${this._btnCls} text-sm">+ Add transaction</button>
                        <button onclick="app.txnSelectMode(!app._txnSelect)" class="${this._ghostBtnCls} text-sm">${this._txnSelect ? '✓ Done selecting' : '☑️ Select & bulk edit'}</button>
                        <button onclick="app.openImportCSV()" class="${this._ghostBtnCls} text-sm">📥 Import bank CSV</button>
                        <button onclick="app.exportTxnsCSV()" class="${this._ghostBtnCls} text-sm">📤 Export CSV</button>
                    </div>`)}
                    ${this._card('Auto-categorise rules', `${this.money.rules.length ? this.money.rules.map((r, i) => `<div class="flex items-center gap-2 text-sm py-1"><span class="flex-1 truncate">“${esc(r.match)}” → ${CATS[r.cat]?.e || ''} ${esc(r.cat)}</span><button onclick="app.removeRule(${i})" class="text-slate-400 hover:text-rose-500" aria-label="Remove rule"><i data-lucide="x" class="w-4 h-4"></i></button></div>`).join('') : '<p class="text-xs text-slate-400 mb-2">When a description contains some text, file it under a category. Also created when you re-categorise a transaction.</p>'}
                        <button onclick="app.openRuleModal()" class="text-sm font-bold text-indigo-500 hover:underline mt-1">+ Add rule</button>`)}
                </div>
            </div>`;
        },
        openTxnModal(id, prefill = {}) {
            const t = this.money.txns.find(x => x.id === id) || Object.assign({ date: todayStr(), amount: -0, payee: '', cat: '', acct: '', note: '', tags: [] }, prefill);
            const isEdit = !!t.id;
            const out = !(t.amount > 0);
            this.lifeModal(isEdit ? 'Edit transaction' : 'Add a transaction', `
                <div class="seg flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-3" role="radiogroup">
                    <button data-dir="out" class="flex-1 py-2 rounded-lg text-sm font-bold ${out ? 'bg-white dark:bg-slate-700 shadow' : 'text-slate-500'}">Money out</button>
                    <button data-dir="in" class="flex-1 py-2 rounded-lg text-sm font-bold ${!out ? 'bg-white dark:bg-slate-700 shadow' : 'text-slate-500'}">Money in</button>
                </div>
                <div class="grid grid-cols-2 gap-3">
                    ${this._field('Amount', `<input id="tx-amt" type="number" inputmode="decimal" step="0.01" min="0" class="${this._inputCls} text-lg font-bold" value="${t.amount ? Math.abs(t.amount) : ''}">`)}
                    ${this._field('Date', `<input id="tx-date" type="date" class="${this._inputCls}" value="${t.date}">`)}
                </div>
                ${this._field('Payee / description', `<input id="tx-payee" class="${this._inputCls}" value="${esc(t.payee)}" placeholder="Trader Joe's, paycheck, rent…" list="tx-payees"><datalist id="tx-payees">${[...new Set(this.money.txns.map(x => x.payee))].slice(-80).map(p => `<option value="${esc(p)}">`).join('')}</datalist>`)}
                <div class="grid grid-cols-2 gap-3">
                    ${this._field('Category', `<select id="tx-cat" class="${this._inputCls}">${CAT_NAMES.map(c => `<option value="${c}" ${t.cat === c ? 'selected' : ''}>${CATS[c].e} ${c}</option>`).join('')}</select>`)}
                    ${this._field('Account', `<select id="tx-acct" class="${this._inputCls}"><option value="">—</option>${this.money.accounts.map(a => `<option value="${a.id}" ${t.acct === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>`)}
                </div>
                <div class="grid grid-cols-2 gap-3">
                    ${this._field('Tags', `<input id="tx-tags" class="${this._inputCls}" value="${esc((t.tags || []).join(', '))}" placeholder="vacation, work">`)}
                    ${this._field('Note', `<input id="tx-note" class="${this._inputCls}" value="${esc(t.note)}">`)}
                </div>
                <label class="flex items-center gap-2 mb-2 text-sm"><input id="tx-excl" type="checkbox" ${t.excluded ? 'checked' : ''} class="w-4 h-4 accent-indigo-500"> Leave out of budgets & reports</label>
                <label class="flex items-center gap-2 mb-2 text-sm ${isEdit ? 'hidden' : ''}"><input id="tx-rule" type="checkbox" class="w-4 h-4 accent-indigo-500"> Always use this category for this payee</label>
                ${isEdit && t.amount < 0 ? `<div class="flex flex-wrap gap-3 text-sm font-bold mb-1">${t.splitOf ? `<button onclick="app.unsplitTxn('${t.splitOf}')" class="text-indigo-500 hover:underline">↩︎ Merge split back together</button>` : `<button onclick="app.openSplitTxn('${t.id}')" class="text-indigo-500 hover:underline">✂️ Split across categories</button>`}</div>` : ''}
                <div class="flex justify-between gap-2 mt-4">
                    ${isEdit ? `<button onclick="app.deleteTxn('${t.id}')" class="text-red-500 font-bold text-sm px-3">Delete</button>` : '<span></span>'}
                    <div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="tx-save" class="${this._btnCls}">Save</button></div>
                </div>`, wrap => {
                let dir = out ? 'out' : 'in';
                const q = s => wrap.querySelector(s);
                wrap.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => {
                    dir = b.dataset.dir;
                    wrap.querySelectorAll('[data-dir]').forEach(x => x.className = `flex-1 py-2 rounded-lg text-sm font-bold ${x === b ? 'bg-white dark:bg-slate-700 shadow' : 'text-slate-500'}`);
                    if (dir === 'in' && !isEdit && q('#tx-cat').value !== 'Income' && !q('#tx-cat')._touched) q('#tx-cat').value = 'Income';
                });
                q('#tx-cat').onchange = () => { q('#tx-cat')._touched = true; };
                if (!t.cat) q('#tx-cat').value = 'Other';
                q('#tx-payee').oninput = () => { if (!q('#tx-cat')._touched) q('#tx-cat').value = this._guessCat(q('#tx-payee').value, dir === 'in' ? 1 : -1); };
                q('#tx-save').onclick = () => {
                    const amt = Math.abs(parseFloat(q('#tx-amt').value) || 0);
                    if (!amt) return q('#tx-amt').focus();
                    const before = isEdit ? { ...t } : null;
                    const rec = isEdit ? t : { id: uid(), created: Date.now() };
                    rec.amount = round2(dir === 'in' ? amt : -amt);
                    rec.date = q('#tx-date').value || todayStr();
                    rec.payee = q('#tx-payee').value.trim();
                    const newCat = q('#tx-cat').value;
                    if (isEdit && before.cat !== newCat && rec.payee) this._learnRule(rec.payee, newCat);
                    rec.cat = newCat;
                    rec.acct = q('#tx-acct').value;
                    rec.tags = q('#tx-tags').value.split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean);
                    rec.note = q('#tx-note').value.trim();
                    rec.excluded = q('#tx-excl').checked;
                    if (q('#tx-rule').checked && rec.payee) this._learnRule(rec.payee, rec.cat, true);
                    if (before && before.acct) this._adjustAcct(before.acct, -before.amount);
                    if (rec.acct) this._adjustAcct(rec.acct, rec.amount);
                    if (!isEdit) this.money.txns.push(rec);
                    this._saveMoney('txns', 'rules');
                    this.closeLifeModal();
                    this._moneyChanged();
                    this.showToast(isEdit ? 'Transaction updated' : `${dir === 'in' ? 'Income' : 'Spending'} logged: ${$m(amt)}`);
                };
            });
        },
        addTxn(rec, opts = {}) {
            const t = Object.assign({ id: uid(), created: Date.now(), date: todayStr(), tags: [], note: '' }, rec);
            t.amount = round2(t.amount);
            if (!t.cat) t.cat = this._guessCat(t.payee, t.amount);
            this.money.txns.push(t);
            if (t.acct) this._adjustAcct(t.acct, t.amount);
            this._saveMoney('txns');
            if (!opts.quiet) this._moneyChanged();
            return t;
        },
        deleteTxn(id) {
            const i = this.money.txns.findIndex(t => t.id === id);
            if (i < 0) return;
            const [t] = this.money.txns.splice(i, 1);
            if (t.acct) this._adjustAcct(t.acct, -t.amount);
            this._saveMoney('txns');
            this.closeLifeModal();
            this._moneyChanged();
            if (this.offerUndo) this.offerUndo(`Deleted “${t.payee || 'transaction'}”`, () => { this.money.txns.splice(i, 0, t); if (t.acct) this._adjustAcct(t.acct, t.amount); this._saveMoney('txns'); this._moneyChanged(); });
        },
        _adjustAcct(id, delta) {
            const a = this.money.accounts.find(x => x.id === id);
            if (!a) return;
            // Cards and loans hold what you owe as a positive number: spending raises it.
            a.balance = round2(a.balance + (ACCT_TYPES[a.type]?.asset ? delta : -delta));
            this._saveMoney('accounts');
            this._snapNetWorth();
        },
        _learnRule(payee, cat, force) {
            const key = normPayee(payee);
            if (!key) return;
            const r = this.money.rules.find(x => x.match.toLowerCase() === key);
            if (r) r.cat = cat; else this.money.rules.push({ match: key, cat });
            if (!force) {
                // Re-file earlier transactions from the same payee too.
                let n = 0;
                this.money.txns.forEach(t => { if (normPayee(t.payee) === key && t.cat !== cat) { t.cat = cat; n++; } });
                if (n) this.showToast(`Also moved ${n} other “${titleCase(key)}” transaction${n > 1 ? 's' : ''} to ${cat}`);
            }
        },
        openRuleModal() {
            this.lifeModal('Add a rule', `
                ${this._field('When the description contains', `<input id="ru-m" class="${this._inputCls}" placeholder="e.g. starbucks">`)}
                ${this._field('File it under', `<select id="ru-c" class="${this._inputCls}">${CAT_NAMES.map(c => `<option value="${c}">${CATS[c].e} ${c}</option>`).join('')}</select>`)}
                <label class="flex items-center gap-2 mb-2 text-sm"><input id="ru-apply" type="checkbox" checked class="w-4 h-4 accent-indigo-500"> Apply to existing transactions</label>
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="ru-save" class="${this._btnCls}">Save rule</button></div>`, wrap => {
                wrap.querySelector('#ru-save').onclick = () => {
                    const m = wrap.querySelector('#ru-m').value.trim().toLowerCase(), c = wrap.querySelector('#ru-c').value;
                    if (!m) return;
                    this.money.rules.push({ match: m, cat: c });
                    let n = 0;
                    if (wrap.querySelector('#ru-apply').checked) this.money.txns.forEach(t => { if (String(t.payee).toLowerCase().includes(m) && t.cat !== c) { t.cat = c; n++; } });
                    this._saveMoney('rules', 'txns');
                    this.closeLifeModal();
                    this._moneyChanged();
                    this.showToast(`Rule saved${n ? ` · ${n} transaction${n > 1 ? 's' : ''} updated` : ''}`);
                };
            });
        },
        removeRule(i) { this.money.rules.splice(i, 1); this._saveMoney('rules'); this.renderMoneyTab(); },

        // ── CSV import / export ─────────────────────────────────────
        // Splits a bank file into rows. The separator (comma, semicolon or tab)
        // comes from the first line's unquoted characters, so a semicolon file
        // with "Shop, Inc" or 12,50 in it still reads right. Quoted fields can
        // hold separators, quotes ("") and line breaks. A file that ends inside
        // an open quote is marked incomplete rather than read half way.
        _parseCSV(text) {
            text = String(text || '').replace(/^\uFEFF/, '');
            // The separator is the one found on the most of the first 12 lines (then the
            // most often), so a comma line above a semicolon header doesn't decide it.
            const sep = (() => {
                const C = [';', '\t', ','], lines = { ';': 0, '\t': 0, ',': 0 }, total = { ';': 0, '\t': 0, ',': 0 };
                let q = false, seen = 0, cur = { ';': 0, '\t': 0, ',': 0 }, any = false;
                const end = () => { if (any) { seen++; C.forEach(c => { if (cur[c]) { lines[c]++; total[c] += cur[c]; } }); } cur = { ';': 0, '\t': 0, ',': 0 }; any = false; };
                for (let i = 0; i < text.length && seen < 12; i++) {
                    const c = text[i];
                    if (c === '"') { q = !q; any = true; }
                    else if (!q && (c === '\n' || c === '\r')) end();
                    else { if (!q && c in cur) cur[c]++; if (c.trim()) any = true; }
                }
                end();
                return C.reduce((best, c) => (lines[c] > lines[best] || (lines[c] === lines[best] && total[c] > total[best]) ? c : best), ',');
            })();
            const rows = []; let row = [], cell = '', q = false;
            for (let i = 0; i < text.length; i++) {
                const c = text[i];
                if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
                else if (c === '"' && !cell.trim()) { cell = ''; q = true; }
                else if (c === sep) { row.push(cell); cell = ''; }
                else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some(x => x.trim())) rows.push(row); row = []; cell = ''; }
                else cell += c;
            }
            row.push(cell); if (row.some(x => x.trim())) rows.push(row);
            const out = rows.map(r => r.map(x => x.trim()));
            out.sep = sep;
            out.incomplete = q;
            return out;
        },
        // A calendar date from a bank file, or null. Accepts 2027-01-31 (with an
        // optional time), 1/31/2027 or 31/1/2027 and "Jan 31, 2027". order picks
        // month/day ('mdy') or day/month ('dmy') for dates like 03/04/2027; a
        // first number over 12 is always the day. Feb 30, month 13 and Feb 29 in
        // a non-leap year are rejected, as is extra text after the date.
        _parseDate(s, order) {
            s = String(s == null ? '' : s).trim();
            const ok = (y, m, d) => { y = +y; m = +m; d = +d; if (!(y >= 1900 && y <= 2200) || !(m >= 1 && m <= 12) || !(d >= 1)) return null; if (d > new Date(y, m, 0).getDate()) return null; return `${y}-${pad(m)}-${pad(d)}`; };
            const time = '(?:[T ]\\d{1,2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?(?:\\s*[AaPp][Mm])?(?:Z|[+-]\\d{2}:?\\d{2})?)?';
            // A time after the date must be a real one: 99:99:99 makes the whole value unreadable.
            const tm = s.match(/[T ](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(\s*[AaPp][Mm])?(?:Z|([+-])(\d{2}):?(\d{2}))?$/);
            if (tm) {
                const h = +tm[1], mi = +tm[2], se = tm[3] == null ? 0 : +tm[3];
                if ((tm[4] ? h < 1 || h > 12 : h > 23) || mi > 59 || se > 59) return null;
                if (tm[5] && (+tm[6] > 14 || +tm[7] > 59)) return null;
            }
            let m = s.match(new RegExp(`^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})${time}$`));
            if (m) return ok(m[1], m[2], m[3]);
            m = s.match(new RegExp(`^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{2}|\\d{4})${time}$`));
            if (m) {
                const y = m[3].length === 2 ? '20' + m[3] : m[3], a = +m[1], b = +m[2];
                if (a > 12) return ok(y, b, a);
                if (b > 12) return ok(y, a, b);
                return order === 'dmy' ? ok(y, b, a) : ok(y, a, b);
            }
            const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
            m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/);
            if (m) { const mo = MON[m[1].toLowerCase()] || MON[m[1].toLowerCase().slice(0, 3)]; return mo ? ok(m[3], mo, m[2]) : null; }
            m = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s-]+(\d{4})$/);
            if (m) { const mo = MON[m[2].toLowerCase()] || MON[m[2].toLowerCase().slice(0, 3)]; return mo ? ok(m[3], mo, m[1]) : null; }
            return null;
        },
        // A money amount from a bank file, or null when it isn't one. Reads
        // $1,234.56, -12.50, (12.50), 12.50-, 12,50 and 1.234,56; turns away
        // partial or mixed text like 12abc or 1.2.3 instead of guessing.
        _num(s) {
            if (s == null) return null;
            // Spaces and currency marks are allowed only around the number (or as
            // thousands groups like 1 234.56), never inside it: 1$2 and 1 2 are not 12.
            let t = String(s).replace(/[\u00a0\u202f]/g, ' ').trim()
                .replace(/^(USD|EUR|GBP|CAD|MXN)\s*/i, '').replace(/\s*(USD|EUR|GBP|CAD|MXN)$/i, '').trim();
            if (!t) return null;
            let neg = false, signed = false;
            const SYM = /^[$£€¥₹]\s*|\s*[$£€¥₹]$/g;
            for (let pass = 0; pass < 2; pass++) {
                if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1).trim(); }
                if (!signed && /^[-+]/.test(t)) { signed = true; neg = neg || t[0] === '-'; t = t.slice(1).trim(); }
                else if (!signed && /[-+]$/.test(t)) { signed = true; neg = neg || t.endsWith('-'); t = t.slice(0, -1).trim(); }
                t = t.replace(SYM, '');
            }
            if (/^\d{1,3}( \d{3})+(?:[.,]\d+)?$/.test(t)) t = t.replace(/ /g, '');
            if (/[\s$£€¥₹]/.test(t)) return null;
            let v;
            if (/^\d+$/.test(t) || /^\d*\.\d+$/.test(t)) v = t;                        // 12, 12.50, .5
            else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) v = t.replace(/,/g, '');     // 1,234.56
            else if (/^\d+,\d{1,2}$/.test(t)) v = t.replace(',', '.');                   // 12,50
            else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) v = t.replace(/\./g, '').replace(',', '.'); // 1.234,56
            else if (/^\d{1,3}(\.\d{3}){2,}$/.test(t)) v = t.replace(/\./g, '');        // 1.234.567
            else if (/^\d{1,3}('\d{3})+(\.\d+)?$/.test(t)) v = t.replace(/'/g, '');     // 1'234.56
            else return null;
            const n = parseFloat(v);
            return isFinite(n) ? (neg ? -n : n) : null;
        },
        // Which column holds what, from the header names. Names are matched as
        // whole words, so "Running Balance" is never read as a credit column
        // and "Outstanding Balance" never as a debit one.
        _importGuess(header) {
            const norm = h => String(h || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
            const H = header.map(norm);
            const words = h => h.split(' ');
            const notBal = h => !/\b(balance|bal|saldo|solde|total|running|type|tipo|status|reference|ref|id|number|no|code)\b/.test(h);
            const pick = test => H.findIndex(h => h && test(h));
            const DEBIT = new Set(['debit', 'debits', 'withdrawal', 'withdrawals', 'money out', 'out', 'paid out', 'debit amount', 'amount debit', 'debit amt', 'withdrawal amount', 'charges', 'charge']);
            const CREDIT = new Set(['credit', 'credits', 'deposit', 'deposits', 'money in', 'in', 'paid in', 'credit amount', 'amount credit', 'credit amt', 'deposit amount', 'payments', 'payment']);
            const g = {
                date: (() => { const i = pick(h => /\b(transaction|trans|txn)\b/.test(h) && words(h).includes('date')); return i >= 0 ? i : pick(h => /\b(date|posted|fecha|datum|data)\b/.test(h)); })(),
                desc: (() => { for (const w of ['description', 'descripcion', 'concepto', 'omschrijving', 'beschreibung', 'libelle', 'payee', 'merchant', 'narrative', 'particulars', 'details', 'memo', 'name']) { const i = pick(h => new RegExp(`\\b${w}\\b`).test(h)); if (i >= 0) return i; } return -1; })(),
                amount: pick(h => notBal(h) && (h === 'value' || /\b(amount|importe|monto|bedrag|betrag|montant|valor)\b/.test(h)) && !/\b(debit|credit|withdrawal|deposit|in|out)\b/.test(h)),
                debit: pick(h => DEBIT.has(h)),
                credit: pick(h => CREDIT.has(h)),
                cat: pick(h => /\bcategory\b/.test(h))
            };
            if (g.amount >= 0) { g.debit = -1; g.credit = -1; }
            return g;
        },
        // Which row holds the column names: among the top rows, the first with
        // two or more cells where every cell is text (no amounts or dates),
        // preferring one that has a date column. Bank files often start with a
        // line or two about the account, and a data row can say "date" in its
        // description, so neither is taken for the header.
        _importHeaderRow(rows) {
            const isText = c => c && this._num(c) == null && !this._parseDate(c) && !/^\d+([\/.-]\d+)+$/.test(c.trim());
            const top = rows.slice(0, 20);
            const allText = r => { const cells = r.filter(c => String(c || '').trim()); return cells.length >= 2 && cells.every(isText); };
            const g = r => this._importGuess(r);
            let hi = top.findIndex(r => allText(r) && g(r).date >= 0);
            if (hi < 0) hi = top.findIndex(allText);
            if (hi < 0) hi = rows.findIndex(r => r.filter(isText).length >= 2);
            return hi < 0 ? 0 : hi;
        },
        // Guesses month/day or day/month from the whole file: any first number
        // over 12 means day/month, any second number over 12 means month/day.
        _importDateOrder(vals) {
            let dmy = 0, mdy = 0;
            vals.forEach(v => { const m = String(v || '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/); if (m) { if (+m[1] > 12) dmy++; if (+m[2] > 12) mdy++; } });
            return dmy > mdy ? 'dmy' : 'mdy';
        },
        // Turns the data rows into planned transactions with the chosen columns.
        // Each row either comes back ready to import or skipped with a reason,
        // and rows that match transactions already in Money (same account, date,
        // amount and full description) are counted once each.
        _importPlan(data, o) {
            const plan = { ready: [], skipped: { date: 0, amount: 0, both: 0, zero: 0 }, dupes: 0, examples: [] };
            const skip = (why, r) => { plan.skipped[why]++; if (plan.examples.length < 3) plan.examples.push({ why, row: r }); };
            const fullDesc = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
            const key = (acct, date, amount, payee) => `${acct || ''}|${date}|${round2(amount).toFixed(2)}|${fullDesc(payee)}`;
            const have = new Map();
            if (o.dedupe) (this.money.txns || []).forEach(t => { const k = key(t.acct, t.date, t.amount, t.payee); have.set(k, (have.get(k) || 0) + 1); });
            const blank = v => v == null || String(v).trim() === '';
            data.forEach(r => {
                const date = this._parseDate(r[o.date], o.order);
                if (!date) return skip('date', r);
                let amt;
                if (o.amount >= 0) {
                    amt = this._num(r[o.amount]);
                    if (amt == null) return skip('amount', r);
                    if (o.flip) amt = -amt;
                } else {
                    const dv = o.debit >= 0 ? r[o.debit] : '', cv = o.credit >= 0 ? r[o.credit] : '';
                    const dn = blank(dv) ? 0 : this._num(dv), cn = blank(cv) ? 0 : this._num(cv);
                    if (dn == null || cn == null || (blank(dv) && blank(cv))) return skip('amount', r);
                    if (dn && cn) return skip('both', r);
                    amt = cn ? Math.abs(cn) : -Math.abs(dn);
                }
                if (!amt) return skip('zero', r);
                const payee = String(r[o.desc] || '').replace(/\s+/g, ' ').trim();
                const k = key(o.acct, date, amt, payee);
                if (have.get(k) > 0) { have.set(k, have.get(k) - 1); plan.dupes++; return; }
                const bankCat = o.cat >= 0 ? (r[o.cat] || '') : '';
                const mapped = CAT_NAMES.find(c => bankCat && c.toLowerCase().split(/[ &]+/)[0] === bankCat.toLowerCase().split(/[ &/]+/)[0]);
                plan.ready.push({ date, amount: round2(amt), payee, cat: mapped || this._guessCat(payee + ' ' + bankCat, amt) });
            });
            return plan;
        },
        openImportCSV() {
            this.lifeModal('📥 Import transactions', `
                <p class="text-sm text-slate-500 mb-3">In your bank or card's website, look for <b>Download</b> or <b>Export</b> on the transactions page and pick <b>CSV</b>. The file is read here and never uploaded.</p>
                <label class="block border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-2xl p-6 text-center cursor-pointer hover:border-indigo-400 mb-3"><input id="im-file" type="file" accept=".csv,text/csv" class="hidden"><div class="text-3xl mb-1">📄</div><div class="font-bold">Choose a CSV file</div><div class="text-xs text-slate-400">or drop it here</div></label>
                <div id="im-map"></div>`, wrap => {
                const input = wrap.querySelector('#im-file');
                const lab = input.closest('label');
                const go = file => file && file.text().then(txt => this._importMapUI(wrap.querySelector('#im-map'), this._parseCSV(txt), file.name));
                input.onchange = () => go(input.files[0]);
                lab.ondragover = e => { e.preventDefault(); lab.classList.add('border-indigo-400'); };
                lab.ondrop = e => { e.preventDefault(); go(e.dataTransfer.files[0]); };
            });
        },
        _importMapUI(el, rows, fname) {
            if (rows.incomplete) { el.innerHTML = '<p class="text-rose-500 text-sm">That file ends in the middle of a quoted field, so it may be cut off. Download it again from your bank and try once more. Nothing was imported.</p>'; return; }
            if (rows.length < 2) { el.innerHTML = '<p class="text-rose-500 text-sm">That file looks empty.</p>'; return; }
            const hi = this._importHeaderRow(rows);
            const data = rows.slice(hi + 1).filter(r => r.length >= 2);
            const guess = this._importGuess(rows[hi]);
            const order = this._importDateOrder(data.map(r => r[guess.date]));
            const opt = (sel, allowNone) => (allowNone ? '<option value="-1">—</option>' : '') + rows[hi].map((h, i) => `<option value="${i}" ${sel === i ? 'selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`).join('');
            const s = this._inputCls;
            el.innerHTML = `
                <div class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">${esc(fname)} · ${data.length} rows — match the columns</div>
                <div class="grid grid-cols-2 gap-2">
                    ${this._field('Date', `<select id="im-date" class="${s}">${opt(guess.date)}</select>`)}
                    ${this._field('Description', `<select id="im-desc" class="${s}">${opt(guess.desc)}</select>`)}
                    ${this._field('Amount (one column)', `<select id="im-amt" class="${s}">${opt(guess.amount, true)}</select>`)}
                    ${this._field('…or Debit / Credit', `<div class="flex gap-1"><select id="im-deb" class="${s}" aria-label="Debit column">${opt(guess.debit, true)}</select><select id="im-cred" class="${s}" aria-label="Credit column">${opt(guess.credit, true)}</select></div>`)}
                    ${this._field('Account', `<select id="im-acct" class="${s}"><option value="">—</option>${this.money.accounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select>`)}
                    ${this._field('Spending shows as', `<select id="im-sign" class="${s}"><option value="neg">Negative numbers</option><option value="pos">Positive numbers</option></select>`)}
                    ${this._field('Dates like 03/04', `<select id="im-order" class="${s}"><option value="mdy" ${order === 'mdy' ? 'selected' : ''}>Month / day (Mar 4)</option><option value="dmy" ${order === 'dmy' ? 'selected' : ''}>Day / month (3 Apr)</option></select>`)}
                </div>
                <label class="flex items-center gap-2 mb-2 text-sm"><input id="im-dedupe" type="checkbox" checked class="w-4 h-4 accent-indigo-500"> Skip transactions I already have (same account, date, amount and description)</label>
                <div id="im-sum" class="text-sm mb-2" role="status" aria-live="polite"></div>
                <div id="im-prev" class="text-xs bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 mb-3 max-h-40 overflow-y-auto"></div>
                <div class="flex justify-end gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="im-go" class="${this._btnCls}">Import</button></div>`;
            const q = x => el.querySelector(x);
            // Guess the sign convention: card exports often list purchases as positive.
            const sample = data.slice(0, 30).map(r => this._num(r[guess.amount])).filter(n => n != null);
            if (guess.amount >= 0 && sample.length && sample.filter(n => n > 0).length > sample.length * 0.8 && /card|credit|amex|visa/i.test(fname)) q('#im-sign').value = 'pos';
            let plan = null;
            const opts = () => ({ date: +q('#im-date').value, desc: +q('#im-desc').value, amount: +q('#im-amt').value, debit: +q('#im-deb').value, credit: +q('#im-cred').value, cat: guess.cat, flip: q('#im-sign').value === 'pos', order: q('#im-order').value, acct: q('#im-acct').value, dedupe: q('#im-dedupe').checked });
            const prev = () => {
                const o = opts();
                if (o.amount < 0 && o.debit >= 0 && o.debit === o.credit) { plan = null; q('#im-sum').innerHTML = '<span class="text-rose-500">Debit and Credit can\'t be the same column.</span>'; q('#im-prev').innerHTML = ''; q('#im-go').disabled = true; q('#im-go').textContent = 'Import'; return; }
                if (o.amount < 0 && o.debit < 0 && o.credit < 0) { plan = null; q('#im-sum').innerHTML = '<span class="text-rose-500">Pick an Amount column, or Debit and Credit columns.</span>'; q('#im-prev').innerHTML = ''; q('#im-go').disabled = true; q('#im-go').textContent = 'Import'; return; }
                plan = this._importPlan(data, o);
                const b = plan.ready, sk = plan.skipped, nSk = sk.date + sk.amount + sk.both + sk.zero;
                const why = [sk.date && `${sk.date} with a date that can't be read`, sk.amount && `${sk.amount} with an amount that can't be read`, sk.both && `${sk.both} with both a debit and a credit`, sk.zero && `${sk.zero} with a zero amount`].filter(Boolean).join(', ');
                q('#im-sum').innerHTML = `<b>${b.length}</b> ready to import` + (plan.dupes ? ` · ${plan.dupes} already in Money` : '') + (nSk ? ` · <span class="text-amber-600 dark:text-amber-400">${nSk} skipped (${why})</span>` : '') + (o.dedupe && !o.acct ? '<div class="text-xs text-slate-400">No account picked, so only transactions with no account count as already in Money.</div>' : '');
                q('#im-prev').innerHTML = b.slice(0, 8).map(t => `<div class="flex gap-2 py-0.5"><span class="w-20 shrink-0">${t.date}</span><span class="flex-1 truncate">${esc(t.payee)}</span><span class="text-slate-400">${CATS[t.cat]?.e} ${t.cat}</span><b class="${t.amount > 0 ? 'text-emerald-600' : ''}">${$m(t.amount)}</b></div>`).join('') + (b.length > 8 ? `<div class="text-slate-400 pt-1">…and ${b.length - 8} more</div>` : '') || '<span class="text-rose-500">No rows could be read with these columns.</span>';
                q('#im-go').disabled = !b.length;
                q('#im-go').textContent = b.length ? `Import ${b.length}` : 'Import';
            };
            el.querySelectorAll('select').forEach(x => x.onchange = prev);
            q('#im-dedupe').onchange = prev;
            prev();
            q('#im-go').onclick = () => {
                if (!plan || !plan.ready.length) return;
                const acct = q('#im-acct').value;
                // Import exactly the rows the preview showed.
                plan.ready.forEach(t => this.money.txns.push(Object.assign({}, t, { id: uid(), created: Date.now(), acct, tags: [], note: '', imported: true })));
                const n = plan.ready.length, d = plan.dupes, sk = plan.skipped.date + plan.skipped.amount + plan.skipped.both + plan.skipped.zero;
                this._saveMoney('txns');
                this.closeLifeModal();
                this._moneyChanged();
                this.showToast(`Imported ${n} transaction${n === 1 ? '' : 's'}${d ? ` · skipped ${d} already in Money` : ''}${sk ? ` · ${sk} row${sk > 1 ? 's' : ''} couldn't be read` : ''}`);
                const rec = this._detectRecurring().length;
                if (rec) setTimeout(() => this.showToast(`🔍 Spotted ${rec} repeating charge${rec > 1 ? 's' : ''} — see Recurring`), 2200);
            };
        },
        exportTxnsCSV() {
            const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
            const rows = [['Date', 'Description', 'Amount', 'Category', 'Account', 'Tags', 'Note', 'Excluded']].concat(
                [...this.money.txns].sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, t.payee, t.amount.toFixed(2), t.cat, this.money.accounts.find(a => a.id === t.acct)?.name || '', (t.tags || []).join(' '), t.note, t.excluded ? 'yes' : '']));
            const blob = new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `webdesks-transactions-${todayStr()}.csv`; a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            this.showToast('Transactions exported');
        },

        // ── Budgets ─────────────────────────────────────────────────
        _mv_budgets() {
            const month = this._budgetMonth || ym(todayStr());
            const cats = SPEND_CATS;
            const budgeted = cats.filter(c => this._budgetFor(c, month));
            const total = sum(budgeted, c => this._budgetFor(c, month)), spent = sum(budgeted, c => this._spentIn(month, c));
            const unbudgeted = cats.filter(c => !this._budgetFor(c, month) && this._spentIn(month, c) > 0);
            const avg3 = c => sum([1, 2, 3], k => this._spentIn(addMonths(month, -k), c)) / 3;
            const labels = Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5));
            return `
            <div class="flex flex-wrap items-center gap-3 mb-4">
                <button onclick="app._budgetMonth='${addMonths(month, -1)}';app.renderMoneyTab()" class="${this._ghostBtnCls} !px-3" aria-label="Previous month"><i data-lucide="chevron-left" class="w-4 h-4"></i></button>
                <div class="font-black text-lg">${monthName(month, true)}</div>
                <button onclick="app._budgetMonth='${addMonths(month, 1)}';app.renderMoneyTab()" class="${this._ghostBtnCls} !px-3" aria-label="Next month"><i data-lucide="chevron-right" class="w-4 h-4"></i></button>
                <div class="flex-1"></div>
                <label class="flex items-center gap-2 text-sm"><input type="checkbox" ${this.money.prefs.rollover ? 'checked' : ''} onchange="app.money.prefs.rollover=this.checked;app._saveMoney('prefs');app.renderMoneyTab()" class="w-4 h-4 accent-indigo-500"> Roll leftovers into next month</label>
                <button onclick="app.autoBudgets()" class="${this._ghostBtnCls} text-sm">✨ Suggest from my spending</button>
            </div>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 glass p-5 rounded-2xl">
                    <div class="flex items-center gap-5 mb-5">
                        ${V().ring(total ? spent / total : 0, { size: 96, label: 'Budget used', sub: 'used' })}
                        <div><div class="text-2xl font-black tabular-nums">${M0(spent)} <span class="text-base text-slate-400 font-bold">of ${M0(total)}</span></div><div class="text-sm text-slate-500">${total - spent >= 0 ? `${M0(total - spent)} left to spend` : `<span class="text-rose-500 font-bold">${M0(spent - total)} over</span>`} · the tick on each bar shows an even pace</div></div>
                    </div>
                    ${cats.filter(c => this._budgetFor(c, month)).map(c => `<div class="group relative">${this._budgetBar(c, this._spentIn(month, c), this._budgetFor(c, month), month)}<button onclick="app.editBudget('${c}')" class="absolute right-0 -top-0.5 opacity-0 group-hover:opacity-100 focus:opacity-100 text-[11px] font-bold text-indigo-500 bg-white/80 dark:bg-slate-900/80 px-2 rounded">Edit</button></div>`).join('') || '<p class="text-sm text-slate-400">No budgets yet — add one below or let us suggest some.</p>'}
                    ${unbudgeted.length ? `<div class="mt-4 pt-4 border-t border-slate-200/60 dark:border-slate-700/60"><div class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">Spending without a budget</div>${unbudgeted.map(c => `<div class="flex items-center gap-2 py-1 text-sm"><span class="flex-1">${CATS[c].e} ${c}</span><span class="tabular-nums">${M(this._spentIn(month, c))}</span><button onclick="app.editBudget('${c}')" class="text-xs font-bold text-indigo-500">Set budget</button></div>`).join('')}</div>` : ''}
                </div>
                <div class="space-y-6">
                    ${this._card('Set a budget', `<div class="grid gap-1 max-h-[420px] overflow-y-auto pr-1">${cats.map(c => `<label class="flex items-center gap-2 text-sm py-0.5"><span class="flex-1 truncate">${CATS[c].e} ${c}</span><span class="text-[10px] text-slate-400" title="3-month average">avg ${M0(avg3(c))}</span><input type="number" min="0" step="10" value="${this.money.budgets[c] || ''}" placeholder="—" onchange="app.setBudget('${c}', this.value)" class="w-20 bg-white/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-right"></label>`).join('')}</div>`)}
                    ${this._card('Budget vs actual · 6 months', V().bars(labels.map(m => monthName(m)), [{ name: 'Spent in budgeted categories', values: labels.map(m => round2(sum(budgeted, c => this._spentIn(m, c)))) }], { target: total, targetLabel: 'Budget', title: 'Budgeted spending by month vs budget' }))}
                </div>
            </div>`;
        },
        setBudget(cat, v) { const n = Math.max(0, parseFloat(v) || 0); if (n) this.money.budgets[cat] = n; else delete this.money.budgets[cat]; this._saveMoney('budgets'); this.renderMoneyTab(); },
        editBudget(cat) {
            this.lifeModal(`${CATS[cat]?.e || ''} ${cat} budget`, `${this._field('Monthly limit', `<input id="bd-v" type="number" min="0" step="10" class="${this._inputCls}" value="${this.money.budgets[cat] || ''}">`)}
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="bd-s" class="${this._btnCls}">Save</button></div>`, w => {
                w.querySelector('#bd-s').onclick = () => { this.closeLifeModal(); this.setBudget(cat, w.querySelector('#bd-v').value); };
            });
        },
        autoBudgets() {
            const month = ym(todayStr());
            let n = 0;
            SPEND_CATS.forEach(c => {
                const months = [1, 2, 3].map(k => this._spentIn(addMonths(month, -k), c)).filter(v => v > 0);
                const avg = months.length ? sum(months) / months.length : this._spentIn(month, c);
                if (avg > 5 && !this.money.budgets[c]) { this.money.budgets[c] = Math.ceil(avg * 1.05 / 10) * 10; n++; }
            });
            this._saveMoney('budgets');
            this.renderMoneyTab();
            this.showToast(n ? `Suggested ${n} budget${n > 1 ? 's' : ''} from your last 3 months — tweak any of them` : 'Log a few weeks of spending first, then try again');
        },

        // ── Recurring: subscriptions & bills ─────────────────────────
        _mv_recurring() {
            const today = todayStr(), month = ym(today);
            const mr = this._monthlyRecurring();
            const subs = [...this.money.subs].sort((a, b) => (a.status === 'cancelled') - (b.status === 'cancelled') || (a.next || '').localeCompare(b.next || ''));
            const rec = this._detectRecurring();
            const saved = this.money.prefs.saved || 0;
            const monthItems = this._recurringBetween(`${month}-01`, `${month}-${pad(daysIn(month))}`);
            const dayMap = {};
            monthItems.forEach(r => { (dayMap[r.date] = dayMap[r.date] || []).push(r); });
            const first = parse(`${month}-01`).getDay();
            const cal = Array.from({ length: first }, () => '<div></div>').concat(Array.from({ length: daysIn(month) }, (_, i) => {
                const d = `${month}-${pad(i + 1)}`, items = dayMap[d] || [];
                const tot = sum(items, r => r.amount);
                return `<div class="aspect-square rounded-lg p-1 text-[10px] ${d === today ? 'ring-2 ring-indigo-500' : ''} ${items.length ? 'bg-indigo-50 dark:bg-indigo-900/30' : 'bg-slate-100/60 dark:bg-slate-800/40'}" ${items.length ? `data-vz-tip data-tip="${esc(fmtDay(d) + '\n' + items.map(r => `${r.name}: ${$m(r.amount)}`).join('\n'))}" tabindex="0"` : ''}><div class="font-bold text-slate-400">${i + 1}</div>${items.length ? `<div class="font-black text-[10px] text-indigo-600 dark:text-indigo-300 truncate wd-amt">${$0(tot)}</div>` : ''}</div>`;
            })).join('');
            const subRow = s => {
                const m = s.amount * (FREQ[s.freq]?.[2] ?? 1);
                const h = s.priceHistory || [];
                const hike = h.length > 1 && h[h.length - 1].a > h[h.length - 2].a ? h[h.length - 1].a - h[h.length - 2].a : 0;
                const days = s.next ? diffDays(today, s.next) : null;
                return `<div class="flex items-center gap-3 py-2.5 ${s.status === 'cancelled' ? 'opacity-50' : ''}">
                    <span class="w-10 h-10 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg font-black">${esc((s.emoji || s.name[0] || '?'))}</span>
                    <button onclick="app.openSubModal('${s.id}')" class="flex-1 min-w-0 text-left">
                        <span class="block font-bold truncate">${esc(s.name)} ${s.status === 'cancel' ? '<span class="text-[10px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-900/30 px-1.5 py-0.5 rounded">TO CANCEL</span>' : ''}${s.status === 'cancelled' ? '<span class="text-[10px] font-bold text-emerald-600">CANCELLED</span>' : ''}${hike ? ` <span class="text-[10px] font-bold text-rose-500" title="Price went up">▲ ${M(hike)}</span>` : ''}${s.trial ? ' <span class="text-[10px] font-bold text-sky-600 bg-sky-50 dark:bg-sky-900/30 px-1.5 py-0.5 rounded">TRIAL</span>' : ''}</span>
                        <span class="block text-[11px] text-slate-400">${FREQ[s.freq]?.[0] || ''} · ${s.status === 'cancelled' ? `saving ${M0(m * 12)}/yr` : days != null ? (days < 0 ? 'renewal date passed — update it' : days === 0 ? 'renews today' : `renews in ${days}d · ${fmtDay(s.next)}`) : ''}${s.lastUsed ? ` · used ${diffDays(s.lastUsed, today)}d ago` : ''}</span>
                    </button>
                    <span class="text-right"><b class="tabular-nums block">${M(s.amount)}</b><span class="text-[10px] text-slate-400 tabular-nums wd-amt">${$m(m * 12)}/yr</span></span>
                    ${s.status !== 'cancelled' ? `<button onclick="app.openCancelHelper('${s.id}')" class="text-xs font-bold text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 px-2 py-1 rounded-lg">Cancel…</button>` : ''}
                </div>`;
            };
            const bySubCat = {};
            this.money.subs.filter(s => s.status !== 'cancelled').forEach(s => { const c = s.cat || 'Subscriptions'; bySubCat[c] = (bySubCat[c] || 0) + s.amount * (FREQ[s.freq]?.[2] ?? 1); });
            return `
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                ${this._stat('Subscriptions', `${M0(mr.subs)}<span class="text-sm text-slate-400">/mo</span>`, `${M0(mr.subs * 12)} a year · ${this.money.subs.filter(s => s.status !== 'cancelled').length} active`)}
                ${this._stat('Bills', `${M0(mr.bills)}<span class="text-sm text-slate-400">/mo</span>`, `${(this.bills || []).length} bill${(this.bills || []).length === 1 ? '' : 's'} tracked`)}
                ${this._stat('Still due this month', M0(sum(monthItems.filter(r => r.date >= today && !r.paid), r => r.amount)), `${monthItems.filter(r => r.date >= today && !r.paid).length} charge(s)`)}
                ${this._stat('You\'ve saved', `<span class="text-emerald-600">${M0(saved)}</span>`, 'cancelled + negotiated, per year', `<span class="text-2xl">🏆</span>`)}
            </div>
            ${rec.length ? `<div class="glass p-5 rounded-2xl mb-6 ring-2 ring-indigo-400/50"><div class="text-xs font-bold uppercase tracking-widest text-indigo-500 mb-2">🔍 Found in your transactions</div>${rec.slice(0, 8).map(r => `<div class="flex flex-wrap items-center gap-2 py-1.5 text-sm"><span class="flex-1 min-w-[140px] font-bold">${esc(r.name)}</span><span class="text-xs text-slate-400">${FREQ[r.freq][0]} · ${r.count} charges · last ${fmtDay(r.last)}${r.hike ? ` · <span class="text-rose-500 font-bold">▲ ${M(r.hike)}</span>` : ''}</span><b class="tabular-nums">${M(r.amount)}</b><button onclick="app.trackDetected('${esc(r.key)}')" class="text-xs font-bold bg-indigo-600 text-white px-2.5 py-1 rounded-lg">Track</button><button onclick="app.dismissDetected('${esc(r.key)}')" class="text-xs font-bold text-slate-400 px-2">Not recurring</button></div>`).join('')}</div>` : ''}
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 space-y-6">
                    ${this._card('Subscriptions', (subs.length ? `<div class="divide-y divide-slate-200/60 dark:divide-slate-700/60">${subs.map(subRow).join('')}</div>` : '<p class="text-sm text-slate-400 mb-2">Add streaming, apps, memberships, boxes — anything that renews.</p>') + `<div class="flex flex-wrap gap-2 mt-3"><button onclick="app.openSubModal()" class="${this._btnCls} text-sm">+ Add subscription</button><button onclick="app.openSubPicker()" class="${this._ghostBtnCls} text-sm">Pick from popular</button></div>`)}
                    ${this._card('Bills', ((this.bills || []).length ? (this.bills || []).map(b => `<div class="flex items-center gap-3 py-2 text-sm"><span class="flex-1 truncate font-medium">${esc(b.name)}</span><span class="text-xs text-slate-400">${esc(b.cat || '')}</span><b class="tabular-nums">${M(b.amount)}</b>${/Phone|Utilities|Insurance|internet/i.test(b.cat || '') ? `<button onclick="app.openNegotiate('bill','${b.id}')" class="text-xs font-bold text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 px-2 py-1 rounded-lg">Lower it…</button>` : ''}</div>`).join('') : '<p class="text-sm text-slate-400">No bills yet.</p>'), `<button onclick="app.setMoneyView('bills')" class="text-[11px] font-bold text-indigo-500 hover:underline">All bills →</button>`)}
                </div>
                <div class="space-y-6">
                    ${this._card(`${monthName(month, true)} calendar`, `<div class="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 mb-1">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<div>${d}</div>`).join('')}</div><div class="grid grid-cols-7 gap-1">${cal}</div>`)}
                    ${this._card('Subscriptions by type', V().donut(Object.entries(bySubCat).map(([c, v]) => ({ label: c, value: round2(v) })), { sub: 'per month', title: 'Subscriptions by type', empty: 'No active subscriptions' }))}
                    ${this._card('Savings log', (this.money.prefs.savedLog || []).length ? (this.money.prefs.savedLog || []).slice(-8).reverse().map(x => `<div class="flex justify-between text-sm py-1"><span class="truncate">${esc(x.what)}</span><b class="text-emerald-600 tabular-nums">${M0(x.year)}/yr</b></div>`).join('') : '<p class="text-sm text-slate-400">Cancel something or negotiate a bill and your savings add up here.</p>')}
                </div>
            </div>`;
        },
        openSubPicker() {
            const POP = [['Netflix', 15.49], ['Spotify', 11.99], ['Hulu', 9.99], ['Disney+', 13.99], ['Max', 16.99], ['YouTube Premium', 13.99], ['Apple One', 19.95], ['iCloud+', 2.99], ['Google One', 2.99], ['Amazon Prime', 14.99], ['Paramount+', 7.99], ['Peacock', 7.99], ['Xbox Game Pass', 16.99], ['PlayStation Plus', 9.99], ['Adobe Creative Cloud', 59.99], ['Microsoft 365', 9.99], ['ChatGPT Plus', 20], ['Claude Pro', 20], ['Dropbox', 11.99], ['Audible', 14.95], ['Kindle Unlimited', 11.99], ['Duolingo', 6.99], ['Headspace', 12.99], ['Gym membership', 30], ['Meal kit', 60], ['DoorDash DashPass', 9.99], ['Uber One', 9.99], ['Patreon', 5], ['Newspaper', 4], ['Cloud storage', 9.99]];
            this.lifeModal('Popular subscriptions', `<p class="text-sm text-slate-500 mb-3">Tap the ones you pay for. Typical prices are filled in — edit them after.</p><div class="grid grid-cols-2 gap-2 max-h-[55vh] overflow-y-auto">${POP.map(([n, a], i) => `<label class="flex items-center gap-2 glass p-2.5 rounded-xl text-sm cursor-pointer"><input type="checkbox" data-i="${i}" class="w-4 h-4 accent-indigo-500"><span class="flex-1 truncate">${esc(n)}</span><span class="text-xs text-slate-400">${$m(a)}</span></label>`).join('')}</div>
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="sp-add" class="${this._btnCls}">Add selected</button></div>`, w => {
                w.querySelector('#sp-add').onclick = () => {
                    const picks = [...w.querySelectorAll('input:checked')].map(x => POP[+x.dataset.i]);
                    picks.forEach(([name, amount]) => this.money.subs.push({ id: uid(), name, amount, freq: 'monthly', next: addDays(todayStr(), 14), cat: /gym|headspace/i.test(name) ? 'Health & wellness' : /meal|dash|uber/i.test(name) ? 'Dining & drinks' : 'Subscriptions', status: 'active', priceHistory: [{ d: todayStr(), a: amount }] }));
                    this._saveMoney('subs'); this.closeLifeModal(); this._moneyChanged();
                    this.showToast(`Added ${picks.length} — set each renewal date so reminders line up`);
                };
            });
        },
        openSubModal(id, prefill = {}) {
            const s = this.money.subs.find(x => x.id === id) || Object.assign({ name: '', amount: '', freq: 'monthly', next: addDays(todayStr(), 30), cat: 'Subscriptions', status: 'active', url: '', notes: '', trial: false, lastUsed: '' }, prefill);
            const isEdit = !!s.id;
            this.lifeModal(isEdit ? 'Edit subscription' : 'Add a subscription', `
                ${this._field('Name', `<input id="sb-name" class="${this._inputCls}" value="${esc(s.name)}" placeholder="Netflix, gym, cloud storage…">`)}
                <div class="grid grid-cols-2 gap-3">
                    ${this._field('Price', `<input id="sb-amt" type="number" step="0.01" min="0" class="${this._inputCls}" value="${esc(s.amount)}">`)}
                    ${this._field('Billed', `<select id="sb-freq" class="${this._inputCls}">${Object.entries(FREQ).map(([k, v]) => `<option value="${k}" ${s.freq === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>`)}
                    ${this._field('Next renewal', `<input id="sb-next" type="date" class="${this._inputCls}" value="${esc(s.next)}">`)}
                    ${this._field('Category', `<select id="sb-cat" class="${this._inputCls}">${SPEND_CATS.map(c => `<option ${s.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`)}
                    ${this._field('Last time I used it', `<input id="sb-used" type="date" class="${this._inputCls}" value="${esc(s.lastUsed || '')}">`)}
                    ${this._field('Status', `<select id="sb-status" class="${this._inputCls}"><option value="active" ${s.status === 'active' ? 'selected' : ''}>Active</option><option value="cancel" ${s.status === 'cancel' ? 'selected' : ''}>Want to cancel</option><option value="cancelled" ${s.status === 'cancelled' ? 'selected' : ''}>Cancelled</option></select>`)}
                </div>
                <label class="flex items-center gap-2 mb-3 text-sm"><input id="sb-trial" type="checkbox" ${s.trial ? 'checked' : ''} class="w-4 h-4 accent-indigo-500"> It's a free trial (remind me before the first charge)</label>
                ${this._field('Manage / cancel link', `<input id="sb-url" type="url" class="${this._inputCls}" value="${esc(s.url || '')}" placeholder="https://…/account">`)}
                ${this._field('Notes', `<input id="sb-notes" class="${this._inputCls}" value="${esc(s.notes || '')}" placeholder="Shared with…, login email…">`)}
                ${s.priceHistory?.length > 1 ? `<div class="text-xs text-slate-500 mb-2">Price history: ${s.priceHistory.map(p => `${$m(p.a)} (${parse(p.d).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })})`).join(' → ')}</div>` : ''}
                <div class="flex justify-between gap-2 mt-4">
                    ${isEdit ? `<button onclick="app.deleteSub('${s.id}')" class="text-red-500 font-bold text-sm px-3">Delete</button>` : '<span></span>'}
                    <div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="sb-save" class="${this._btnCls}">Save</button></div>
                </div>`, w => {
                const q = x => w.querySelector(x);
                q('#sb-save').onclick = () => {
                    const name = q('#sb-name').value.trim();
                    if (!name) return q('#sb-name').focus();
                    const rec = isEdit ? s : { id: uid(), priceHistory: [] };
                    const amt = round2(parseFloat(q('#sb-amt').value) || 0);
                    if (!rec.priceHistory.length || rec.priceHistory[rec.priceHistory.length - 1].a !== amt) rec.priceHistory.push({ d: todayStr(), a: amt });
                    const wasCancelled = rec.status === 'cancelled';
                    Object.assign(rec, { name, amount: amt, freq: q('#sb-freq').value, next: q('#sb-next').value, cat: q('#sb-cat').value, status: q('#sb-status').value, trial: q('#sb-trial').checked, url: q('#sb-url').value.trim(), notes: q('#sb-notes').value.trim(), lastUsed: q('#sb-used').value });
                    if (rec.status === 'cancelled' && !wasCancelled) this._logSaving(`Cancelled ${name}`, amt * (FREQ[rec.freq]?.[2] ?? 1) * 12);
                    if (!isEdit) this.money.subs.push(rec);
                    this._saveMoney('subs');
                    this.closeLifeModal();
                    this._moneyChanged();
                };
            });
        },
        deleteSub(id) { this.money.subs = this.money.subs.filter(s => s.id !== id); this._saveMoney('subs'); this.closeLifeModal(); this._moneyChanged(); },
        trackDetected(key) {
            const r = this._detectRecurring().find(x => x.key === key);
            if (!r) return;
            this.openSubModal(null, { name: r.name, amount: r.amount, freq: r.freq, next: nextOn(r.last, r.freq), cat: r.cat && !CATS[r.cat]?.kind ? r.cat : 'Subscriptions' });
        },
        dismissDetected(key) { const p = this.money.prefs; p.dismissedRec = [...new Set([...(p.dismissedRec || []), key])]; this._saveMoney('prefs'); this.renderMoneyTab(); },
        _logSaving(what, year) {
            const p = this.money.prefs;
            p.saved = round2((p.saved || 0) + year);
            p.savedLog = [...(p.savedLog || []), { d: todayStr(), what, year: round2(year) }].slice(-50);
            this._saveMoney('prefs');
            this._celebrate?.(`🏆 That's ${$m(year)} a year back in your pocket`);
        },
        openCancelHelper(id) {
            const s = this.money.subs.find(x => x.id === id);
            if (!s) return;
            const yearly = s.amount * (FREQ[s.freq]?.[2] ?? 1) * 12;
            const letter = `Subject: Please cancel my ${s.name} subscription\n\nHello,\n\nPlease cancel my ${s.name} subscription, effective immediately, and stop all future charges. Please do not renew it.\n\nAccount email: [your email]\nName on the account: [your name]\n\nPlease reply to confirm the cancellation and the date of the final charge.\n\nThank you.`;
            this.lifeModal(`Cancel ${esc(s.name)}`, `
                <div class="glass p-4 rounded-2xl mb-4 text-center"><div class="text-xs font-bold uppercase tracking-widest text-slate-400">Cancelling saves</div><div class="text-3xl font-black text-emerald-600 tabular-nums">${M0(yearly)}<span class="text-base">/yr</span></div>${s.next ? `<div class="text-xs text-slate-500">Do it before ${fmtDay(s.next)} to skip the next charge.</div>` : ''}</div>
                <ol class="space-y-2 text-sm mb-4 list-decimal pl-5">
                    <li>${s.url ? `Open <a href="${esc(s.url)}" target="_blank" rel="noopener" class="text-indigo-500 font-bold underline">your account page</a>` : 'Sign in on their website or app'} → look for <b>Account</b>, <b>Membership</b>, <b>Billing</b> or <b>Subscriptions</b>.</li>
                    <li>Bought through your phone? Cancel in <b>iPhone Settings → your name → Subscriptions</b> or <b>Google Play → Payments & subscriptions</b>.</li>
                    <li>Watch for “pause” or a discount offer — take it only if you'd really keep using it.</li>
                    <li>Screenshot the confirmation (or save the email).</li>
                    <li>Can't find it? Send the email below, or check your card's app — many can block a merchant.</li>
                </ol>
                <details class="mb-4"><summary class="text-sm font-bold cursor-pointer">✉️ Cancellation email (copy & fill in)</summary><textarea id="cx-letter" rows="9" class="${this._inputCls} text-xs mt-2 font-mono">${esc(letter)}</textarea><button onclick="navigator.clipboard.writeText(document.getElementById('cx-letter').value).then(()=>app.showToast('Copied'))" class="mt-2 text-xs font-bold text-indigo-500">Copy</button></details>
                <div class="flex flex-wrap justify-end gap-2">
                    <button id="cx-later" class="${this._ghostBtnCls} text-sm">Remind me — mark “to cancel”</button>
                    <button id="cx-done" class="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-bold text-sm">✓ I cancelled it</button>
                </div>`, w => {
                w.querySelector('#cx-later').onclick = () => {
                    s.status = 'cancel'; this._saveMoney('subs'); this.closeLifeModal(); this._moneyChanged();
                    if (this.addQuickTask) this.addQuickTask(`Cancel ${s.name} before ${s.next ? fmtDay(s.next) : 'it renews'}`, s.next ? addDays(s.next, -2) : todayStr());
                    this.showToast('Marked “to cancel” — added a task before it renews');
                };
                w.querySelector('#cx-done').onclick = () => { s.status = 'cancelled'; s.cancelledOn = todayStr(); this._saveMoney('subs'); this.closeLifeModal(); this._logSaving(`Cancelled ${s.name}`, yearly); this._moneyChanged(); };
            });
        },
        openNegotiate(kind, id) {
            const b = (this.bills || []).find(x => x.id === id);
            if (!b) return;
            this.lifeModal(`Lower your ${esc(b.name)} bill`, `
                <p class="text-sm text-slate-500 mb-3">Providers keep the best prices for people who ask. Ten minutes on the phone often saves $10–$40 a month.</p>
                <div class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-1">Before you call</div>
                <ul class="text-sm space-y-1 mb-3 list-disc pl-5"><li>Your account number and current price (${M(b.amount)})</li><li>One competitor's price for a similar plan</li><li>How long you've been a customer</li></ul>
                <div class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-1">Say this</div>
                <div class="glass p-3 rounded-xl text-sm mb-3 italic">“Hi — I've been a customer for [years] and my bill is ${$m(b.amount)}. I've found [competitor] for [price]. I'd rather stay, but I need a lower rate. What promotions or loyalty discounts can you put on my account? … If not, could you transfer me to the retention / cancellation team?”</div>
                <ul class="text-sm space-y-1 mb-4 list-disc pl-5"><li>Ask for the retention team if the first person can't help.</li><li>Ask about autopay / paperless discounts and removing equipment rental fees.</li><li>Get the new price and how long it lasts in writing (email or chat).</li></ul>
                ${this._field('New monthly price after the call', `<input id="ng-new" type="number" step="0.01" min="0" class="${this._inputCls}" placeholder="${b.amount}">`)}
                <div class="flex justify-end gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Later</button><button id="ng-save" class="${this._btnCls}">Save new price</button></div>`, w => {
                w.querySelector('#ng-save').onclick = () => {
                    const nv = parseFloat(w.querySelector('#ng-new').value);
                    if (!(nv >= 0) || nv >= b.amount) return this.closeLifeModal();
                    const per = { weekly: 52, biweekly: 26, monthly: 12, quarterly: 4, yearly: 1, once: 0 }[b.freq] ?? 12;
                    const yearly = (b.amount - nv) * per;
                    b.amount = round2(nv);
                    this._saveBills();
                    this.closeLifeModal();
                    this._logSaving(`Negotiated ${b.name}`, yearly);
                    this.lifeRefresh(); this._moneyChanged();
                };
            });
        },

        // ── Net worth & accounts ─────────────────────────────────────
        _mv_networth() {
            const nw = this._netWorth();
            const hist = this.money.nw;
            const groups = {};
            this.money.accounts.forEach(a => { (groups[a.type] = groups[a.type] || []).push(a); });
            const first = hist[0], change = first ? nw.net - (first.assets - first.debts) : 0;
            const assetsBy = Object.entries(groups).filter(([t]) => ACCT_TYPES[t]?.asset).map(([t, l], i) => ({ label: ACCT_TYPES[t].label, value: sum(l, a => a.balance), color: V().color(i) }));
            const debtsBy = Object.entries(groups).filter(([t]) => !ACCT_TYPES[t]?.asset).map(([t, l], i) => ({ label: ACCT_TYPES[t].label, value: sum(l, a => Math.abs(a.balance)), color: V().color(i + 5) }));
            return `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                ${this._stat('Net worth', `<span class="${nw.net < 0 ? 'text-rose-500' : ''}">${M0(nw.net)}</span>`, first ? `${change >= 0 ? '▲' : '▼'} ${M0(Math.abs(change))} since ${fmtDay(first.d)}` : 'Tracking starts today')}
                ${this._stat('Assets', M0(nw.assets), `${this.money.accounts.filter(a => ACCT_TYPES[a.type]?.asset).length} account(s)`)}
                ${this._stat('Debts', M0(nw.debts), `${this.money.accounts.filter(a => !ACCT_TYPES[a.type]?.asset).length} account(s)`)}
            </div>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 space-y-6">
                    ${this._card('Net worth over time', V().line(hist.map(x => fmtDay(x.d)), [{ name: 'Net worth', values: hist.map(x => round2(x.assets - x.debts)) }, { name: 'Assets', values: hist.map(x => x.assets), color: 'var(--vz-s3)' }, { name: 'Debts', values: hist.map(x => x.debts), color: 'var(--vz-s8)' }], { area: true, fit: true, title: 'Net worth history', empty: 'Update your balances now and then — the line fills in from today.' }))}
                    ${this._card('Accounts', (Object.keys(ACCT_TYPES).filter(t => groups[t]).map(t => `<div class="mb-4"><div class="flex justify-between text-xs font-bold uppercase tracking-widest text-slate-400 mb-1"><span>${ACCT_TYPES[t].icon} ${ACCT_TYPES[t].label}</span><span class="tabular-nums">${M0(sum(groups[t], a => a.balance))}</span></div>${groups[t].map(a => {
                        const util = a.type === 'credit' && a.limit ? Math.abs(a.balance) / a.limit : null;
                        const hist2 = (a.history || []).map(h => h.b);
                        return `<button onclick="app.openAccountModal('${a.id}')" class="w-full flex items-center gap-3 py-2 text-left hover:bg-white/40 dark:hover:bg-slate-800/40 rounded-xl px-1"><span class="flex-1 min-w-0"><span class="block font-medium truncate">${esc(a.name)}</span><span class="block text-[11px] text-slate-400">${a.institution ? esc(a.institution) + ' · ' : ''}updated ${a.updated ? fmtDay(a.updated) : '—'}${a.apr ? ` · ${a.apr}% APR` : ''}${util != null ? ` · <span class="${util > 0.3 ? 'text-amber-600 font-bold' : ''}">${Math.round(util * 100)}% used</span>` : ''}</span></span>${V().spark(hist2, { w: 70 })}<b class="tabular-nums">${M(a.balance)}</b></button>`;
                    }).join('')}</div>`).join('') || '<p class="text-sm text-slate-400 mb-2">Add checking, savings, cards, loans, investments, your home or car.</p>') + `<button onclick="app.openAccountModal()" class="${this._btnCls} text-sm mt-2">+ Add account</button>`)}
                </div>
                <div class="space-y-6">
                    ${this._card('What you own', V().donut(assetsBy, { sub: 'assets', title: 'Assets by type', empty: 'No assets yet' }))}
                    ${this._card('What you owe', V().donut(debtsBy, { sub: 'debts', title: 'Debts by type', empty: 'No debts — nice!' }), debtsBy.length ? `<button onclick="app.setMoneyView('debt')" class="text-[11px] font-bold text-indigo-500 hover:underline">Payoff plan →</button>` : '')}
                    ${this._card('Low balance alert', `<label class="flex items-center gap-2 text-sm">Warn me when checking drops below <input type="number" min="0" step="10" value="${this.money.prefs.lowBalance}" onchange="app.money.prefs.lowBalance=+this.value;app._saveMoney('prefs')" class="w-20 bg-white/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-right"></label>`)}
                </div>
            </div>`;
        },
        openAccountModal(id) {
            const a = this.money.accounts.find(x => x.id === id) || { name: '', type: 'checking', balance: '', institution: '', apr: '', limit: '', minPay: '' };
            const isEdit = !!a.id;
            this.lifeModal(isEdit ? 'Update account' : 'Add an account', `
                ${this._field('Name', `<input id="ac-name" class="${this._inputCls}" value="${esc(a.name)}" placeholder="Everyday checking, Visa, Car loan…">`)}
                <div class="grid grid-cols-2 gap-3">
                    ${this._field('Type', `<select id="ac-type" class="${this._inputCls}">${Object.entries(ACCT_TYPES).map(([k, v]) => `<option value="${k}" ${a.type === k ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('')}</select>`)}
                    ${this._field('<span id="ac-bal-l">Current balance</span>', `<input id="ac-bal" type="number" step="0.01" class="${this._inputCls} font-bold" value="${esc(a.balance)}">`)}
                    ${this._field('Bank / provider', `<input id="ac-inst" class="${this._inputCls}" value="${esc(a.institution || '')}">`)}
                    <div class="ac-debt">${this._field('Interest rate (APR %)', `<input id="ac-apr" type="number" step="0.01" min="0" class="${this._inputCls}" value="${esc(a.apr || '')}">`)}</div>
                    <div class="ac-debt">${this._field('Minimum payment (per month)', `<input id="ac-min" type="number" step="1" min="0" class="${this._inputCls}" value="${esc(a.minPay || '')}">`)}</div>
                    <div class="ac-card">${this._field('Credit limit', `<input id="ac-lim" type="number" step="100" min="0" class="${this._inputCls}" value="${esc(a.limit || '')}">`)}</div>
                </div>
                <div class="flex justify-between gap-2 mt-4">
                    ${isEdit ? `<button onclick="app.deleteAccount('${a.id}')" class="text-red-500 font-bold text-sm px-3">Delete</button>` : '<span></span>'}
                    <div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="ac-save" class="${this._btnCls}">Save</button></div>
                </div>`, w => {
                const q = x => w.querySelector(x);
                const sync = () => { const t = q('#ac-type').value, debt = !ACCT_TYPES[t].asset; w.querySelectorAll('.ac-debt').forEach(e => e.style.display = debt ? '' : 'none'); w.querySelectorAll('.ac-card').forEach(e => e.style.display = t === 'credit' ? '' : 'none'); q('#ac-bal-l').textContent = debt ? 'Amount owed' : 'Current balance'; };
                q('#ac-type').onchange = sync; sync();
                q('#ac-save').onclick = () => {
                    const name = q('#ac-name').value.trim();
                    if (!name) return q('#ac-name').focus();
                    const rec = isEdit ? a : { id: uid(), history: [] };
                    let bal = round2(parseFloat(q('#ac-bal').value) || 0);
                    const type = q('#ac-type').value;
                    if (!ACCT_TYPES[type].asset) bal = Math.abs(bal);
                    Object.assign(rec, { name, type, balance: bal, institution: q('#ac-inst').value.trim(), apr: parseFloat(q('#ac-apr').value) || 0, minPay: parseFloat(q('#ac-min').value) || 0, limit: parseFloat(q('#ac-lim').value) || 0, updated: todayStr() });
                    rec.history = (rec.history || []).filter(h => h.d !== todayStr()).concat([{ d: todayStr(), b: bal }]).slice(-120);
                    if (!isEdit) this.money.accounts.push(rec);
                    this._saveMoney('accounts');
                    this._snapNetWorth();
                    this.closeLifeModal();
                    this._moneyChanged();
                };
            });
        },
        deleteAccount(id) { if (!confirm('Delete this account? Its transactions stay.')) return; this.money.accounts = this.money.accounts.filter(a => a.id !== id); this._saveMoney('accounts'); this._snapNetWorth(); this.closeLifeModal(); this._moneyChanged(); },

        // ── Goals ───────────────────────────────────────────────────
        _mv_goals() {
            const g = this.money.goals;
            const totalSaved = sum(g, x => x.saved), totalTarget = sum(g, x => x.target);
            const ru = this._roundUps(ym(todayStr()));
            return `
            <div class="flex flex-wrap items-center gap-4 mb-6">
                ${V().ring(totalTarget ? totalSaved / totalTarget : 0, { size: 90, label: 'All goals', sub: 'saved' })}
                <div class="flex-1"><div class="text-2xl font-black tabular-nums">${M0(totalSaved)} <span class="text-base text-slate-400">of ${M0(totalTarget)}</span></div><div class="text-sm text-slate-500">${g.filter(x => !x.done).length} goal(s) in progress · about ${M0(sum(g.filter(x => !x.done), x => this._goalNeed(x)))}/month keeps you on track</div></div>
                <button onclick="app.openGoalModal()" class="${this._btnCls}">+ New goal</button>
            </div>
            ${ru > 1 && g.some(x => !x.done) ? `<div class="glass p-4 rounded-2xl mb-6 flex flex-wrap items-center gap-3"><span class="text-2xl">🪙</span><div class="flex-1 text-sm"><b>Round-ups:</b> rounding this month's purchases to the next dollar adds up to <b>${M(ru)}</b>. Move it into a goal (and to savings at your bank).</div><button onclick="app.openRoundUp()" class="${this._ghostBtnCls} text-sm">Save ${M(ru)}</button></div>` : ''}
            <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                ${g.map(x => {
                    const pct = x.target ? x.saved / x.target : 0, need = this._goalNeed(x);
                    const days = x.date ? diffDays(todayStr(), x.date) : null;
                    const contrib = (x.log || []).slice(-12);
                    return `<div class="glass p-5 rounded-2xl ${x.done ? 'ring-2 ring-emerald-400' : ''}">
                        <div class="flex items-start gap-3 mb-3">${V().ring(pct, { size: 72, center: x.emoji || '🎯', label: x.name })}<div class="flex-1 min-w-0"><div class="font-black truncate">${esc(x.name)}</div><div class="text-sm tabular-nums">${M0(x.saved)} <span class="text-slate-400">/ ${M0(x.target)}</span></div><div class="text-[11px] text-slate-400">${x.done ? '🎉 Reached!' : days != null ? (days < 0 ? 'Target date passed' : `${M0(need)}/mo · ${days}d left`) : 'No date — save at your own pace'}</div></div><button onclick="app.openGoalModal('${x.id}')" class="text-slate-400 hover:text-indigo-500" aria-label="Edit goal"><i data-lucide="pencil" class="w-4 h-4"></i></button></div>
                        <div class="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mb-3"><div class="h-full rounded-full" style="width:${Math.min(100, pct * 100)}%;background:${x.done ? 'var(--vz-good)' : 'var(--vz-s1)'}"></div></div>
                        ${contrib.length > 1 ? `<div class="mb-3">${V().bars(contrib.map(c => parse(c.d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })), [{ name: 'Added', values: contrib.map(c => c.a) }], { height: 90, title: 'Contributions' })}</div>` : ''}
                        ${!x.done ? `<div class="flex gap-2">${[25, 50, 100].map(v => `<button onclick="app.contributeGoal('${x.id}', ${v})" class="flex-1 glass py-1.5 rounded-lg text-xs font-bold hover:ring-2 hover:ring-indigo-400">+${$0(v)}</button>`).join('')}<button onclick="app.contributeGoal('${x.id}')" class="flex-1 glass py-1.5 rounded-lg text-xs font-bold hover:ring-2 hover:ring-indigo-400">+ …</button></div>` : ''}
                    </div>`;
                }).join('') || `<div class="glass p-8 rounded-2xl text-center sm:col-span-2 lg:col-span-3"><div class="text-4xl mb-2">🎯</div><div class="font-black text-lg mb-1">Save for something</div><p class="text-sm text-slate-500 mb-4">Emergency fund, a trip, a new laptop, holiday gifts…</p><div class="flex flex-wrap justify-center gap-2">${[['🛟', 'Emergency fund', 1000], ['✈️', 'Trip', 1500], ['🎁', 'Holiday gifts', 500], ['💻', 'New laptop', 1200]].map(([e, n, t]) => `<button onclick="app.quickGoal('${e}','${n}',${t})" class="${this._ghostBtnCls} text-sm">${e} ${n}</button>`).join('')}</div></div>`}
            </div>`;
        },
        quickGoal(emoji, name, target) { this.money.goals.push({ id: uid(), emoji, name, target, saved: 0, date: addDays(todayStr(), 180), log: [] }); this._saveMoney('goals'); this._moneyChanged(); },
        openGoalModal(id) {
            const g = this.money.goals.find(x => x.id === id) || { name: '', emoji: '🎯', target: '', saved: 0, date: addDays(todayStr(), 180) };
            const isEdit = !!g.id;
            this.lifeModal(isEdit ? 'Edit goal' : 'New savings goal', `
                <div class="grid grid-cols-[4rem_1fr] gap-3">${this._field('Icon', `<input id="gl-e" class="${this._inputCls} text-center text-xl" value="${esc(g.emoji)}" maxlength="4">`)}${this._field('Goal', `<input id="gl-n" class="${this._inputCls}" value="${esc(g.name)}" placeholder="Emergency fund">`)}</div>
                <div class="grid grid-cols-3 gap-3">
                    ${this._field('Target', `<input id="gl-t" type="number" min="0" step="50" class="${this._inputCls}" value="${esc(g.target)}">`)}
                    ${this._field('Saved so far', `<input id="gl-s" type="number" min="0" step="10" class="${this._inputCls}" value="${esc(g.saved)}">`)}
                    ${this._field('By', `<input id="gl-d" type="date" class="${this._inputCls}" value="${esc(g.date || '')}">`)}
                </div>
                <div class="flex justify-between gap-2 mt-4">
                    ${isEdit ? `<button onclick="app.deleteGoal('${g.id}')" class="text-red-500 font-bold text-sm px-3">Delete</button>` : '<span></span>'}
                    <div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="gl-save" class="${this._btnCls}">Save</button></div>
                </div>`, w => {
                const q = x => w.querySelector(x);
                q('#gl-save').onclick = () => {
                    const name = q('#gl-n').value.trim(), target = parseFloat(q('#gl-t').value) || 0;
                    if (!name || !target) return (name ? q('#gl-t') : q('#gl-n')).focus();
                    const rec = isEdit ? g : { id: uid(), log: [] };
                    Object.assign(rec, { name, emoji: q('#gl-e').value || '🎯', target, saved: parseFloat(q('#gl-s').value) || 0, date: q('#gl-d').value });
                    rec.done = rec.saved >= rec.target;
                    if (!isEdit) this.money.goals.push(rec);
                    this._saveMoney('goals'); this.closeLifeModal(); this._moneyChanged();
                };
            });
        },
        deleteGoal(id) { this.money.goals = this.money.goals.filter(g => g.id !== id); this._saveMoney('goals'); this.closeLifeModal(); this._moneyChanged(); },
        contributeGoal(id, amt) {
            const g = this.money.goals.find(x => x.id === id);
            if (!g) return;
            if (amt == null) { amt = parseFloat(prompt(`Add how much to “${g.name}”?`, '20')); if (!(amt > 0)) return; }
            g.saved = round2(g.saved + amt);
            g.log = [...(g.log || []), { d: todayStr(), a: amt }].slice(-60);
            const was = g.done;
            g.done = g.saved >= g.target;
            this._saveMoney('goals');
            if (g.done && !was) this._celebrate?.(`🎉 Goal reached: ${g.name}!`); else this.showToast(`+${$m(amt)} to ${g.name}`);
            this._moneyChanged();
        },
        openRoundUp() {
            const ru = this._roundUps(ym(todayStr()));
            const open = this.money.goals.filter(g => !g.done);
            if (!open.length) return this.openGoalModal();
            this.lifeModal('🪙 Save your round-ups', `<p class="text-sm text-slate-500 mb-3">This month's purchases rounded up to the next dollar add up to <b>${M(ru)}</b>. Add it to:</p>
                <div class="grid gap-2">${open.map(g => `<button onclick="app.closeLifeModal();app.contributeGoal('${g.id}', ${ru})" class="glass p-3 rounded-xl text-left font-bold hover:ring-2 hover:ring-indigo-400">${esc(g.emoji || '🎯')} ${esc(g.name)}</button>`).join('')}</div>
                <p class="text-xs text-slate-400 mt-3">Remember to move the money to savings at your bank too.</p>`);
        },

        // ── Debt payoff ─────────────────────────────────────────────
        _simulateDebt(strategy, extra) {
            let debts = this.money.accounts.filter(a => !ACCT_TYPES[a.type]?.asset && Math.abs(a.balance) > 0).map(a => ({ id: a.id, name: a.name, bal: Math.abs(a.balance), apr: Number(a.apr) || 0, min: Math.max(Number(a.minPay) || 0, Math.min(Math.abs(a.balance), 25)) }));
            if (!debts.length) return null;
            const order = () => debts.filter(d => d.bal > 0.005).sort(strategy === 'snowball' ? (a, b) => a.bal - b.bal : (a, b) => b.apr - a.apr || a.bal - b.bal);
            const budget = sum(debts, d => d.min) + (Number(extra) || 0);
            const series = [round2(sum(debts, d => d.bal))], payoff = {};
            let interest = 0, month = 0;
            while (debts.some(d => d.bal > 0.005) && month < 600) {
                month++;
                debts.forEach(d => { if (d.bal > 0) { const i = d.bal * d.apr / 1200; d.bal += i; interest += i; } });
                let pot = budget;
                debts.forEach(d => { if (d.bal > 0) { const p = Math.min(d.min, d.bal); d.bal -= p; pot -= p; } });
                for (const d of order()) { if (pot <= 0) break; const p = Math.min(pot, d.bal); d.bal -= p; pot -= p; }
                debts.forEach(d => { if (d.bal <= 0.005 && !payoff[d.id]) { d.bal = 0; payoff[d.id] = month; } });
                series.push(round2(sum(debts, d => Math.max(0, d.bal))));
            }
            return { months: month, interest: round2(interest), series, payoff, budget, stuck: month >= 600 };
        },
        _mv_debt() {
            const p = this.money.prefs;
            const debts = this.money.accounts.filter(a => !ACCT_TYPES[a.type]?.asset && Math.abs(a.balance) > 0);
            if (!debts.length) return `<div class="glass p-8 rounded-2xl text-center"><div class="text-4xl mb-2">🕊️</div><div class="font-black text-lg mb-1">No debts tracked</div><p class="text-sm text-slate-500 mb-4">Add a credit card or loan with its APR and minimum payment to build a payoff plan.</p><button onclick="app.openAccountModal()" class="${this._btnCls}">+ Add a card or loan</button></div>`;
            const av = this._simulateDebt('avalanche', p.extra), sn = this._simulateDebt('snowball', p.extra), base = this._simulateDebt(p.strategy, 0);
            const pick = p.strategy === 'snowball' ? sn : av;
            const len = Math.max(av.series.length, sn.series.length);
            const now = new Date();
            const lab = i => new Date(now.getFullYear(), now.getMonth() + i, 1).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
            const pad2 = s => s.concat(Array(len - s.length).fill(0));
            const freeDate = m => new Date(now.getFullYear(), now.getMonth() + m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
            return `
            <div class="glass p-5 rounded-2xl mb-6 flex flex-wrap items-end gap-4">
                <div><div class="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-1">Strategy</div><div class="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">${[['avalanche', '🏔️ Avalanche', 'Highest interest first — saves the most'], ['snowball', '⛄ Snowball', 'Smallest balance first — quick wins']].map(([k, l, t]) => `<button title="${t}" onclick="app.money.prefs.strategy='${k}';app._saveMoney('prefs');app.renderMoneyTab()" class="px-3 py-1.5 rounded-lg text-sm font-bold ${p.strategy === k ? 'bg-white dark:bg-slate-700 shadow' : 'text-slate-500'}">${l}</button>`).join('')}</div></div>
                <label class="block"><span class="block text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-1">Extra per month</span><input type="number" min="0" step="25" value="${p.extra}" onchange="app.money.prefs.extra=Math.max(0,+this.value||0);app._saveMoney('prefs');app.renderMoneyTab()" class="w-28 bg-white/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 font-bold"></label>
                <div class="flex-1 text-sm text-slate-500 min-w-[200px]">Paying <b class="wd-amt">${$m(pick.budget)}</b>/month in total (minimums + extra).</div>
            </div>
            ${pick.stuck ? '<div class="glass p-4 rounded-2xl mb-6 text-rose-500 font-bold text-sm">⚠️ At this payment the balance never reaches zero — the minimums barely cover the interest. Add a little extra per month.</div>' : ''}
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                ${this._stat('Debt-free', pick.stuck ? '—' : freeDate(pick.months), pick.stuck ? '' : `${pick.months} months`)}
                ${this._stat('Interest you\'ll pay', M0(pick.interest), '')}
                ${this._stat('Extra saves you', `<span class="text-emerald-600">${M0(Math.max(0, base.interest - pick.interest))}</span>`, base.stuck ? 'vs minimums only (never paid off)' : `and ${Math.max(0, base.months - pick.months)} months vs minimums only`)}
                ${this._stat(p.strategy === 'avalanche' ? 'vs Snowball' : 'vs Avalanche', M0(Math.abs(sn.interest - av.interest)), `${p.strategy === 'avalanche' ? (sn.interest >= av.interest ? 'less' : 'more') : (sn.interest > av.interest ? 'more' : 'less')} interest`)}
            </div>
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2">${this._card('Total balance over time' + (Math.abs(av.interest - sn.interest) < 1 && av.months === sn.months ? ' · both strategies match here' : ''), V().line(Array.from({ length: len }, (_, i) => lab(i)), [{ name: 'Avalanche', values: pad2(av.series) }, { name: 'Snowball', values: pad2(sn.series), color: 'var(--vz-s2)' }], { title: 'Debt payoff projection', endLabels: false }))}</div>
                ${this._card('Payoff order', [...debts].sort((a, b) => (pick.payoff[a.id] || 999) - (pick.payoff[b.id] || 999)).map((d, i) => `<div class="flex items-center gap-3 py-2"><span class="w-7 h-7 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center">${i + 1}</span><span class="flex-1 min-w-0"><span class="block font-bold truncate">${esc(d.name)}</span><span class="block text-[11px] text-slate-400">${M(Math.abs(d.balance))} · ${d.apr || 0}% APR · min ${M(d.minPay || 0)}</span></span><span class="text-xs font-bold text-right">${pick.payoff[d.id] ? freeDate(pick.payoff[d.id]) : '—'}</span></div>`).join('') + '<p class="text-[11px] text-slate-400 mt-2">Estimates assume no new spending on these accounts and fixed rates.</p>')}
            </div>`;
        },

        // ── Credit score ────────────────────────────────────────────
        _mv_credit() {
            const c = [...this.money.credit].sort((a, b) => a.d.localeCompare(b.d));
            const last = c[c.length - 1];
            const band = s => s >= 800 ? ['Exceptional', 'text-emerald-600'] : s >= 740 ? ['Very good', 'text-emerald-600'] : s >= 670 ? ['Good', 'text-sky-600'] : s >= 580 ? ['Fair', 'text-amber-600'] : ['Poor', 'text-rose-500'];
            const cards = this.money.accounts.filter(a => a.type === 'credit');
            const lim = sum(cards, a => a.limit), bal = sum(cards, a => Math.abs(a.balance));
            const util = lim ? bal / lim : null;
            return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 space-y-6">
                    <div class="glass p-6 rounded-2xl flex flex-wrap items-center gap-6">
                        ${last ? V().ring((last.score - 300) / 550, { size: 120, center: String(last.score), sub: band(last.score)[0], label: 'Credit score', color: last.score >= 670 ? 'var(--vz-good)' : last.score >= 580 ? 'var(--vz-warn)' : 'var(--vz-bad)' }) : '<div class="text-5xl">📊</div>'}
                        <div class="flex-1 min-w-[200px]">
                            <div class="text-2xl font-black">${last ? `<span class="${band(last.score)[1]}">${band(last.score)[0]}</span>` : 'Track your credit score'}</div>
                            <p class="text-sm text-slate-500">${last ? `Last checked ${fmtDay(last.d)}${last.src ? ' · ' + esc(last.src) : ''}${c.length > 1 ? ` · ${last.score - c[c.length - 2].score >= 0 ? '▲' : '▼'} ${Math.abs(last.score - c[c.length - 2].score)} since last time` : ''}` : 'Your bank or card app usually shows it free. Log it monthly to see the trend.'}</p>
                            <button onclick="app.logCredit()" class="${this._btnCls} text-sm mt-3">+ Log score</button>
                        </div>
                    </div>
                    ${this._card('Score history', V().line(c.map(x => fmtDay(x.d)), [{ name: 'Score', values: c.map(x => x.score) }], { money: false, fit: true, title: 'Credit score history', empty: 'Log two scores to see the trend.' }))}
                    ${c.length ? this._card('Log', V().table([{ label: 'Date' }, { label: 'Score', n: true }, { label: 'Source' }, { label: '' }], [...c].reverse().map((x, i) => [fmtDay(x.d), `<b>${x.score}</b>`, esc(x.src || ''), `<button onclick="app.removeCredit('${x.d}',${x.score})" class="text-slate-400 hover:text-rose-500" aria-label="Remove">✕</button>`]))) : ''}
                </div>
                <div class="space-y-6">
                    ${this._card('Card utilisation', util == null ? '<p class="text-sm text-slate-400">Add credit cards with their limits in Net worth to see this.</p>' : `<div class="flex items-center gap-4">${V().ring(util, { size: 84, color: util > 0.3 ? 'var(--vz-warn)' : 'var(--vz-good)', label: 'Utilisation' })}<div class="text-sm"><b class="wd-amt">${$m(bal)}</b> of <span class="wd-amt">${$m(lim)}</span><div class="text-slate-500 text-xs mt-1">${util > 0.3 ? `Paying down <b class="wd-amt">${$m(bal - lim * 0.3)}</b> gets you under 30%.` : 'Under 30% — good for your score.'}</div></div></div>`)}
                    ${this._card('What moves a score', `<ul class="text-sm space-y-2"><li>⏰ <b>On-time payments</b> — the biggest factor. Turn on autopay for minimums.</li><li>💳 <b>Utilisation</b> — keep balances under 30% of limits (under 10% is even better).</li><li>📅 <b>Account age</b> — keep old no-fee cards open.</li><li>🔍 <b>New applications</b> — space them out.</li><li>🧾 <b>Check your reports</b> for errors once a year (free at annualcreditreport.com in the US).</li></ul>`)}
                </div>
            </div>`;
        },
        logCredit() {
            this.lifeModal('Log credit score', `<div class="grid grid-cols-2 gap-3">${this._field('Score (300–850)', `<input id="cr-s" type="number" min="300" max="850" class="${this._inputCls} text-xl font-black">`)}${this._field('Date', `<input id="cr-d" type="date" class="${this._inputCls}" value="${todayStr()}">`)}</div>${this._field('Source', `<input id="cr-src" class="${this._inputCls}" placeholder="Bank app, Experian, TransUnion…">`)}
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="cr-save" class="${this._btnCls}">Save</button></div>`, w => {
                w.querySelector('#cr-save').onclick = () => {
                    const s = parseInt(w.querySelector('#cr-s').value, 10);
                    if (!(s >= 300 && s <= 850)) return w.querySelector('#cr-s').focus();
                    this.money.credit.push({ d: w.querySelector('#cr-d').value || todayStr(), score: s, src: w.querySelector('#cr-src').value.trim() });
                    this._saveMoney('credit'); this.closeLifeModal(); this.renderMoneyTab();
                };
            });
        },
        removeCredit(d, s) { const i = this.money.credit.findIndex(x => x.d === d && x.score === s); if (i >= 0) this.money.credit.splice(i, 1); this._saveMoney('credit'); this.renderMoneyTab(); },

        // ── Reports ─────────────────────────────────────────────────
        _mv_reports() {
            const range = this._reportRange || 6;
            const thisM = ym(todayStr());
            const months = Array.from({ length: range }, (_, i) => addMonths(thisM, i - range + 1));
            const inc = months.map(m => round2(this._incomeIn(m))), out = months.map(m => round2(this._spentIn(m)));
            const rate = months.map((m, i) => inc[i] > 0 ? Math.round((inc[i] - out[i]) / inc[i] * 100) : null);
            const from = `${months[0]}-01`;
            const txs = this.money.txns.filter(t => t.date >= from);
            const byCat = {}, byMerchant = {}, daily = {}, dow = [0, 0, 0, 0, 0, 0, 0];
            txs.filter(t => this._isSpend(t)).forEach(t => {
                byCat[t.cat] = (byCat[t.cat] || 0) - t.amount;
                const k = titleCase(normPayee(t.payee) || 'Unknown');
                byMerchant[k] = (byMerchant[k] || 0) - t.amount;
                daily[t.date] = (daily[t.date] || 0) - t.amount;
                dow[parse(t.date).getDay()] -= t.amount;
            });
            const topCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0]);
            const catSeries = topCats.map(c => ({ name: c, values: months.map(m => round2(this._spentIn(m, c))), color: catColor(c) }));
            catSeries.push({ name: 'Everything else', values: months.map((m, i) => round2(out[i] - sum(topCats, c => this._spentIn(m, c)))), color: 'var(--vz-other)' });
            const weeks = Math.max(1, Math.round(diffDays(from, todayStr()) / 7));
            const incomeSrc = {};
            txs.filter(t => this._isIncome(t)).forEach(t => { const k = titleCase(normPayee(t.payee) || 'Income'); incomeSrc[k] = (incomeSrc[k] || 0) + t.amount; });
            const srcList = Object.entries(incomeSrc).sort((a, b) => b[1] - a[1]);
            const sources = srcList.slice(0, 3).map(([k, v], i) => ({ label: k, value: v, color: ['var(--vz-s6)', 'var(--vz-s3)', 'var(--vz-s1)'][i] }));
            if (srcList.length > 3) sources.push({ label: 'Other income', value: sum(srcList.slice(3), x => x[1]), color: 'var(--vz-other)' });
            const totalIn = sum(inc), totalOut = sum(out);
            const targets = Object.entries(byCat).map(([c, v]) => ({ label: c, value: round2(v), color: catColor(c) }));
            if (totalIn > totalOut) targets.push({ label: 'Saved', value: round2(totalIn - totalOut), color: 'var(--vz-good)' });
            const avgOut = totalOut / range;
            return `
            <div class="flex flex-wrap items-center gap-2 mb-4"><span class="text-sm font-bold text-slate-500">Range</span>${[3, 6, 12].map(n => `<button onclick="app._reportRange=${n};app.renderMoneyTab()" class="px-3 py-1.5 rounded-xl text-sm font-bold ${range === n ? 'bg-indigo-600 text-white' : 'glass'}">${n} months</button>`).join('')}<div class="flex-1"></div><button onclick="app.openStatement()" class="${this._ghostBtnCls} text-sm">🧾 Monthly statement</button><button onclick="app.openWeeklyReview()" class="${this._ghostBtnCls} text-sm">📋 Weekly review</button></div>
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                ${this._stat('Income', M0(totalIn), `${M0(totalIn / range)}/mo avg`)}
                ${this._stat('Spending', M0(totalOut), `${M0(avgOut)}/mo avg`)}
                ${this._stat('Saved', `<span class="${totalIn - totalOut < 0 ? 'text-rose-500' : 'text-emerald-600'}">${M0(totalIn - totalOut)}</span>`, totalIn ? `${Math.round((totalIn - totalOut) / totalIn * 100)}% savings rate` : '')}
                ${this._stat('Daily average', M0(totalOut / Math.max(1, diffDays(from, todayStr()) + 1)), `${M0(totalOut / weeks)}/week`)}
            </div>
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                ${this._card('Income vs spending', V().bars(months.map(m => monthName(m)), [{ name: 'Income', values: inc, color: 'var(--vz-s3)' }, { name: 'Spending', values: out, color: 'var(--vz-s2)' }], { title: 'Income vs spending by month' }))}
                ${this._card('Savings rate', V().line(months.map(m => monthName(m)), [{ name: 'Savings rate', values: rate }], { money: false, unit: '%', title: 'Savings rate by month', empty: 'Log income to see your savings rate' }))}
                ${this._card('Where your money flows', V().flow(sources, targets, { title: 'Income to spending flow' }), '', 'lg:col-span-2')}
                ${this._card('Category trends', V().bars(months.map(m => monthName(m)), catSeries, { stacked: true, title: 'Spending by category per month' }))}
                ${this._card('Spending by category', V().donut(Object.entries(byCat).map(([c, v]) => ({ label: `${CATS[c]?.e || ''} ${c}`, value: round2(v), color: catColor(c) })), { sub: `${range} months`, title: 'Spending by category' }))}
                ${this._card('Daily spending', V().heat(daily, { weeks: Math.min(26, Math.max(8, Math.ceil(range * 4.35))), title: 'Daily spending heatmap' }))}
                ${this._card('Top merchants', V().hbars(Object.entries(byMerchant).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, value: round2(v) })), { max: 8 }))}
                ${this._card('By day of week', V().bars(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], [{ name: 'Avg spent', values: dow.map(v => round2(v / weeks)) }], { title: 'Average spending by weekday' }) + '<p class="text-[11px] text-slate-400 mt-1">Average per weekday across the range.</p>')}
                ${this._card('Table view', V().table([{ label: 'Month' }, { label: 'Income', n: true }, { label: 'Spending', n: true }, { label: 'Net', n: true }, { label: 'Rate', n: true }], months.map((m, i) => [monthName(m, true), M(inc[i]), M(out[i]), M(inc[i] - out[i]), rate[i] == null ? '—' : rate[i] + '%'])))}
            </div>`;
        },

        // ── Settings, demo, sync ────────────────────────────────────
        openMoneySettings() {
            const p = this.money.prefs;
            this.lifeModal('Money settings', `
                ${this._field('Expected monthly take-home income', `<input id="ms-inc" type="number" min="0" step="50" class="${this._inputCls}" value="${p.income || ''}" placeholder="Used for safe-to-spend until your paychecks are logged">`)}
                ${this._field('Currency', `<select id="ms-cur" class="${this._inputCls}">${CURRENCIES.map(c => `<option ${cur() === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`)}
                <label class="flex items-center gap-2 mb-3 text-sm"><input id="ms-bills" type="checkbox" ${p.logBills ? 'checked' : ''} class="w-4 h-4 accent-indigo-500"> When I mark a bill paid, log it as a transaction</label>
                <button onclick="app.closeLifeModal();app.setMoneyView('cashflow');app.openPaySchedule()" class="text-sm font-bold text-indigo-500 hover:underline">💵 Set up your paycheck schedule →</button>
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="ms-save" class="${this._btnCls}">Save</button></div>`, w => {
                w.querySelector('#ms-save').onclick = () => { p.income = parseFloat(w.querySelector('#ms-inc').value) || 0; p.demoIncome = false; localStorage.setItem('wd_money_cur', w.querySelector('#ms-cur').value); window.WDViz?.refreshCurrency?.(); p.logBills = w.querySelector('#ms-bills').checked; this._saveMoney('prefs'); this.closeLifeModal(); this._moneyChanged(); };
            });
        },
        _moneyChanged() {
            if (this.currentTab === 'money') this.renderMoneyTab();
            this.lifeRefresh?.();
        },
        loadMoneyDemo() {
            if (this._hasMoneyDemo()) { this.showToast('Sample data is already loaded'); return; }
            const today = parse(todayStr());
            const D = n => { const d = new Date(today); d.setDate(d.getDate() - n); return ymd(d); };
            const chk = { id: uid(), name: 'Everyday checking', type: 'checking', balance: 2140.55, institution: 'Sample Bank', updated: todayStr(), history: [], demo: true };
            const sav = { id: uid(), name: 'Rainy-day savings', type: 'savings', balance: 4200, updated: todayStr(), history: [], demo: true };
            const card = { id: uid(), name: 'Rewards card', type: 'credit', balance: 1180, limit: 5000, apr: 24.99, minPay: 40, updated: todayStr(), history: [], demo: true };
            const loan = { id: uid(), name: 'Car loan', type: 'loan', balance: 8600, apr: 6.9, minPay: 285, updated: todayStr(), history: [], demo: true };
            const inv = { id: uid(), name: '401(k)', type: 'investment', balance: 18750, updated: todayStr(), history: [], demo: true };
            this.money.accounts.push(chk, sav, card, loan, inv);
            const t = [];
            const add = (n, payee, amount, cat, acct = chk.id) => t.push({ id: uid(), created: Date.now() - n, date: D(n), payee, amount, cat, acct, tags: [], note: '', demo: true });
            for (let m = 0; m < 4; m++) {
                const o = m * 30;
                add(o + 1, 'Payroll direct deposit', 2350, 'Income'); add(o + 15, 'Payroll direct deposit', 2350, 'Income');
                add(o + 2, 'Rent — Maple Apartments', -1450, 'Housing'); add(o + 6, 'City Power & Light', -(82 + m * 7), 'Utilities');
                add(o + 9, 'Wireless phone', -65, 'Phone & internet'); add(o + 4, 'Netflix', -15.49, 'Subscriptions', card.id); add(o + 11, 'Spotify', -11.99, 'Subscriptions', card.id);
                add(o + 20, 'Cloud storage', -(m === 0 ? 3.99 : 2.99), 'Subscriptions', card.id); add(o + 13, 'Gym membership', -30, 'Health & wellness', card.id);
                add(o + 16, 'Car loan payment', -285, 'Debt payments'); add(o + 18, 'Transfer to savings', -200, 'Savings');
                [3, 8, 14, 21, 27].forEach((d, i) => add(o + d, ['Trader Joe\'s', 'Kroger', 'Costco', 'Trader Joe\'s', 'Aldi'][i], -(42 + ((d * 7 + m * 13) % 60) + 0.37), 'Groceries', card.id));
                [2, 5, 7, 10, 12, 17, 19, 23, 25, 28].forEach((d, i) => add(o + d, ['Starbucks', 'Chipotle', 'Pizza place', 'Starbucks', 'Taco truck', 'DoorDash', 'Starbucks', 'Sushi bar', 'Coffee shop', 'Burger joint'][i], -(6 + ((d * 11 + m * 5) % 30) + 0.45), 'Dining & drinks', card.id));
                [6, 13, 22].forEach((d, i) => add(o + d, ['Shell gas', 'Chevron', 'Parking garage'][i], -(18 + ((d + m * 5) % 9) * 6.3), 'Transportation', card.id));
                [9, 24].forEach((d, i) => add(o + d, ['Amazon', 'Target'][i], -(24 + ((d * 3 + m * 17) % 70) + 0.99), 'Shopping', card.id));
                add(o + 26, 'CVS Pharmacy', -(12 + m * 3.5), 'Health & wellness', card.id);
                if (m === 1) add(o + 12, 'Movie tickets', -32, 'Entertainment', card.id);
            }
            this.money.txns.push(...t.filter(x => x.date <= todayStr()));
            const S = (name, amount, freq, next, cat, extra = {}) => this.money.subs.push(Object.assign({ id: uid(), name, amount, freq, next, cat, status: 'active', priceHistory: [{ d: D(120), a: amount }], demo: true }, extra));
            S('Netflix', 15.49, 'monthly', addDays(todayStr(), 26), 'Subscriptions', { lastUsed: D(2) });
            S('Spotify', 11.99, 'monthly', addDays(todayStr(), 19), 'Subscriptions', { lastUsed: D(0) });
            S('Cloud storage', 3.99, 'monthly', addDays(todayStr(), 9), 'Subscriptions', { priceHistory: [{ d: D(120), a: 2.99 }, { d: D(20), a: 3.99 }] });
            S('Gym membership', 30, 'monthly', addDays(todayStr(), 2), 'Health & wellness', { lastUsed: D(41), status: 'cancel' });
            S('Streaming bundle (trial)', 12.99, 'monthly', addDays(todayStr(), 1), 'Subscriptions', { trial: true });
            S('Password manager', 36, 'yearly', addDays(todayStr(), 140), 'Subscriptions');
            if (!Object.keys(this.money.budgets).length) { const B = { 'Groceries': 400, 'Dining & drinks': 250, 'Transportation': 150, 'Shopping': 150, 'Entertainment': 60 }; Object.assign(this.money.budgets, B); this.money.prefs.demoBudgets = B; }
            this.money.goals.push({ id: uid(), emoji: '🛟', name: 'Emergency fund', target: 6000, saved: 4200, date: addDays(todayStr(), 240), log: [{ d: D(60), a: 200 }, { d: D(30), a: 200 }, { d: D(1), a: 200 }], demo: true }, { id: uid(), emoji: '✈️', name: 'Summer trip', target: 1800, saved: 450, date: addDays(todayStr(), 200), log: [], demo: true });
            this.money.credit.push({ d: D(90), score: 702, src: 'Sample', demo: true }, { d: D(60), score: 708, src: 'Sample', demo: true }, { d: D(30), score: 715, src: 'Sample', demo: true }, { d: D(1), score: 721, src: 'Sample', demo: true });
            for (let i = 8; i >= 1; i--) this.money.nw.push({ d: D(i * 14), assets: 22500 + (8 - i) * 330, debts: 10600 - (8 - i) * 120, demo: true });
            this.money.nw.sort((a, b) => a.d.localeCompare(b.d));
            if (!this.money.prefs.income) { this.money.prefs.income = 4700; this.money.prefs.demoIncome = true; }
            this._saveMoney();
            this._snapNetWorth();
            this.renderMoneyTab();
            this.showToast('Sample data loaded — the banner at the top removes it in one tap');
        },
        _hasMoneyDemo() {
            const m = this.money;
            return !!m && [m.txns, m.accounts, m.goals, m.subs, m.credit].some(l => l.some(x => x.demo));
        },
        _demoBanner() {
            if (!this._hasMoneyDemo()) return '';
            const m = this.money, n = m.txns.filter(t => t.demo).length;
            return `<div class="mn-demo-banner glass rounded-2xl p-4 mb-6 flex flex-wrap items-center gap-3" role="status">
                <span class="text-2xl" aria-hidden="true">🧪</span>
                <div class="flex-1 min-w-[220px]"><div class="font-black">You're exploring sample data</div><div class="text-sm text-slate-500">${n} sample transactions, ${m.accounts.filter(a => a.demo).length} accounts, ${m.subs.filter(s => s.demo).length} subscriptions and more — marked <span class="mn-sample">Sample</span>. Anything you add yourself is kept when you remove it.</div></div>
                <button onclick="app.clearMoneyDemo()" class="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2"><i data-lucide="trash-2" class="w-4 h-4"></i> Remove sample data</button>
                <button onclick="app.clearMoneyDemo(true)" class="${this._ghostBtnCls} text-sm">Start with my own →</button>
            </div>`;
        },
        clearMoneyDemo(startOwn) {
            const m = this.money;
            const snap = JSON.parse(JSON.stringify({ txns: m.txns, accounts: m.accounts, goals: m.goals, subs: m.subs, credit: m.credit, nw: m.nw, budgets: m.budgets, prefs: m.prefs }));
            const demoAccts = new Set(m.accounts.filter(a => a.demo).map(a => a.id));
            m.txns = m.txns.filter(t => !t.demo); m.accounts = m.accounts.filter(a => !a.demo);
            m.goals = m.goals.filter(g => !g.demo); m.subs = m.subs.filter(s => !s.demo); m.credit = m.credit.filter(c => !c.demo); m.nw = m.nw.filter(x => !x.demo);
            m.txns.forEach(t => { if (demoAccts.has(t.acct)) t.acct = ''; });
            // Undo what the sample filled in for you, unless you've changed it since.
            if (m.prefs.demoIncome) { m.prefs.income = 0; m.prefs.demoIncome = false; }
            Object.entries(m.prefs.demoBudgets || {}).forEach(([c, v]) => { if (m.budgets[c] === v) delete m.budgets[c]; });
            delete m.prefs.demoBudgets;
            this._saveMoney();
            this._snapNetWorth();
            if (startOwn) this._moneyView = 'overview';
            this._moneyChanged();
            const undo = () => { Object.assign(m, snap); this._saveMoney(); this._moneyChanged(); this.showToast('Sample data is back'); };
            if (this.offerUndo) this.offerUndo('Sample data removed — your own entries are untouched', undo); else this.showToast('Sample data removed');
            if (startOwn) this.openSetupGuide?.();
        },
    });

    // Bills tab: marking a bill paid also logs a transaction (and un-marking removes it).
    const origToggle = app.toggleBillPaid;
    app.toggleBillPaid = function (id, date) {
        const b = (this.bills || []).find(x => x.id === id);
        const wasPaid = b && (b.paid || []).includes(date);
        origToggle.call(this, id, date);
        if (!b || !this.money || !this.money.prefs.logBills) return;
        const ref = `${id}:${date}`;
        if (wasPaid) {
            const before = this.money.txns.length;
            this.money.txns = this.money.txns.filter(t => t.billRef !== ref);
            if (this.money.txns.length !== before) this._saveMoney('txns');
        } else if (!this.money.txns.some(t => t.billRef === ref)) {
            const catMap = { 'Housing': 'Housing', 'Utilities': 'Utilities', 'Phone & internet': 'Phone & internet', 'Insurance': 'Insurance', 'Loan / debt': 'Debt payments', 'Credit card': 'Transfer', 'Subscription': 'Subscriptions', 'Car': 'Transportation', 'Health': 'Health & wellness', 'Kids / school': 'Kids & family' };
            this.addTxn({ date: todayStr(), payee: b.name, amount: -Math.abs(Number(b.amount) || 0), cat: catMap[b.cat] || 'Other', billRef: ref, note: 'From Bills' }, { quiet: true });
        }
        if (this.currentTab === 'money') this.renderMoneyTab();
    };
})();
