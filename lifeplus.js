// ═══════════════════════════════════════════════════════════════
// LIFE PLUS — wires Money, Groceries and Self Care into the planner,
// plus five comforts that make the whole thing easier to live in:
//
//   1. Smart capture (press Q; also linked from Quick capture): type anything and it
//      goes to the right place — “$12 lunch” → Money, “milk, eggs” →
//      Groceries (with “buy”/“get”), “took vitamin d” → Self Care,
//      everything else → a task (with smart dates).
//   2. Today at a glance: the morning check-in gains one row with
//      safe-to-spend, doses due now, the grocery list, refills and
//      check-ups — tap any to jump there.
//   3. Smart nudges: the existing reminder system also fires for
//      dose times, low supply, check-ups due, free trials ending,
//      subscription renewals and going over a budget.
//   4. Weekly life review: one screen for the last 7 days — money in
//      and out, top categories, groceries, meds taken, routines and
//      chores — with a copyable summary.
//   5. Privacy mode (Shift+H or the eye button): blurs every amount
//      and money chart, for screen sharing or working in public.
// ═══════════════════════════════════════════════════════════════
(() => {
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
    const todayStr = () => ymd(new Date());
    const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
    const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
    const load = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch (e) { return fb; } };
    const esc = s => app.escapeHtml(String(s ?? ''));
    const $m = n => app.moneyFmt ? app.moneyFmt.$m(n) : (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
    const $0 = n => app.moneyFmt ? app.moneyFmt.$0(n) : (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
    const sum = (a, f = x => x) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);

    const css = `
    body.wd-private .wd-amt,body.wd-private #money-root .vz svg,body.wd-private #money-root .vz-legend b,body.wd-private #money-root .tabular-nums,body.wd-private #groceries-root .vz svg,body.wd-private .lp-glance .wd-amt{filter:blur(7px);transition:filter .15s}
    body.wd-private .wd-amt:hover{filter:none}
    .lp-glance{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.75rem}
    .lp-glance button{text-align:left}
    .lp-qc-route{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em}
    `;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

    const orig = {
        initLife: app.initLife, onLifeTab: app.onLifeTab, lifeRefresh: app.lifeRefresh, renderToday: app.renderToday,
        exportLife: app.exportLife, _reminderDue: app._reminderDue
    };

    Object.assign(app, {
        initLife() {
            try { this.initMoney(); } catch (e) { console.warn('money', e); }
            try { this.initGroceries(); } catch (e) { console.warn('groceries', e); }
            try { this.initCare(); } catch (e) { console.warn('selfcare', e); }
            orig.initLife.call(this);
            if (localStorage.getItem('webdesks-privacy') === '1') document.body.classList.add('wd-private');
            this._qcButton();
            this._lpPalette();
            if (['money', 'groceries', 'selfcare'].includes(this.currentTab)) this.onLifeTab(this.currentTab);
        },
        onLifeTab(tabId) {
            orig.onLifeTab.call(this, tabId);
            if (tabId === 'money') this.renderMoneyTab();
            if (tabId === 'groceries') this.renderGroceries();
            if (tabId === 'selfcare') this.renderCare();
        },
        lifeRefresh() {
            orig.lifeRefresh.call(this);
            if (this.currentTab === 'money' && this.money) this.renderMoneyTab();
            if (this.currentTab === 'selfcare' && this.care) this.renderCare();
        },
        exportLife() {
            // Same backup file, now with every Money / Groceries / Self Care store.
            const data = {};
            ['wd_tasks', 'wd_cal_events', 'wd_bills', 'wd_chores', 'wd_chore_prefs', 'wd_pages', 'wd_checkins', 'wd_mood_history', 'wd_rescues', 'wd_grocery',
                'wd_money_txns', 'wd_money_accounts', 'wd_money_budgets', 'wd_money_rules', 'wd_money_goals', 'wd_money_subs', 'wd_money_credit', 'wd_money_nw', 'wd_money_prefs',
                'wd_care_items', 'wd_care_log', 'wd_care_routines', 'wd_care_appts', 'wd_care_prefs'].forEach(k => { data[k] = load(k, null); });
            const blob = new Blob([JSON.stringify({ app: 'webdesks-life', version: 2, exported: new Date().toISOString(), data }, null, 2)], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `webdesks-planner-backup-${todayStr()}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            this.showToast('Backup downloaded');
        },
        addQuickTask(text, date = '', time = '') {
            this.tasks.push({ text, time, date, done: false, id: this._taskId() });
            this.renderTasks();
        },

        // ── 5. Privacy mode ─────────────────────────────────────────
        toggleHideAmounts(force) {
            const on = force ?? !document.body.classList.contains('wd-private');
            document.body.classList.toggle('wd-private', on);
            localStorage.setItem('webdesks-privacy', on ? '1' : '0');
            this.showToast(on ? '🙈 Amounts hidden — hover one to peek' : '👀 Amounts visible');
            if (this.currentTab === 'money') this.renderMoneyTab();
        },

        // ── 1. Quick capture ───────────────────────────────────────
        _qcButton() {
            if (this._qcKeys) return;
            this._qcKeys = true;
            document.addEventListener('keydown', e => {
                const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
                if (typing || e.metaKey || e.ctrlKey || e.altKey || this._cmdkOpen) return;
                if ((e.key === 'q' || e.key === 'Q') && !e.shiftKey) { if (document.querySelector('#life-modal.flex')) return; e.preventDefault(); this.openSmartCapture(); }
                if (e.key === 'H' && e.shiftKey) { e.preventDefault(); this.toggleHideAmounts(); }
            });
            // The existing Quick capture (N / + button) links here for money, groceries and meds.
            const base = this.openQuickCapture;
            if (base && !base._lp) {
                this.openQuickCapture = function (...a) {
                    base.apply(this, a);
                    const wrap = document.getElementById('life-modal');
                    const save = wrap && wrap.querySelector('#qc-save');
                    if (save && !wrap.querySelector('.lp-smart-link')) save.parentElement.insertAdjacentHTML('afterend', `<button class="lp-smart-link mt-3 w-full text-left text-xs font-bold text-indigo-500 hover:underline" onclick="app.openSmartCapture(document.getElementById('qc-text')?.value||'')">⚡ Spending, groceries or meds? Try Smart capture (Q) →</button>`);
                };
                this.openQuickCapture._lp = true;
            }
        },
        // Decide where a line of text belongs.
        _qcRoute(raw) {
            const s = raw.trim();
            const low = s.toLowerCase();
            // Money: "$12 lunch", "12.50 coffee", "spent 40 on gas", "got paid 2000", "+500 refund"
            let m = low.match(/^(spent|paid|bought|got paid|earned|received|income|refund)?\s*([+-]?)\s*\$\s?(\d+(?:\.\d{1,2})?)\s*(?:on|for|at)?\s*(.*)$/) || low.match(/^(spent|paid|got paid|earned|received)\s+(\+?)(\d+(?:\.\d{1,2})?)\s*(?:on|for|at)?\s*(.*)$/) || low.match(/^()([+-]?)(\d+(?:\.\d{1,2})?)\s+(?:on|for|at)?\s*([a-z].*)$/);
            if (m && this.money) {
                const amt = parseFloat(m[3]);
                const income = m[2] === '+' || /got paid|earned|received|income|refund/.test(m[1] || '') || /\b(paycheck|salary|refund|payroll)\b/.test(m[4]);
                const payee = (raw.trim().slice(raw.trim().length - m[4].length) || m[4]).trim() || (income ? 'Income' : 'Spending');
                const cat = this._guessCat(payee, income ? 1 : -1);
                return { kind: 'money', icon: income ? '💰' : '💸', label: `${income ? 'Income' : 'Spending'} · ${$m(amt)} · ${payee} → ${cat}`, run: () => { this.addTxn({ payee: payee.charAt(0).toUpperCase() + payee.slice(1), amount: income ? amt : -amt, cat }); return `${income ? 'Income' : 'Spending'} logged: ${$m(amt)} (${cat})`; } };
            }
            // Self care: "took vitamin d", "took my meds", "took 2 ibuprofen"
            m = low.match(/^(?:took|taken|had|used)\s+(?:my\s+)?(?:\d+\s+)?(.+)$/);
            if (m && this.care) {
                const q = m[1].replace(/\b(pill|pills|tablet|tablets|meds|medication|vitamins?)$/, '').trim();
                const today = todayStr(), log = this.care.log[today] || {};
                const due = this._careDue(today).filter(d => d.item && !log[d.key]);
                if (/^(my )?(meds|medication|pills|vitamins|morning meds|night meds|evening meds)?$/.test(m[1]) || !q) {
                    const slotWord = /morning/.test(low) ? 'morning' : /night|bed/.test(low) ? 'bedtime' : /evening/.test(low) ? 'evening' : null;
                    const list = due.filter(d => d.item.kind !== 'skincare' && (!slotWord || d.slot === slotWord));
                    if (list.length) return { kind: 'care', icon: '💊', label: `Mark ${list.length} dose${list.length > 1 ? 's' : ''} taken: ${list.map(d => d.item.name).join(', ')}`, run: () => { list.forEach(d => this.careMark(d.key, 'took')); return `${list.length} dose${list.length > 1 ? 's' : ''} logged`; } };
                }
                const it = this.care.items.find(i => i.name.toLowerCase().includes(q) || q.includes(i.name.toLowerCase()));
                if (it) {
                    if (it.sched === 'prn') return { kind: 'care', icon: '💊', label: `Log a dose of ${it.name}`, run: () => { this.carePRN(it.id); return null; } };
                    const d = due.find(x => x.item.id === it.id);
                    if (d) return { kind: 'care', icon: '💊', label: `Mark ${it.name} (${d.slot}) taken`, run: () => { this.careMark(d.key, 'took'); return `${it.name} logged`; } };
                    return { kind: 'care', icon: '✅', label: `${it.name} is already logged for today`, run: () => { this.setCareView('today'); return null; } };
                }
            }
            // Groceries: "buy milk, eggs", "get bananas", "grocery: rice", "need coffee"
            m = s.match(/^(?:buy|get|grab|pick up|need|groceries?|shopping|add to list)\s*:?\s+(.+)$/i);
            if (m && this.groc) {
                const items = m[1].split(/,|;/).map(x => x.trim()).filter(Boolean);
                return { kind: 'grocery', icon: '🛒', label: `Add to ${this._gList().name}: ${items.join(', ')}`, run: () => { const a = this.groceryAdd(m[1]); return `Added ${a.length} to ${this._gList().name}`; } };
            }
            // Water
            if (/^(water|drank water|glass of water|\+1 water)$/i.test(s) && this.care) return { kind: 'care', icon: '💧', label: 'Log a glass of water', run: () => { const n = (this.care.log[todayStr()]?._water?.n || 0) + 1; this.careWater(n); return `💧 ${n} glass${n > 1 ? 'es' : ''} today`; } };
            // Everything else → task
            return { kind: 'task', icon: '✅', label: `New task: ${s}`, run: async () => {
                let date = '', time = '', title = s;
                if (this.smartParse) { const p = await this.smartParse(s); if (p.date) { date = p.date; time = p.time; title = p.title; } }
                this.addQuickTask(title, date, time);
                return date ? `Task added for ${date === todayStr() ? 'today' : parse(date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}` : 'Task added to your inbox';
            } };
        },
        openSmartCapture(initial = '') {
            const examples = ['$14 lunch at Chipotle', 'got paid 2350', 'buy milk, eggs, coffee', 'took vitamin d', 'took my morning meds', 'water', 'call dentist friday 10am'];
            this.lifeModal('⚡ Smart capture', `
                <input id="qc-in" class="${this._inputCls} text-lg" placeholder="Type anything…" autocomplete="off" value="${esc(initial)}">
                <div id="qc-route" class="mt-3 min-h-[3rem] glass rounded-xl p-3 text-sm text-slate-500">It goes to the right place — money, groceries, meds or tasks.</div>
                <div class="flex flex-wrap gap-1.5 mt-3">${examples.map(x => `<button data-ex="${esc(x)}" class="text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/40">${esc(x)}</button>`).join('')}</div>
                <div class="flex justify-between items-center gap-2 mt-4"><span class="text-[11px] text-slate-400">Enter to save · Q opens this anywhere · N for notes & brain dumps</span><button id="qc-go" class="${this._btnCls}">Save</button></div>`, w => {
                const inp = w.querySelector('#qc-in'), out = w.querySelector('#qc-route');
                const colors = { money: 'text-emerald-600', grocery: 'text-teal-600', care: 'text-pink-600', task: 'text-indigo-600' };
                const names = { money: 'Money', grocery: 'Groceries', care: 'Self Care', task: 'Tasks' };
                const show = () => { const v = inp.value.trim(); if (!v) { out.innerHTML = 'It goes to the right place — money, groceries, meds or tasks.'; return; } const r = this._qcRoute(v); out.innerHTML = `<div class="lp-qc-route ${colors[r.kind]}">→ ${names[r.kind]}</div><div class="text-slate-700 dark:text-slate-200 font-medium mt-0.5">${r.icon} ${esc(r.label)}</div>`; };
                const go = async () => {
                    const v = inp.value.trim();
                    if (!v) return;
                    const r = this._qcRoute(v);
                    const msg = await r.run();
                    this.closeLifeModal();
                    if (msg) this.showToast(msg);
                };
                inp.oninput = show;
                inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
                w.querySelector('#qc-go').onclick = go;
                w.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { inp.value = b.dataset.ex; show(); inp.focus(); });
                if (initial) show();
            });
        },

        // ── 2. Today at a glance ───────────────────────────────────
        renderToday(...a) {
            const r = orig.renderToday.apply(this, a);
            try { this._lpGlance(); } catch (e) { console.warn('glance', e); }
            return r;
        },
        _lpGlance() {
            const root = document.getElementById('today-root');
            if (!root || !this.money || !this.care || !this.groc) return;
            const anchor = root.querySelector('button[onclick="app.switchTab(\'chores\')"]')?.closest('.grid');
            if (!anchor) return;
            root.querySelector('.lp-glance-wrap')?.remove();
            const today = todayStr();
            const tiles = [];
            const hasMoney = this.money.txns.length || this.money.prefs.income;
            if (hasMoney) { const s = this._safeToSpend(); tiles.push(['money', 'overview', '💸', 'Safe to spend', `<span class="wd-amt ${s.left < 0 ? 'text-rose-500' : ''}">${$0(s.left)}</span>`, `${$0(Math.max(0, s.perDay))}/day`]); }
            else tiles.push(['money', 'overview', '💸', 'Money', 'Set up', 'budgets & subscriptions']);
            const p = this._careProgress(today);
            if (this.care.items.length || this.care.routines.length) {
                const nowHM = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
                const log = this._logFor(today);
                const dueNow = this._careDue(today).filter(d => d.item && d.item.kind !== 'skincare' && !log[d.key] && (this.care.prefs.slots[d.slot] || '00:00') <= nowHM).length;
                tiles.push(['selfcare', 'today', '💊', 'Self care', `${p.done}/${p.due}`, dueNow ? `<span class="text-pink-600 font-bold">${dueNow} dose${dueNow > 1 ? 's' : ''} due now</span>` : 'nothing due right now']);
            } else tiles.push(['selfcare', 'today', '💊', 'Self care', 'Set up', 'meds, vitamins, skincare']);
            const gl = this._gList(), left = gl.items.filter(x => !x.done).length;
            const ws = this._weekStart(0), tonight = this._mealLabel(this.groc.meals[today]);
            tiles.push(['groceries', '', '🛒', 'Groceries', left ? `${left} item${left > 1 ? 's' : ''}` : 'List empty', tonight ? `Dinner: ${esc(tonight)}` : 'tap to plan dinner']);
            const alerts = this._careAlerts().length;
            const subsSoon = this.money.subs.filter(s => s.status !== 'cancelled' && s.next && diffDays(today, s.next) >= 0 && diffDays(today, s.next) <= 3);
            if (alerts || subsSoon.length) tiles.push([alerts ? 'selfcare' : 'money', alerts ? 'today' : 'recurring', '🔔', 'Heads up', `${alerts + subsSoon.length}`, [alerts ? `${alerts} care alert${alerts > 1 ? 's' : ''}` : '', subsSoon.length ? `${subsSoon[0].name} renews ${diffDays(today, subsSoon[0].next) === 0 ? 'today' : 'soon'}` : ''].filter(Boolean).join(' · ')]);
            const wrap = document.createElement('div');
            wrap.className = 'lp-glance-wrap';
            wrap.innerHTML = `<div class="flex items-center justify-between mb-2"><div class="text-xs font-bold uppercase tracking-widest text-slate-400">Life at a glance</div><button onclick="app.openWeeklyReview()" class="text-[11px] font-bold text-indigo-500 hover:underline">Weekly review →</button></div><div class="lp-glance">${tiles.map(([tab, view, icon, label, big, sub]) => `<button onclick="${tab === 'money' ? `app.setMoneyView('${view}')` : tab === 'selfcare' ? `app.setCareView('${view}')` : `app.switchTab('${tab}')`}" class="glass p-4 rounded-2xl hover:ring-2 hover:ring-indigo-400 transition"><div class="text-[11px] font-bold uppercase tracking-widest text-slate-400">${icon} ${label}</div><div class="text-xl font-black mt-1 tabular-nums">${big}</div><div class="text-[11px] text-slate-500 truncate">${sub}</div></button>`).join('')}</div>`;
            anchor.before(wrap);
        },

        // ── 3. Smart nudges ────────────────────────────────────────
        _reminderDue() {
            const due = orig._reminderDue ? orig._reminderDue.call(this) : [];
            try {
                const prefs = this._reminderPrefs ? this._reminderPrefs() : {};
                const now = new Date(), today = todayStr();
                const at = t => new Date(`${today}T${t}`).getTime();
                if (this.care && prefs.care !== false) {
                    const log = this._logFor(today);
                    const bySlot = {};
                    this._careDue(today).filter(d => d.item && !log[d.key]).forEach(d => (bySlot[d.slot] = bySlot[d.slot] || []).push(d));
                    Object.entries(bySlot).forEach(([slot, list]) => {
                        const t = at(this.care.prefs.slots[slot] || '08:00');
                        if (now >= t && now - t < 3 * 3600000) {
                            const meds = list.filter(d => d.item.kind !== 'skincare');
                            const skin = list.filter(d => d.item.kind === 'skincare');
                            due.push({ key: `care-${slot}-${today}`, title: `${meds.length ? '💊' : '🧴'} ${slot.charAt(0).toUpperCase() + slot.slice(1)}: ${list.length} to do`, body: [...meds, ...skin].slice(0, 4).map(d => d.item.name + (d.item.dose ? ` ${d.item.dose}` : '')).join(', '), tab: 'selfcare', private: true });
                        }
                    });
                    if (now.getHours() >= 10 && now.getHours() < 20) {
                        this._careAlerts().filter(a => a.tone === 'bad' || /left|refill/.test(a.text)).slice(0, 3).forEach(a => due.push({ key: `care-alert-${a.text.slice(0, 40)}-${today}`, title: `${a.icon} ${a.text}`, body: 'Self Care', tab: 'selfcare', private: true }));
                    }
                }
                if (this.money && prefs.bills !== false && now.getHours() >= 9 && now.getHours() < 21) {
                    const tomorrow = addDays(today, 1);
                    this.money.subs.filter(s => s.status !== 'cancelled' && (s.next === today || s.next === tomorrow)).forEach(s => {
                        due.push({ key: `sub-${s.id}-${s.next}`, title: `${s.trial ? '🆓 Free trial ends' : s.status === 'cancel' ? '✂️ Cancel before it renews:' : '🔁 Renews'} ${s.next === today ? 'today' : 'tomorrow'}: ${s.name}`, body: `${$m(s.amount)}${s.status === 'cancel' || s.trial ? ' — cancel now if you don’t want it' : ''}`, tab: 'money' });
                    });
                    const month = today.slice(0, 7);
                    Object.keys(this.money.budgets).forEach(c => {
                        const lim = this._budgetFor(c, month), sp = this._spentIn(month, c);
                        if (lim && sp > lim) due.push({ key: `budget-${c}-${month}`, title: `🚨 Over your ${c} budget`, body: `${$0(sp)} of ${$0(lim)} this month`, tab: 'money' });
                    });
                }
            } catch (e) { console.warn('nudges', e); }
            return due;
        },

        // ── 4. Weekly life review ──────────────────────────────────
        openWeeklyReview() {
            const today = todayStr(), from = addDays(today, -6);
            const inRange = d => d >= from && d <= today;
            const V = window.WDViz;
            // Money
            const tx = this.money ? this.money.txns.filter(t => inRange(t.date)) : [];
            const spent = -sum(tx.filter(t => this._isSpend(t)), t => t.amount), income = sum(tx.filter(t => this._isIncome(t)), t => t.amount);
            const prevTx = this.money ? this.money.txns.filter(t => t.date >= addDays(from, -7) && t.date < from) : [];
            const prevSpent = -sum(prevTx.filter(t => this._isSpend(t)), t => t.amount);
            const byCat = {};
            tx.filter(t => this._isSpend(t)).forEach(t => { byCat[t.cat] = (byCat[t.cat] || 0) - t.amount; });
            const topCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 4);
            const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
            const daily = days.map(d => Math.round(-sum(tx.filter(t => t.date === d && this._isSpend(t)), t => t.amount) * 100) / 100);
            // Groceries
            const trips = this.groc ? this.groc.trips.filter(t => inRange(t.d)) : [];
            // Self care
            let due = 0, done = 0, meds = 0, medsDone = 0;
            const careDaily = days.map(d => { const p = this.care ? this._careProgress(d) : { due: 0, done: 0, meds: 0, medsDone: 0 }; due += p.due; done += p.done; meds += p.meds; medsDone += p.medsDone; return p.due ? Math.round(p.done / p.due * 100) : null; });
            // Chores & tasks
            const tasksDone = (this.tasks || []).filter(t => t.done && t.date && inRange(t.date)).length;
            const choresDone = (this.chores || []).reduce((n, c) => n + (c.history || []).filter(d => inRange(String(d).slice(0, 10))).length, 0);
            const moods = load('wd_mood_history', []).filter(x => { const d = new Date(x.date); return !isNaN(d) && inRange(ymd(d)); });
            const avgMood = moods.length ? sum(moods, x => x.mood) / moods.length : null;
            const saved = income - spent;
            const wins = [];
            if (meds && medsDone === meds) wins.push('Took every dose this week 💊');
            if (prevSpent && spent < prevSpent) wins.push(`Spent ${$0(prevSpent - spent)} less than last week`);
            if (saved > 0) wins.push(`Kept ${$0(saved)} of what came in`);
            if (tasksDone >= 5) wins.push(`Finished ${tasksDone} tasks`);
            if (trips.length) wins.push(`Did ${trips.length} grocery run${trips.length > 1 ? 's' : ''}`);
            const summary = [
                `Week of ${parse(from).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${parse(today).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
                `Spent ${$m(spent)}${prevSpent ? ` (${spent >= prevSpent ? '+' : '−'}${$0(Math.abs(spent - prevSpent))} vs last week)` : ''} · Income ${$m(income)}`,
                topCats.length ? `Top: ${topCats.map(([c, v]) => `${c} ${$0(v)}`).join(', ')}` : '',
                trips.length ? `Groceries: ${trips.length} trip(s), ${$m(sum(trips, t => t.total))}` : '',
                due ? `Self care: ${Math.round(done / due * 100)}% done · meds ${medsDone}/${meds}` : '',
                `Tasks done: ${tasksDone}`,
                avgMood ? `Average mood: ${avgMood.toFixed(1)} / 5` : '',
                wins.length ? `Wins: ${wins.join('; ')}` : ''
            ].filter(Boolean).join('\n');
            this.lifeModal('📋 Your week', `
                <div class="text-sm text-slate-500 -mt-2 mb-4">${parse(from).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} → today</div>
                ${wins.length ? `<div class="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-900/30 mb-4"><div class="text-xs font-bold uppercase tracking-widest text-emerald-600 mb-1">Wins</div>${wins.map(w => `<div class="text-sm font-medium">✓ ${esc(w)}</div>`).join('')}</div>` : ''}
                <div class="grid grid-cols-3 gap-2 mb-4">
                    <div class="glass p-3 rounded-xl"><div class="text-[10px] font-bold uppercase text-slate-400">Spent</div><div class="font-black wd-amt">${$0(spent)}</div><div class="text-[10px] text-slate-400">${prevSpent ? `${spent >= prevSpent ? '▲' : '▼'} ${$0(Math.abs(spent - prevSpent))}` : '&nbsp;'}</div></div>
                    <div class="glass p-3 rounded-xl"><div class="text-[10px] font-bold uppercase text-slate-400">Self care</div><div class="font-black">${due ? Math.round(done / due * 100) + '%' : '—'}</div><div class="text-[10px] text-slate-400">${meds ? `${medsDone}/${meds} doses` : '&nbsp;'}</div></div>
                    <div class="glass p-3 rounded-xl"><div class="text-[10px] font-bold uppercase text-slate-400">Tasks</div><div class="font-black">${tasksDone}</div><div class="text-[10px] text-slate-400">${choresDone ? choresDone + ' chores' : '&nbsp;'}</div></div>
                </div>
                ${spent ? `<div class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-1">Spending by day</div>${V.bars(days.map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parse(d).getDay()]), [{ name: 'Spent', values: daily }], { height: 140, title: 'Spending by day this week' })}` : ''}
                ${topCats.length ? `<div class="text-xs font-bold uppercase tracking-widest text-slate-400 mt-3 mb-2">Top categories</div>${V.hbars(topCats.map(([c, v]) => ({ label: c, value: Math.round(v * 100) / 100 })))}` : ''}
                ${due ? `<div class="text-xs font-bold uppercase tracking-widest text-slate-400 mt-4 mb-1">Self care by day</div>${V.bars(days.map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parse(d).getDay()]), [{ name: 'Done', values: careDaily.map(v => v || 0), color: 'var(--vz-s5)' }], { height: 120, money: false, unit: '%', title: 'Self-care completion by day' })}` : ''}
                <div class="text-xs font-bold uppercase tracking-widest text-slate-400 mt-4 mb-1">Next week, one small thing</div>
                <input id="wr-intent" class="${this._inputCls}" placeholder="e.g. pack lunch twice, refill vitamins, cancel one subscription">
                <div class="flex flex-wrap justify-end gap-2 mt-4">
                    <button id="wr-copy" class="${this._ghostBtnCls} text-sm">Copy summary</button>
                    <button id="wr-save" class="${this._btnCls} text-sm">Save to Pages</button>
                </div>`, w => {
                w.querySelector('#wr-copy').onclick = () => { navigator.clipboard?.writeText(summary + (w.querySelector('#wr-intent').value ? `\nNext week: ${w.querySelector('#wr-intent').value}` : '')).then(() => this.showToast('Summary copied')); };
                w.querySelector('#wr-save').onclick = () => {
                    const intent = w.querySelector('#wr-intent').value.trim();
                    if (intent) this.addQuickTask(intent, addDays(today, 1));
                    if (this.pages && this._savePages) {
                        const blocks = summary.split('\n').map((line, i) => i === 0 ? { type: 'header', data: { text: 'Weekly review — ' + esc(line), level: 2 } } : { type: 'paragraph', data: { text: esc(line) } });
                        if (intent) blocks.push({ type: 'paragraph', data: { text: '<b>Next week:</b> ' + esc(intent) } });
                        this.pages.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), icon: '🎯', fav: false, updated: Date.now(), title: 'Weekly review — ' + parse(from).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), data: { time: Date.now(), blocks } });
                        this._savePages();
                        this.renderPagesList?.();
                    }
                    this.closeLifeModal();
                    this.showToast(intent ? 'Saved to Pages — and added your one small thing as a task' : 'Saved to Pages');
                };
            });
        },

        // ── Palette ────────────────────────────────────────────────
        _lpPalette() {
            if (this._lpPaletteDone || !this.paletteActions) return;
            this._lpPaletteDone = true;
            const acts = [
                ['act-smart', 'Smart capture — spending, groceries, meds (Q)', 'zap', 'add smart capture log expense spent bought grocery took med', () => app.openSmartCapture()],
                ['act-txn', 'Add a transaction', 'banknote', 'expense spending income money log purchase', () => { app.setMoneyView('transactions'); app.openTxnModal(); }],
                ['act-import', 'Import bank CSV', 'upload', 'import bank statement csv transactions money', () => { app.setMoneyView('transactions'); app.openImportCSV(); }],
                ['act-sub', 'Add a subscription', 'repeat', 'subscription recurring netflix spotify cancel', () => { app.setMoneyView('recurring'); app.openSubModal(); }],
                ['act-budgets', 'Budgets', 'pie-chart', 'budget categories limit spending plan', () => app.setMoneyView('budgets')],
                ['act-networth', 'Net worth', 'landmark', 'net worth accounts assets debts balance', () => app.setMoneyView('networth')],
                ['act-shop', 'Start shopping (grocery list)', 'shopping-cart', 'groceries shopping mode store list', () => { app.switchTab('groceries'); app.shoppingMode(); }],
                ['act-med', 'Add a med, vitamin or product', 'pill', 'medication prescription vitamin supplement skincare add', () => { app.setCareView('cabinet'); app.openCareItem(); }],
                ['act-medlist', 'Print my medication list', 'printer', 'print med list doctor pharmacy', () => app.printMedList()],
                ['act-review', 'Weekly life review', 'clipboard-list', 'weekly review summary week reflection', () => app.openWeeklyReview()],
                ['act-hide-amounts', 'Hide / show amounts (Shift+H)', 'eye-off', 'privacy hide money blur screen share', () => app.toggleHideAmounts()]
            ];
            acts.forEach(([id, label, icon, keywords, fn]) => this.paletteActions.push({ id, label, icon, keywords, run: fn }));
        }
    });
})();
