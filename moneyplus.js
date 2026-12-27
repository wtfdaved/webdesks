// ═══════════════════════════════════════════════════════════════
// MONEY PLUS — v0.50: easier sample data, and six upgrades to Money
//
//   Sample data: a banner on every Money section while it's loaded,
//   "Sample" tags on its rows, one-tap Remove (with Undo) that also
//   clears the income and budgets it filled in, and "Start with my
//   own" which removes it and opens the setup checklist.
//
//   1. Cash flow — your paycheck schedule (weekly, every 2 weeks,
//      twice a month, monthly) and a 45-day balance forecast from your
//      checking balance, paydays, bills, subscriptions and (optionally)
//      everyday spending. Warns before the balance dips too low.
//   2. Spending calendar — every day of the month shaded by what you
//      spent; tap a day to see it. No-spend days, current and best
//      streak.
//   3. Split transactions — one Costco run, three categories. Merge
//      back any time.
//   4. Bulk edit — select many transactions, then re-categorise, tag,
//      leave out of reports or delete them together (with Undo).
//   5. Currency — pick yours in Money settings; every amount and chart
//      in Money, Groceries, Self Care and the planner follows.
//   6. Monthly statement — a clean, printable (save as PDF) report for
//      any month: totals, categories vs budget, top merchants, bills,
//      subscriptions, largest purchases and every transaction.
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
    const daysIn = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
    const monthName = (m, long = true) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' }); };
    const fmtDay = s => parse(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const esc = s => app.escapeHtml(String(s ?? ''));
    const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
    const sum = (a, f = x => x) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
    const F = () => app.moneyFmt;
    const $m = n => F().$m(n), $0 = n => F().$0(n);
    const M = n => `<span class="wd-amt">${$m(n)}</span>`, M0 = n => `<span class="wd-amt">${$0(n)}</span>`;
    const V = () => window.WDViz;
    const CATS = () => app.moneyCats();

    const st = document.createElement('style');
    st.textContent = `
    .mn-sample{display:inline-block;font-size:9px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:.1rem .4rem;border-radius:999px;background:#fef3c7;color:#92400e;vertical-align:middle}
    .dark .mn-sample{background:rgba(245,158,11,.2);color:#fcd34d}
    .mn-demo-banner{border:2px dashed rgba(245,158,11,.55);background:linear-gradient(90deg,rgba(254,243,199,.65),rgba(255,255,255,.25))}
    .dark .mn-demo-banner{background:linear-gradient(90deg,rgba(120,53,15,.35),rgba(15,23,42,.2))}
    .mn-bulk{position:sticky;top:0;z-index:5}
    .mn-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.35rem}
    .mn-cal button{aspect-ratio:1/1;border-radius:.7rem;padding:.3rem;text-align:left;font-size:11px;display:flex;flex-direction:column;justify-content:space-between;min-width:0}
    .mn-cal .amt{font-weight:800;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    `;
    document.head.appendChild(st);

    const PAY_FREQ = { weekly: ['Weekly', 52 / 12], biweekly: ['Every 2 weeks', 26 / 12], semimonthly: ['Twice a month (1st & 15th)', 2], monthly: ['Monthly', 1] };
    // Paydays from the first entered date. Weekly and every-2-weeks count days
    // from that date; monthly keeps its day of the month and uses the last day
    // of shorter months (the same rule as Bills); twice a month is the 1st and
    // 15th after the first payday. Only dates inside from..to come back, however
    // long ago the first payday was.
    const DAY = 864e5;
    const dayNum = d => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY);
    const fromNum = n => new Date(n * DAY).toISOString().slice(0, 10);
    const paydaysIn = (anchor, f, from, to, renewals) => {
        const out = [];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(anchor)) || !from || !to || from > to) return out;
        if (f === 'weekly' || f === 'biweekly') {
            const step = f === 'weekly' ? 7 : 14, a = dayNum(anchor);
            let k = anchor < from ? Math.ceil((dayNum(from) - a) / step) : 0;
            for (let g = 0; g < 2000; g++, k++) { const d = fromNum(a + step * k); if (d > to) break; if (d >= from) out.push(d); }
            return out;
        }
        if (f === 'semimonthly') {
            if (anchor >= from && anchor <= to) out.push(anchor);
            const start = anchor > from ? anchor : from;
            let y = +start.slice(0, 4), m = +start.slice(5, 7);
            for (let g = 0; g < 2000; g++) {
                for (const day of ['01', '15']) {
                    const d = `${y}-${String(m).padStart(2, '0')}-${day}`;
                    if (d > to) return out;
                    if (d > anchor && d >= from) out.push(d);
                }
                if (++m > 12) { m = 1; y++; }
            }
            return out;
        }
        return renewals ? renewals(anchor, 'monthly', from, to) : out;
    };
    // Spending that isn't a fixed bill — used to estimate everyday spending.
    const FIXED = new Set(['Housing', 'Utilities', 'Phone & internet', 'Subscriptions', 'Insurance', 'Debt payments', 'Taxes']);

    Object.assign(app, {
        _txnSelect: false,
        _txnSel: new Set(),

        // ── 1. Paychecks & cash-flow forecast ──────────────────────
        _payMonthly() {
            const p = this.money?.prefs?.pay;
            return p && p.amount > 0 ? p.amount * (PAY_FREQ[p.freq]?.[1] || 1) : 0;
        },
        _paydaysBetween(from, to) {
            const p = this.money?.prefs?.pay;
            if (!p || !(p.amount > 0) || !p.next) return [];
            return paydaysIn(p.next, p.freq, from, to, this._renewalsBetween);
        },
        openPaySchedule() {
            const p = this.money.prefs.pay || { amount: '', freq: 'biweekly', next: addDays(todayStr(), 7) };
            this.lifeModal('💵 Your paychecks', `
                <p class="text-sm text-slate-500 mb-3">Used for safe-to-spend and the cash-flow forecast. Take-home pay — what actually lands in your account.</p>
                <div class="grid grid-cols-2 gap-3">
                    ${this._field('Each paycheck', `<input id="py-a" type="number" min="0" step="10" class="${this._inputCls} text-lg font-bold" value="${p.amount || ''}">`)}
                    ${this._field('How often', `<select id="py-f" class="${this._inputCls}">${Object.entries(PAY_FREQ).map(([k, v]) => `<option value="${k}" ${p.freq === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>`)}
                </div>
                ${this._field('Next payday', `<input id="py-n" type="date" class="${this._inputCls}" value="${p.next || ''}">`)}
                <div class="flex justify-between gap-2 mt-4">${this.money.prefs.pay ? '<button id="py-del" class="text-red-500 font-bold text-sm px-3">Remove</button>' : '<span></span>'}<div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="py-s" class="${this._btnCls}">Save</button></div></div>`, w => {
                const q = s => w.querySelector(s);
                if (q('#py-del')) q('#py-del').onclick = () => { delete this.money.prefs.pay; this._saveMoney('prefs'); this.closeLifeModal(); this._moneyChanged(); };
                q('#py-s').onclick = () => {
                    const a = parseFloat(q('#py-a').value);
                    if (!(a > 0)) return q('#py-a').focus();
                    this.money.prefs.pay = { amount: round2(a), freq: q('#py-f').value, next: q('#py-n').value || todayStr() };
                    this.money.prefs.demoIncome = false;
                    this._saveMoney('prefs'); this.closeLifeModal(); this._moneyChanged();
                    this.showToast(`Paychecks saved — about ${$0(this._payMonthly())} a month`);
                };
            });
        },
        _forecast(days = 45) {
            const m = this.money, today = todayStr(), end = addDays(today, days);
            const cash = m.accounts.filter(a => !a.hidden && (a.type === 'checking' || a.type === 'cash'));
            const start = sum(cash, a => a.balance);
            // Everyday spending: last 60 days of non-fixed spending, per day.
            const from60 = addDays(today, -60);
            const everyday = -sum(m.txns.filter(t => t.date >= from60 && t.date < today && this._isSpend(t) && !FIXED.has(t.cat) && !t.billRef), t => t.amount) / 60;
            const useEveryday = m.prefs.fcEveryday !== false;
            const events = [];
            this._paydaysBetween(addDays(today, 1), end).forEach(d => events.push({ date: d, label: 'Paycheck', amount: m.prefs.pay.amount, kind: 'pay' }));
            this._recurringBetween(addDays(today, 1), end).filter(r => !r.paid && !(r.kind === 'bill' && r.ref.autopay === undefined && false)).forEach(r => events.push({ date: r.date, label: r.name, amount: -r.amount, kind: r.kind }));
            events.sort((a, b) => a.date.localeCompare(b.date));
            const labels = [], bal = [];
            let b = start, low = { v: start, d: today };
            for (let i = 0; i <= days; i++) {
                const d = addDays(today, i);
                if (i > 0) { events.filter(e => e.date === d).forEach(e => { b += e.amount; }); if (useEveryday) b -= everyday; }
                labels.push(parse(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
                bal.push(round2(b));
                if (b < low.v) low = { v: b, d };
            }
            return { start, cash, events, labels, bal, low, everyday, useEveryday, end: b };
        },

        // ── 2. Spending calendar & no-spend days ───────────────────
        _dailySpend(month) {
            const by = {};
            this._txIn(month).filter(t => this._isSpend(t)).forEach(t => { by[t.date] = (by[t.date] || 0) - t.amount; });
            return by;
        },
        _noSpend() {
            // Only count days after your first logged transaction.
            const first = this.money.txns.map(t => t.date).sort()[0];
            if (!first) return { month: 0, streak: 0, best: 0 };
            const spent = new Set(this.money.txns.filter(t => this._isSpend(t) && !FIXED.has(t.cat) && !t.billRef).map(t => t.date));
            const today = todayStr(), month = ym(today);
            let streak = 0, best = 0, run = 0, monthN = 0;
            for (let d = first; d <= today; d = addDays(d, 1)) {
                if (spent.has(d)) { run = 0; } else { run++; best = Math.max(best, run); if (ym(d) === month) monthN++; }
            }
            for (let d = today; d >= first; d = addDays(d, -1)) { if (spent.has(d)) break; streak++; }
            return { month: monthN, streak, best };
        },
        openSpendDay(d) {
            const list = this.money.txns.filter(t => t.date === d).sort((a, b) => a.amount - b.amount);
            this.lifeModal(fmtDay(d), list.length ? `<div class="divide-y divide-slate-200/60 dark:divide-slate-700/60">${list.map(t => this._txnRow(t, true)).join('')}</div><div class="text-sm text-slate-500 mt-3">Spent ${M(-sum(list.filter(t => this._isSpend(t)), t => t.amount))}</div>`
                : `<div class="text-center py-6"><div class="text-4xl mb-2">🌱</div><div class="font-bold">A no-spend day</div><p class="text-sm text-slate-500">Nothing logged on this day.</p></div>`);
        },

        _mv_cashflow() {
            const m = this.money, today = todayStr();
            const p = m.prefs.pay;
            const fc = this._forecast(45);
            const lowWarn = fc.low.v < (m.prefs.lowBalance || 0);
            const calMonth = this._calMonth || ym(today);
            const daily = this._dailySpend(calMonth);
            const vals = Object.values(daily).sort((a, b) => a - b);
            const q = k => vals.length ? vals[Math.min(vals.length - 1, Math.floor(k * vals.length))] : 0;
            const lvl = v => !v ? 0 : v <= q(.25) ? 1 : v <= q(.5) ? 2 : v <= q(.75) ? 3 : v <= q(.95) ? 4 : 5;
            const firstDow = parse(`${calMonth}-01`).getDay();
            const ns = this._noSpend();
            const monthTotal = sum(Object.values(daily));
            const cells = Array.from({ length: firstDow }, () => '<span></span>').concat(Array.from({ length: daysIn(calMonth) }, (_, i) => {
                const d = `${calMonth}-${pad(i + 1)}`, v = daily[d] || 0, L = lvl(v), future = d > today;
                return `<button onclick="app.openSpendDay('${d}')" ${future ? 'disabled' : ''} class="${d === today ? 'ring-2 ring-indigo-500' : ''} ${future ? 'opacity-40' : 'hover:ring-2 hover:ring-indigo-300'}" style="background:var(--vz-q${L});color:${L >= 4 ? '#fff' : 'inherit'}" data-vz-tip data-tip="${esc(fmtDay(d))}\n${v ? $m(v) + ' spent' : future ? '' : 'No spending 🌱'}"><span class="font-bold opacity-70">${i + 1}</span><span class="amt wd-amt">${v ? $0(v) : future ? '' : '🌱'}</span></button>`;
            })).join('');
            const upcoming = fc.events.slice(0, 14);
            let run = fc.start;
            return `
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                ${this._stat('Cash now', M0(fc.start), fc.cash.length ? `${fc.cash.length} checking / cash account${fc.cash.length > 1 ? 's' : ''}` : '<button onclick="app.openAccountModal()" class="text-indigo-500 font-bold">Add your checking account</button>')}
                ${this._stat('In 45 days', `<span class="${fc.end < 0 ? 'text-rose-500' : ''}">${M0(fc.end)}</span>`, `${fc.end >= fc.start ? '▲' : '▼'} ${M0(Math.abs(fc.end - fc.start))}`)}
                ${this._stat('Lowest point', `<span class="${lowWarn ? 'text-rose-500' : ''}">${M0(fc.low.v)}</span>`, fc.low.d === today ? 'today' : fmtDay(fc.low.d))}
                ${this._stat('Paychecks', p ? M0(this._payMonthly()) + '<span class="text-sm text-slate-400">/mo</span>' : '—', p ? `${PAY_FREQ[p.freq][0]} · next ${fmtDay(this._paydaysBetween(today, addDays(today, 40))[0] || p.next)}` : '<button onclick="app.openPaySchedule()" class="text-indigo-500 font-bold">Add your paycheck schedule</button>')}
            </div>
            ${lowWarn ? `<div class="glass p-4 rounded-2xl mb-6 ring-2 ring-rose-400/60 text-sm"><b class="text-rose-500">Heads up:</b> your cash is forecast to drop to ${M0(fc.low.v)} around ${fmtDay(fc.low.d)} — below your ${M0(m.prefs.lowBalance || 0)} alert. Consider moving a bill date, pausing a subscription or moving money from savings.</div>` : ''}
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 space-y-6">
                    ${this._card('Balance forecast · next 45 days', V().line(fc.labels, [{ name: 'Forecast balance', values: fc.bal }], { area: true, fit: true, target: m.prefs.lowBalance || 0, targetLabel: 'Low-balance alert', title: 'Cash-flow forecast' }) + `<label class="flex items-center gap-2 text-xs text-slate-500 mt-3"><input type="checkbox" ${fc.useEveryday ? 'checked' : ''} onchange="app.money.prefs.fcEveryday=this.checked;app._saveMoney('prefs');app.renderMoneyTab()" class="accent-indigo-500"> Include everyday spending (about ${M0(fc.everyday)}/day, from your last 60 days)</label>`, `<button onclick="app.openPaySchedule()" class="text-[11px] font-bold text-indigo-500 hover:underline">Paychecks →</button>`)}
                    ${this._card(`Spending calendar · ${monthName(calMonth)}`, `<div class="flex items-center justify-between mb-3"><div class="flex gap-1"><button onclick="app._calMonth='${addMonths(calMonth, -1)}';app.renderMoneyTab()" class="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700" aria-label="Previous month"><i data-lucide="chevron-left" class="w-4 h-4"></i></button><button onclick="app._calMonth='${addMonths(calMonth, 1)}';app.renderMoneyTab()" class="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700" aria-label="Next month"><i data-lucide="chevron-right" class="w-4 h-4"></i></button></div><span class="text-sm text-slate-500">Spent ${M(monthTotal)}</span></div>
                        <div class="mn-cal text-[10px] font-bold text-slate-400 mb-1">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => `<span class="text-center">${x}</span>`).join('')}</div><div class="mn-cal vz">${cells}</div>
                        <div class="vz-legend mt-3" style="align-items:center">🌱 no spending · Less ${[1, 2, 3, 4, 5].map(i => `<i style="background:var(--vz-q${i})"></i>`).join('')} More</div>`)}
                </div>
                <div class="space-y-6">
                    ${this._card('No-spend days', `<div class="grid grid-cols-3 gap-2 text-center"><div><div class="text-2xl font-black">${ns.month}</div><div class="text-[11px] text-slate-400">this month</div></div><div><div class="text-2xl font-black text-emerald-600">${ns.streak}</div><div class="text-[11px] text-slate-400">day streak</div></div><div><div class="text-2xl font-black">${ns.best}</div><div class="text-[11px] text-slate-400">best streak</div></div></div><p class="text-[11px] text-slate-400 mt-3">Bills and subscriptions don't break a streak — only everyday spending does.</p>`)}
                    ${this._card('Coming in & going out', upcoming.length ? upcoming.map(e => { run += e.amount; return `<div class="flex items-center gap-2 py-1.5 text-sm"><span class="w-14 text-[11px] font-bold text-slate-400">${parse(e.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span><span class="flex-1 truncate">${e.kind === 'pay' ? '💵 ' : ''}${esc(e.label)}</span><b class="tabular-nums ${e.amount > 0 ? 'text-emerald-600' : ''}">${e.amount > 0 ? '+' : ''}${M(e.amount)}</b></div>`; }).join('') + '<p class="text-[11px] text-slate-400 mt-2">Paydays, bills and subscriptions. Everyday spending is spread across each day in the chart.</p>' : '<p class="text-sm text-slate-400">Add your paychecks, bills and subscriptions to see what\'s coming.</p>')}
                </div>
            </div>`;
        },

        // ── 3. Split transactions ──────────────────────────────────
        openSplitTxn(id) {
            const t = this.money.txns.find(x => x.id === id);
            if (!t || t.amount >= 0) return;
            const total = -t.amount;
            const catOpts = sel => Object.keys(CATS()).filter(c => !CATS()[c].kind || c === 'Savings').map(c => `<option value="${c}" ${c === sel ? 'selected' : ''}>${CATS()[c].e} ${c}</option>`).join('');
            const row = (cat, amt) => `<div class="sp-row flex gap-2 mb-2"><select class="${this._inputCls} flex-1">${catOpts(cat)}</select><input type="number" step="0.01" min="0" value="${amt}" class="${this._inputCls} w-28 text-right"><button class="sp-x px-2 text-slate-400 hover:text-rose-500" aria-label="Remove line">✕</button></div>`;
            this.lifeModal(`✂️ Split ${esc(t.payee || 'transaction')}`, `
                <p class="text-sm text-slate-500 mb-3">Total ${M(total)} on ${fmtDay(t.date)}. Divide it between categories — the lines must add up.</p>
                <div id="sp-rows">${row(t.cat, (total / 2).toFixed(2))}${row('Shopping' === t.cat ? 'Groceries' : 'Shopping', (total - Math.round(total / 2 * 100) / 100).toFixed(2))}</div>
                <button id="sp-add" class="text-sm font-bold text-indigo-500 mb-3">+ Add a line</button>
                <div id="sp-left" class="text-sm font-bold mb-2"></div>
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="sp-go" class="${this._btnCls}">Split</button></div>`, w => {
                const rows = () => [...w.querySelectorAll('.sp-row')];
                const check = () => {
                    const s = round2(sum(rows(), r => parseFloat(r.querySelector('input').value) || 0));
                    const left = round2(total - s);
                    w.querySelector('#sp-left').innerHTML = left === 0 ? '<span class="text-emerald-600">✓ Adds up</span>' : `<span class="text-rose-500">${left > 0 ? $m(left) + ' left to assign' : $m(-left) + ' too much'}</span>`;
                    w.querySelector('#sp-go').disabled = left !== 0 || rows().length < 2;
                    w.querySelector('#sp-go').style.opacity = w.querySelector('#sp-go').disabled ? .5 : 1;
                };
                const bind = () => { rows().forEach(r => { r.querySelector('input').oninput = check; r.querySelector('.sp-x').onclick = () => { if (rows().length > 2) { r.remove(); check(); } }; }); check(); };
                w.querySelector('#sp-add').onclick = () => { const left = round2(total - sum(rows(), r => parseFloat(r.querySelector('input').value) || 0)); w.querySelector('#sp-rows').insertAdjacentHTML('beforeend', row('Other', Math.max(0, left).toFixed(2))); bind(); };
                bind();
                w.querySelector('#sp-go').onclick = () => {
                    const parts = rows().map(r => ({ cat: r.querySelector('select').value, amt: round2(parseFloat(r.querySelector('input').value) || 0) })).filter(x => x.amt > 0);
                    if (parts.length < 2) return;
                    const gid = 'sp' + uid();
                    const i = this.money.txns.indexOf(t);
                    // The account balance already includes the whole amount, so parts don't touch it again.
                    const kids = parts.map((x, k) => Object.assign({}, t, { id: uid(), amount: -x.amt, cat: x.cat, splitOf: gid, splitOrig: k === 0 ? { cat: t.cat, amount: t.amount, id: t.id } : undefined, note: [t.note, `Split ${k + 1}/${parts.length}`].filter(Boolean).join(' · ') }));
                    this.money.txns.splice(i, 1, ...kids);
                    this._saveMoney('txns'); this.closeLifeModal(); this._moneyChanged();
                    this.showToast(`Split into ${parts.length}`);
                };
            });
        },
        unsplitTxn(gid) {
            const kids = this.money.txns.filter(t => t.splitOf === gid);
            if (!kids.length) return;
            const head = kids.find(k => k.splitOrig) || kids[0];
            const merged = Object.assign({}, head, { id: head.splitOrig?.id || uid(), amount: round2(sum(kids, k => k.amount)), cat: head.splitOrig?.cat || head.cat, note: (head.note || '').replace(/(\s·\s)?Split \d+\/\d+$/, '') });
            delete merged.splitOf; delete merged.splitOrig;
            const i = this.money.txns.indexOf(kids[0]);
            this.money.txns = this.money.txns.filter(t => t.splitOf !== gid);
            this.money.txns.splice(Math.max(0, i), 0, merged);
            this._saveMoney('txns'); this.closeLifeModal(); this._moneyChanged();
            this.showToast('Merged back into one transaction');
        },

        // ── 4. Bulk edit ───────────────────────────────────────────
        txnSelectMode(on) { this._txnSelect = !!on; this._txnSel = new Set(); this.renderMoneyTab(); },
        txnToggleSel(id, on) { if (on) this._txnSel.add(id); else this._txnSel.delete(id); this._renderTxnList(); },
        txnSelectAll(on) { this._txnSel = new Set(on ? this._txnVisible || [] : []); this._renderTxnList(); },
        _bulkBar() {
            if (!this._txnSelect) return '';
            const n = this._txnSel.size, all = (this._txnVisible || []).length;
            const sel = 'bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-sm';
            return `<div class="mn-bulk glass rounded-xl p-3 mb-3 flex flex-wrap items-center gap-2 ring-2 ring-indigo-400/60">
                <label class="flex items-center gap-2 text-sm font-bold"><input type="checkbox" ${n && n === all ? 'checked' : ''} onchange="app.txnSelectAll(this.checked)" class="w-5 h-5 accent-indigo-600"> ${n} selected</label>
                <span class="flex-1"></span>
                <select ${n ? '' : 'disabled'} onchange="if(this.value)app.bulkTxn('cat', this.value)" class="${sel}"><option value="">Move to category…</option>${Object.keys(CATS()).map(c => `<option value="${c}">${CATS()[c].e} ${c}</option>`).join('')}</select>
                <button ${n ? '' : 'disabled'} onclick="const t=prompt('Add a tag to ${n} transaction(s)');if(t)app.bulkTxn('tag', t)" class="${sel} font-bold">#️⃣ Tag</button>
                <button ${n ? '' : 'disabled'} onclick="app.bulkTxn('exclude')" class="${sel} font-bold">🙈 Leave out</button>
                <button ${n ? '' : 'disabled'} onclick="app.bulkTxn('include')" class="${sel} font-bold">👁 Include</button>
                <button ${n ? '' : 'disabled'} onclick="app.bulkTxn('delete')" class="${sel} font-bold text-rose-500">🗑 Delete</button>
                <button onclick="app.txnSelectMode(false)" class="${sel} font-bold">Done</button>
            </div>`;
        },
        bulkTxn(action, value) {
            const ids = this._txnSel;
            if (!ids.size) return;
            const before = JSON.parse(JSON.stringify(this.money.txns));
            const accts = JSON.parse(JSON.stringify(this.money.accounts));
            const list = this.money.txns.filter(t => ids.has(t.id));
            if (action === 'cat') list.forEach(t => { t.cat = value; });
            if (action === 'tag') { const tag = String(value).trim().replace(/^#/, ''); list.forEach(t => { t.tags = [...new Set([...(t.tags || []), tag])]; }); }
            if (action === 'exclude') list.forEach(t => { t.excluded = true; });
            if (action === 'include') list.forEach(t => { t.excluded = false; });
            if (action === 'delete') {
                if (!confirm(`Delete ${list.length} transaction${list.length > 1 ? 's' : ''}?`)) return;
                list.forEach(t => { if (t.acct) this._adjustAcct(t.acct, -t.amount); });
                this.money.txns = this.money.txns.filter(t => !ids.has(t.id));
                this._txnSel = new Set();
            }
            this._saveMoney('txns');
            this._moneyChanged();
            const words = { cat: `Moved ${list.length} to ${value}`, tag: `Tagged ${list.length}`, exclude: `${list.length} left out of reports`, include: `${list.length} back in reports`, delete: `Deleted ${list.length}` };
            const undo = () => { this.money.txns = before; this.money.accounts = accts; this._saveMoney('txns', 'accounts'); this._snapNetWorth(); this._moneyChanged(); };
            if (this.offerUndo) this.offerUndo(words[action], undo); else this.showToast(words[action]);
        },

        // ── 6. Monthly statement ───────────────────────────────────
        openStatement() {
            const months = [...new Set(this.money.txns.map(t => ym(t.date)))].sort().reverse();
            if (!months.length) return this.showToast('Log or import some transactions first');
            this.lifeModal('🧾 Monthly statement', `
                <p class="text-sm text-slate-500 mb-3">A clean report you can print or save as a PDF — handy for a partner, an accountant or your own records.</p>
                ${this._field('Month', `<select id="stm-m" class="${this._inputCls}">${months.map(m => `<option value="${m}">${monthName(m)}</option>`).join('')}</select>`)}
                <label class="flex items-center gap-2 mb-2 text-sm"><input id="stm-all" type="checkbox" checked class="w-4 h-4 accent-indigo-500"> Include every transaction</label>
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="stm-go" class="${this._btnCls}">Open statement</button></div>`, w => {
                w.querySelector('#stm-go').onclick = () => { const m = w.querySelector('#stm-m').value, all = w.querySelector('#stm-all').checked; this.closeLifeModal(); this._printStatement(m, all); };
            });
        },
        _printStatement(month, all) {
            const C = CATS();
            const tx = this._txIn(month).filter(t => !t.excluded).sort((a, b) => a.date.localeCompare(b.date));
            const income = this._incomeIn(month), spent = this._spentIn(month);
            const prev = addMonths(month, -1), prevSpent = this._spentIn(prev);
            const byCat = {}, byMerch = {};
            tx.filter(t => this._isSpend(t)).forEach(t => { byCat[t.cat] = (byCat[t.cat] || 0) - t.amount; const k = (t.payee || '—').trim(); byMerch[k] = (byMerch[k] || 0) - t.amount; });
            const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
            const maxCat = cats[0]?.[1] || 1;
            const bills = this._recurringBetween(`${month}-01`, `${month}-${pad(daysIn(month))}`);
            const big = tx.filter(t => this._isSpend(t)).sort((a, b) => a.amount - b.amount).slice(0, 5);
            const subs = this.money.subs.filter(s => s.status !== 'cancelled');
            const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
            const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Statement — ${e(monthName(month))}</title><style>
                body{font:13px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#111;margin:36px;max-width:900px}
                h1{font-size:24px;margin:0}h2{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#555;margin:28px 0 8px;border-bottom:1px solid #ddd;padding-bottom:4px}
                .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px}.kpi{border:1px solid #e5e7eb;border-radius:10px;padding:10px}.kpi b{display:block;font-size:18px}.kpi span{font-size:11px;color:#666}
                table{width:100%;border-collapse:collapse}td,th{padding:5px 4px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}th{font-size:10px;text-transform:uppercase;color:#666;letter-spacing:.06em}.n{text-align:right;white-space:nowrap}
                .bar{height:7px;background:#2563eb;border-radius:4px}.over{color:#b91c1c;font-weight:700}.muted{color:#777}.pos{color:#047857}
                @media print{button{display:none}body{margin:18mm}}
            </style></head><body>
                <button onclick="print()" style="float:right;padding:8px 14px;border-radius:8px;border:0;background:#4f46e5;color:#fff;font-weight:700;cursor:pointer">Print / Save as PDF</button>
                <h1>Money statement — ${e(monthName(month))}</h1><div class="muted">Made with WebDesks on ${new Date().toLocaleDateString(undefined, { dateStyle: 'long' })} · amounts in ${e(F().cur())}</div>
                <div class="kpis"><div class="kpi"><span>Income</span><b class="pos">${e($m(income))}</b></div><div class="kpi"><span>Spending</span><b>${e($m(spent))}</b><span>${prevSpent ? (spent >= prevSpent ? '▲ ' : '▼ ') + e($m(Math.abs(spent - prevSpent))) + ' vs ' + e(monthName(prev, false)) : ''}</span></div><div class="kpi"><span>Net</span><b class="${income - spent < 0 ? 'over' : 'pos'}">${e($m(income - spent))}</b></div><div class="kpi"><span>Savings rate</span><b>${income ? Math.round((income - spent) / income * 100) + '%' : '—'}</b></div></div>
                <h2>Spending by category</h2><table><tr><th>Category</th><th style="width:40%"></th><th class="n">Spent</th><th class="n">Budget</th><th class="n">Share</th></tr>${cats.map(([c, v]) => { const b = this._budgetFor(c, month); return `<tr><td>${C[c]?.e || ''} ${e(c)}</td><td><div class="bar" style="width:${(v / maxCat * 100).toFixed(1)}%"></div></td><td class="n">${e($m(v))}</td><td class="n ${b && v > b ? 'over' : 'muted'}">${b ? e($m(b)) : '—'}</td><td class="n">${spent ? Math.round(v / spent * 100) : 0}%</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">No spending.</td></tr>'}</table>
                <h2>Top merchants</h2><table>${Object.entries(byMerch).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `<tr><td>${e(k)}</td><td class="n">${e($m(v))}</td></tr>`).join('')}</table>
                <h2>Bills & subscriptions due this month</h2><table><tr><th>Date</th><th>Name</th><th>Type</th><th class="n">Amount</th></tr>${bills.map(r => `<tr><td>${e(fmtDay(r.date))}</td><td>${e(r.name)}</td><td class="muted">${r.kind === 'bill' ? (r.paid ? 'bill · paid' : 'bill') : 'subscription'}</td><td class="n">${e($m(r.amount))}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">None.</td></tr>'}</table>
                <h2>Active subscriptions</h2><div>${subs.length ? subs.map(s => `${e(s.name)} (${e($m(s.amount))} ${e(s.freq)})`).join(' · ') : '<span class="muted">None tracked.</span>'}</div>
                <h2>Largest purchases</h2><table>${big.map(t => `<tr><td>${e(fmtDay(t.date))}</td><td>${e(t.payee)}</td><td class="muted">${e(t.cat)}</td><td class="n">${e($m(-t.amount))}</td></tr>`).join('')}</table>
                ${all ? `<h2>All transactions (${tx.length})</h2><table><tr><th>Date</th><th>Description</th><th>Category</th><th class="n">Amount</th></tr>${tx.map(t => `<tr><td>${e(t.date)}</td><td>${e(t.payee)}${t.note ? ` <span class="muted">— ${e(t.note)}</span>` : ''}</td><td class="muted">${e(t.cat)}</td><td class="n ${t.amount > 0 ? 'pos' : ''}">${e($m(t.amount))}</td></tr>`).join('')}</table>` : ''}
            </body></html>`;
            const w = window.open('', '_blank');
            if (!w) return this.showToast('Allow pop-ups to open the statement');
            w.document.write(html);
            w.document.close();
        }
    });

    // ── 5. Currency everywhere: chart axes and tooltips follow Money's choice ──
    const applyCurrency = () => {
        const V = window.WDViz;
        if (!V || !V.setFormat) return;
        V.setFormat(n => { try { return (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: F().cur(), maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 2 }); } catch (e) { return String(n); } });
        V.setSymbol?.((0).toLocaleString(undefined, { style: 'currency', currency: F().cur(), maximumFractionDigits: 0 }).replace(/[\d\s., ]/g, '') || '$');
    };
    applyCurrency();
    if (window.WDViz) window.WDViz.refreshCurrency = () => { applyCurrency(); app._moneyChanged?.(); app.renderGroceries?.(); };

    // Palette: remove sample data, statements, paychecks.
    const base = app.initLife;
    app.initLife = function (...a) {
        base.apply(this, a);
        if (this.paletteActions && !this._mpPal) {
            this._mpPal = true;
            this.paletteActions.push(
                { id: 'act-remove-sample', label: 'Remove Money sample data', icon: 'trash-2', keywords: 'sample demo data remove clear delete example', run: () => { if (app._hasMoneyDemo()) app.clearMoneyDemo(); else app.showToast('No sample data loaded'); } },
                { id: 'act-statement', label: 'Monthly money statement (print / PDF)', icon: 'file-text', keywords: 'statement report monthly pdf print money', run: () => app.openStatement() },
                { id: 'act-paycheck', label: 'Set up paychecks & cash-flow forecast', icon: 'banknote', keywords: 'paycheck payday salary income forecast cash flow', run: () => { app.setMoneyView('cashflow'); app.openPaySchedule(); } }
            );
        }
    };
})();
