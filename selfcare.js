// ═══════════════════════════════════════════════════════════════
// SELF CARE — meds, vitamins, skincare and routines in one place
//
//   Today         one timeline: Morning · Midday · Evening · Bedtime.
//                 Each slot lists the doses, skincare steps and routine
//                 steps due, with Take / Skip, plus as-needed logging
//                 with a "too soon" guard, water, and a low-energy
//                 self-care menu.
//   Cabinet       prescriptions, OTC meds and supplements: dose, form,
//                 schedule, with-food, prescriber, pharmacy, Rx #,
//                 refills, pills on hand → days of supply and refill
//                 alerts, adherence per item, printable med list.
//   Skincare      AM / PM routines ordered by step, active-ingredient
//                 tags with conflict checks (retinoid + acids, AM
//                 retinoid, missing SPF…), opened date + shelf life →
//                 expiry alerts, every-other-day / weekly schedules.
//   Routines      your own checklists (or templates) on any slot.
//   Appointments  check-ups that repeat every N months; due-soon alerts
//                 and one tap to put them on the calendar.
//   Insights      adherence heatmap, per-item adherence, streak,
//                 supply runway, routine completion.
//
// Not medical advice — it's a tracker. Storage: wd_care_items,
// wd_care_log, wd_care_routines, wd_care_appts, wd_care_prefs.
// ═══════════════════════════════════════════════════════════════
(() => {
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
    const todayStr = () => ymd(new Date());
    const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
    const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
    const fmtDay = s => parse(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
    const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const load = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch (e) { return fb; } };
    const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { app.showToast('Storage is full — export something and clear space'); } };
    const esc = s => app.escapeHtml(String(s ?? ''));
    const sum = (a, f = x => x) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
    const V = () => window.WDViz;

    const SLOTS = [['morning', 'Morning', '🌅', '08:00'], ['midday', 'Midday', '☀️', '13:00'], ['evening', 'Evening', '🌇', '18:00'], ['bedtime', 'Bedtime', '🌙', '22:00']];
    const SLOT = Object.fromEntries(SLOTS.map(s => [s[0], { label: s[1], icon: s[2], time: s[3] }]));
    const KINDS = {
        rx: { label: 'Prescription', icon: '💊', color: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300' },
        otc: { label: 'Over-the-counter', icon: '🩹', color: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300' },
        supplement: { label: 'Vitamin / supplement', icon: '🌿', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
        skincare: { label: 'Skincare', icon: '🧴', color: 'bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300' },
        body: { label: 'Hair / body / dental', icon: '🪥', color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' }
    };
    const FORMS = ['Tablet', 'Capsule', 'Softgel', 'Gummy', 'Liquid', 'Powder', 'Drops', 'Spray', 'Inhaler', 'Injection', 'Patch', 'Cream / gel', 'Other'];
    // Skincare steps in the order they go on.
    const STEPS = [['cleanser', 'Cleanser', 1], ['toner', 'Toner / essence', 2], ['treatment', 'Treatment / acid', 3], ['serum', 'Serum', 4], ['eye', 'Eye cream', 5], ['spot', 'Spot treatment', 6], ['moisturizer', 'Moisturizer', 7], ['oil', 'Face oil', 8], ['spf', 'Sunscreen (SPF)', 9], ['mask', 'Mask', 3.5], ['other', 'Other', 6.5]];
    const STEP = Object.fromEntries(STEPS.map(s => [s[0], { label: s[1], order: s[2] }]));
    const ACTIVES = ['Retinoid', 'AHA', 'BHA', 'Vitamin C', 'Benzoyl peroxide', 'Niacinamide', 'Azelaic acid', 'Hyaluronic acid', 'Peptides', 'Ceramides', 'SPF'];
    const CONFLICTS = [
        [['Retinoid'], ['AHA', 'BHA'], 'Retinoids and exfoliating acids together can irritate. Try alternating nights.'],
        [['Retinoid'], ['Benzoyl peroxide'], 'Benzoyl peroxide can deactivate some retinoids. Use them at different times.'],
        [['Vitamin C'], ['AHA', 'BHA'], 'Vitamin C with strong acids can sting. Many people keep vitamin C for the morning.'],
        [['Vitamin C'], ['Benzoyl peroxide'], 'Benzoyl peroxide can oxidise vitamin C. Split them AM / PM.']
    ];
    const ROUTINE_TEMPLATES = [
        { name: 'Morning launch', emoji: '🚀', slot: 'morning', steps: ['Drink a glass of water', 'Meds & vitamins', 'Brush teeth', 'Skincare + SPF', 'Get dressed (even comfy counts)', 'Open the curtains / 2 min daylight'] },
        { name: 'Wind-down', emoji: '🌙', slot: 'bedtime', steps: ['Phone on the charger, away from bed', 'Brush & floss', 'PM skincare', 'Bedtime meds', 'Lay out tomorrow\'s clothes', '5 slow breaths'] },
        { name: 'Shower routine', emoji: '🚿', slot: 'evening', steps: ['Towel ready', 'Shampoo', 'Conditioner (leave 2 min)', 'Body wash', 'Moisturise after'] },
        { name: 'Midday reset', emoji: '🔋', slot: 'midday', steps: ['Eat something with protein', 'Refill water', 'Stretch for 2 min', 'Step outside'] },
        { name: 'Sunday reset', emoji: '🧺', slot: 'evening', days: [0], steps: ['Refill the weekly pill organiser', 'Check what needs a refill', 'Change sheets', 'Plan meals', 'Nails'] }
    ];
    const SELF_CARE_MENU = [
        ['🔋', 'Drink a full glass of water'], ['🔋', 'Step outside for 2 minutes'], ['🔋', 'Put on a song you love'], ['🔋', 'Three slow breaths', 'breathing'],
        ['🔋', 'Eat a snack with protein'], ['🔋', 'Wash your face'], ['🔋', 'Text someone you like'], ['🔋', 'Lie on the floor and stretch'],
        ['⚡', 'Take a shower'], ['⚡', 'Tidy one surface'], ['⚡', '10-minute walk'], ['⚡', 'Change into fresh clothes'], ['⚡', 'Cook something simple'],
        ['🔥', 'Clean your room for 15 minutes'], ['🔥', 'Go for a run or a class'], ['🔥', 'Meal prep for tomorrow']
    ];
    const APPT_TYPES = [['Primary care check-up', 12], ['Dentist cleaning', 6], ['Eye exam', 12], ['Dermatologist', 12], ['Therapy', 0.25], ['Psychiatrist / med check', 3], ['Gynecologist', 12], ['Blood work', 12], ['Haircut', 1.5]];

    Object.assign(app, {
        care: null,
        _careView: 'today',

        initCare() {
            this.care = {
                items: load('wd_care_items', []), log: load('wd_care_log', {}), routines: load('wd_care_routines', []),
                appts: load('wd_care_appts', []),
                prefs: Object.assign({ slots: { morning: '08:00', midday: '13:00', evening: '18:00', bedtime: '22:00' }, water: 8, remind: true, refillDays: 7 }, load('wd_care_prefs', {}))
            };
            this._careView = localStorage.getItem('wd_care_view') || 'today';
            // Trim the log to ~400 days so storage stays small.
            const cutoff = addDays(todayStr(), -400);
            Object.keys(this.care.log).forEach(d => { if (d < cutoff) delete this.care.log[d]; });
        },
        _saveCare(...w) { (w.length ? w : ['items', 'log', 'routines', 'appts', 'prefs']).forEach(k => save('wd_care_' + k, this.care[k])); },
        _careChanged() {
            if (this.currentTab === 'selfcare') this.renderCare();
            if (this.currentTab === 'today') this.renderToday?.();
            this.renderLifeDashCard?.();
        },

        // ── Scheduling ──────────────────────────────────────────────
        _dueOn(item, date) {
            if (item.paused || item.sched === 'prn') return false;
            if (item.start && date < item.start) return false;
            if (item.end && date > item.end) return false;
            const dow = parse(date).getDay();
            if (item.sched === 'alt') return diffDays(item.start || date, date) % 2 === 0;
            if (item.sched === 'days') return (item.days || []).includes(dow);
            return true;
        },
        // Every dose / step due on a date: [{key, slot, item?, routine?, step?}]
        _careDue(date) {
            const out = [];
            this.care.items.forEach(it => {
                if (!this._dueOn(it, date)) return;
                (it.slots && it.slots.length ? it.slots : ['morning']).forEach(slot => out.push({ key: `${it.id}@${slot}`, slot, item: it }));
            });
            this.care.routines.forEach(r => {
                if (r.paused || (r.created && date < r.created)) return;
                if (r.days && r.days.length && !r.days.includes(parse(date).getDay())) return;
                r.steps.forEach((s, i) => out.push({ key: `r:${r.id}:${i}`, slot: r.slot || 'morning', routine: r, step: s, idx: i }));
            });
            return out;
        },
        _logFor(date) { return this.care.log[date] || {}; },
        _careProgress(date) {
            const due = this._careDue(date), log = this._logFor(date);
            const done = due.filter(d => log[d.key] && log[d.key].s !== 'skip').length;
            const meds = due.filter(d => d.item && d.item.kind !== 'skincare' && d.item.kind !== 'body');
            const medsDone = meds.filter(d => log[d.key]?.s === 'took').length;
            return { due: due.length, done, meds: meds.length, medsDone, pct: due.length ? done / due.length : 0 };
        },
        careMark(key, state, date = todayStr()) {
            const log = this.care.log[date] = this.care.log[date] || {};
            const prev = log[key];
            const itemId = key.includes('@') ? key.split('@')[0] : null;
            const it = itemId ? this.care.items.find(x => x.id === itemId) : null;
            if (prev && (!state || prev.s === state)) {
                delete log[key];
                if (it && prev.s === 'took' && it.onHand != null && it.onHand !== '') it.onHand = Math.round((Number(it.onHand) + (Number(it.perDose) || 1)) * 100) / 100;
            } else {
                if (it && prev?.s === 'took' && state !== 'took' && it.onHand !== '' && it.onHand != null) it.onHand = Number(it.onHand) + (Number(it.perDose) || 1);
                log[key] = { s: state || 'took', t: hm(new Date()) };
                if (it && (state || 'took') === 'took' && prev?.s !== 'took' && it.onHand !== '' && it.onHand != null) it.onHand = Math.max(0, Math.round((Number(it.onHand) - (Number(it.perDose) || 1)) * 100) / 100);
                this.vibrate?.(15);
            }
            this._saveCare('log', 'items');
            const p = this._careProgress(date);
            if (p.due && p.done === p.due && (state || 'took') === 'took') this._celebrate?.('Self-care done for today 💖');
            this._careChanged();
        },
        careSlotAll(slot) {
            const date = todayStr(), log = this.care.log[date] = this.care.log[date] || {};
            this._careDue(date).filter(d => d.slot === slot && !log[d.key]).forEach(d => this.careMark(d.key, 'took', date));
        },
        // As-needed (PRN) doses: [{t: ISO}] on the item.
        carePRN(id) {
            const it = this.care.items.find(x => x.id === id);
            if (!it) return;
            const last = (it.prnLog || []).slice(-1)[0];
            const minH = Number(it.minHours) || 0;
            if (last && minH) {
                const hrs = (Date.now() - new Date(last).getTime()) / 3600000;
                if (hrs < minH && !confirm(`Your last ${it.name} was ${hrs < 1 ? Math.round(hrs * 60) + ' min' : hrs.toFixed(1) + ' h'} ago. You set at least ${minH} h between doses. Log another anyway?`)) return;
            }
            const today = todayStr();
            const todayCount = (it.prnLog || []).filter(t => t.startsWith(today)).length;
            if (it.maxDay && todayCount >= it.maxDay && !confirm(`That would be dose ${todayCount + 1} today — over the ${it.maxDay} max you set. Log anyway?`)) return;
            it.prnLog = [...(it.prnLog || []), new Date().toISOString()].slice(-200);
            if (it.onHand !== '' && it.onHand != null) it.onHand = Math.max(0, Number(it.onHand) - (Number(it.perDose) || 1));
            this._saveCare('items');
            this.showToast(`Logged ${it.name} at ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`);
            this._careChanged();
        },
        // Days of supply left, or null if not tracked.
        _supplyDays(it) {
            if (it.onHand === '' || it.onHand == null || it.sched === 'prn') return null;
            const perDay = (it.slots?.length || 1) * (Number(it.perDose) || 1) * (it.sched === 'alt' ? 0.5 : it.sched === 'days' ? (it.days?.length || 7) / 7 : 1);
            return perDay ? Math.floor(Number(it.onHand) / perDay) : null;
        },
        _careAlerts() {
            const today = todayStr(), out = [];
            this.care.items.filter(i => !i.paused).forEach(it => {
                const d = this._supplyDays(it);
                if (d != null && d <= (this.care.prefs.refillDays || 7)) out.push({ icon: d <= 2 ? '🚨' : '💊', tone: d <= 2 ? 'bad' : 'warn', text: `${it.name}: ${d <= 0 ? 'out' : `about ${d} day${d === 1 ? '' : 's'} left`}${it.kind === 'rx' ? (it.refills > 0 ? ` · ${it.refills} refill${it.refills > 1 ? 's' : ''} left` : ' · no refills left — call your prescriber') : ''}`, action: `app.careRefill('${it.id}')`, label: 'Refilled' });
                const exp = this._expiry(it);
                if (exp && diffDays(today, exp) <= 21) out.push({ icon: '⏳', tone: diffDays(today, exp) < 0 ? 'bad' : 'warn', text: `${it.name} ${diffDays(today, exp) < 0 ? 'expired' : 'expires'} ${fmtDay(exp)}`, action: `app.openCareItem('${it.id}')`, label: 'Edit' });
            });
            this.care.appts.forEach(a => { const n = this._apptNext(a); if (n && diffDays(today, n) <= 14) out.push({ icon: '🩺', tone: diffDays(today, n) < 0 ? 'bad' : 'warn', text: `${a.name} ${diffDays(today, n) < 0 ? 'is overdue' : 'due ' + fmtDay(n)}`, action: `app.openAppt('${a.id}')`, label: 'Book' }); });
            this._skinConflicts().forEach(c => out.push({ icon: '🧪', tone: 'warn', text: c }));
            return out;
        },
        _expiry(it) {
            if (it.expires) return it.expires;
            if (it.opened && it.pao) { const d = parse(it.opened); d.setMonth(d.getMonth() + Number(it.pao)); return ymd(d); }
            return null;
        },
        _skinConflicts() {
            const skin = this.care.items.filter(i => i.kind === 'skincare' && !i.paused);
            const out = [];
            const by = slot => skin.filter(i => (i.slots || []).includes(slot) || (slot === 'pm' && (i.slots || []).some(s => s === 'evening' || s === 'bedtime')) || (slot === 'am' && (i.slots || []).includes('morning')));
            const am = by('am'), pm = by('pm');
            const has = (list, a) => list.some(i => (i.actives || []).includes(a));
            [['morning', am], ['night', pm]].forEach(([label, list]) => {
                CONFLICTS.forEach(([a, b, msg]) => {
                    const A = list.filter(i => a.some(x => (i.actives || []).includes(x))), B = list.filter(i => b.some(x => (i.actives || []).includes(x)));
                    // Only a clash if both land on the same day at least once.
                    const clash = A.some(x => B.some(y => x !== y && [0, 1, 2, 3, 4, 5, 6].some(k => { const d = addDays(todayStr(), k); return this._dueOn(x, d) && this._dueOn(y, d); })));
                    if (clash) out.push(`${label === 'morning' ? 'AM' : 'PM'}: ${A[0].name} + ${B.find(y => y !== A[0])?.name || B[0].name}. ${msg}`);
                });
            });
            if (has(am, 'Retinoid')) out.push('A retinoid is in your morning routine. Retinoids break down in sunlight — most people use them at night.');
            if ((has(pm, 'Retinoid') || has(pm, 'AHA') || has(pm, 'BHA') || has(am, 'Vitamin C')) && skin.length && !skin.some(i => i.step === 'spf' || (i.actives || []).includes('SPF'))) out.push('You use actives that make skin more sun-sensitive but no sunscreen is listed. Add an SPF to your morning.');
            return [...new Set(out)];
        },
        careRefill(id) {
            const it = this.care.items.find(x => x.id === id);
            if (!it) return;
            const n = parseFloat(prompt(`How many ${it.form ? it.form.toLowerCase() + 's' : 'doses'} did you get?`, it.fillSize || 30));
            if (!(n > 0)) return;
            it.onHand = (Number(it.onHand) || 0) + n;
            it.fillSize = n;
            if (it.kind === 'rx' && it.refills > 0) it.refills--;
            it.lastFill = todayStr();
            this._saveCare('items');
            this.showToast(`${it.name} restocked — ${this._supplyDays(it) ?? '?'} days of supply`);
            this._careChanged();
        },

        // ── Shell ───────────────────────────────────────────────────
        setCareView(v) { this._careView = v; localStorage.setItem('wd_care_view', v); if (this.currentTab !== 'selfcare') this.switchTab('selfcare'); else this.renderCare(); },
        renderCare() {
            const root = document.getElementById('selfcare-root');
            if (!root || !this.care) return;
            const views = [['today', 'Today', 'sun'], ['cabinet', 'Meds & vitamins', 'pill'], ['skin', 'Skincare', 'sparkles'], ['routines', 'Routines', 'list-checks'], ['appts', 'Appointments', 'stethoscope'], ['insights', 'Insights', 'activity']];
            const v = views.find(x => x[0] === this._careView) ? this._careView : 'today';
            root.innerHTML = `
            <div class="max-w-6xl mx-auto pb-24 md:pb-10">
                <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div><h2 class="text-3xl font-black">Self Care</h2><p class="text-sm text-slate-500">Meds, vitamins, skincare and routines — what's due, what's running low, what's next.</p></div>
                    <div class="flex flex-wrap gap-2"><button onclick="app.openCareItem()" class="${this._btnCls} flex items-center gap-2"><i data-lucide="plus" class="w-4 h-4"></i> Add med / product</button></div>
                </div>
                <div class="flex gap-1 overflow-x-auto no-scrollbar mb-6 glass p-1 rounded-2xl" role="tablist">
                    ${views.map(([id, label, icon]) => `<button role="tab" aria-selected="${id === v}" onclick="app.setCareView('${id}')" class="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold ${id === v ? 'bg-pink-600 text-white shadow' : 'text-slate-500 hover:bg-white/60 dark:hover:bg-slate-800/60'}"><i data-lucide="${icon}" class="w-4 h-4"></i>${label}</button>`).join('')}
                </div>
                ${this['_cv_' + v]()}
                <p class="text-[11px] text-slate-400 text-center mt-8">WebDesks is a tracker, not medical advice. Always follow your prescriber's and pharmacist's directions.</p>
            </div>`;
            this._rebuildIcons();
        },

        // ── Today ───────────────────────────────────────────────────
        _cv_today() {
            const today = todayStr(), log = this._logFor(today);
            const due = this._careDue(today);
            const p = this._careProgress(today);
            const nowHM = hm(new Date());
            const slotNow = [...SLOTS].reverse().find(s => (this.care.prefs.slots[s[0]] || s[3]) <= nowHM)?.[0] || 'morning';
            const prn = this.care.items.filter(i => i.sched === 'prn' && !i.paused);
            const alerts = this._careAlerts();
            const water = log._water?.n || 0;
            const goal = this.care.prefs.water || 8;
            const tone = { good: 'text-emerald-600', bad: 'text-rose-500', warn: 'text-amber-600' };
            if (!this.care.items.length && !this.care.routines.length) return this._careEmpty();
            const card = d => {
                const st = log[d.key];
                const it = d.item;
                const title = it ? `${it.name}${it.dose ? ` <span class="text-xs text-slate-400 font-normal">${esc(it.dose)}</span>` : ''}` : esc(d.step);
                const sub = it ? [KINDS[it.kind]?.label, it.kind === 'skincare' ? STEP[it.step]?.label : it.form, it.food ? (it.food === 'with' ? 'with food' : 'empty stomach') : '', it.notes].filter(Boolean).map(esc).join(' · ') : `${esc(d.routine.emoji || '✨')} ${esc(d.routine.name)}`;
                return `<div class="flex items-center gap-3 py-2 ${st?.s === 'skip' ? 'opacity-50' : ''}">
                    <button onclick="app.careMark('${d.key}','took')" class="w-7 h-7 shrink-0 rounded-full border-2 ${st?.s === 'took' ? 'bg-pink-500 border-pink-500' : 'border-slate-300 dark:border-slate-600 hover:border-pink-500'} flex items-center justify-center" aria-label="Mark ${esc(it ? it.name : d.step)} done">${st?.s === 'took' ? '<i data-lucide="check" class="w-4 h-4 text-white"></i>' : ''}</button>
                    <span class="w-7 text-center text-lg shrink-0">${it ? (it.emoji || KINDS[it.kind]?.icon || '💊') : '▫️'}</span>
                    <span class="flex-1 min-w-0"><span class="block font-medium ${st?.s === 'took' ? 'line-through text-slate-400' : ''}">${title}</span><span class="block text-[11px] text-slate-400 truncate">${sub}${st ? ` · ${st.s === 'skip' ? 'skipped' : 'done'} ${fmtTime(st.t)}` : ''}</span></span>
                    ${!st ? `<button onclick="app.careMark('${d.key}','skip')" class="text-[11px] font-bold text-slate-400 hover:text-slate-600 px-2">Skip</button>` : st.s === 'skip' ? `<button onclick="app.careMark('${d.key}','skip')" class="text-[11px] font-bold text-slate-400 px-2">Undo</button>` : ''}
                </div>`;
            };
            return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 space-y-4">
                    <div class="glass p-5 rounded-2xl flex items-center gap-5">
                        ${V().ring(p.pct, { size: 88, label: 'Self-care today', sub: `${p.done}/${p.due}`, color: 'var(--vz-s5)' })}
                        <div class="flex-1"><div class="text-xl font-black">${p.due && p.done === p.due ? 'All done today 💖' : p.done ? 'Nice — keep going' : 'Gentle start'}</div><div class="text-sm text-slate-500">${p.meds ? `${p.medsDone}/${p.meds} doses taken · ` : ''}${p.due - p.done} thing${p.due - p.done === 1 ? '' : 's'} left</div>${this._careStreak() > 1 ? `<div class="text-xs font-bold text-pink-600 mt-1">🔥 ${this._careStreak()}-day streak of taking every dose</div>` : ''}</div>
                    </div>
                    ${SLOTS.map(([slot, label, icon]) => {
                        const list = due.filter(d => d.slot === slot);
                        if (!list.length) return '';
                        const items = list.filter(d => d.item && d.item.kind !== 'skincare'), skin = list.filter(d => d.item && d.item.kind === 'skincare').sort((a, b) => (STEP[a.item.step]?.order || 6) - (STEP[b.item.step]?.order || 6)), steps = list.filter(d => d.routine);
                        const done = list.filter(d => log[d.key]).length;
                        return `<section class="glass p-5 rounded-2xl ${slot === slotNow ? 'ring-2 ring-pink-400/70' : ''}">
                            <div class="flex items-center justify-between mb-1"><h3 class="font-black flex items-center gap-2">${icon} ${label} <span class="text-xs font-bold text-slate-400">${fmtTime(this.care.prefs.slots[slot])}</span>${slot === slotNow ? '<span class="text-[10px] font-bold text-pink-600 bg-pink-50 dark:bg-pink-900/30 px-2 py-0.5 rounded-full">NOW</span>' : ''}</h3><span class="flex items-center gap-3"><span class="text-xs text-slate-400">${done}/${list.length}</span>${done < list.length ? `<button onclick="app.careSlotAll('${slot}')" class="text-[11px] font-bold text-pink-600 hover:underline">All done</button>` : ''}</span></div>
                            ${items.length ? items.map(card).join('') : ''}
                            ${skin.length ? `<div class="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-2">🧴 Skincare, in order</div>${skin.map(card).join('')}` : ''}
                            ${steps.length ? `<div class="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-2">Routine</div>${steps.map(card).join('')}` : ''}
                        </section>`;
                    }).join('') || '<div class="glass p-6 rounded-2xl text-center text-slate-500">Nothing scheduled today. 🌤️</div>'}
                </div>
                <div class="space-y-4">
                    ${alerts.length ? `<section class="glass p-5 rounded-2xl ring-2 ring-amber-300/60"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">Heads up</h3><ul class="space-y-2">${alerts.map(a => `<li class="flex gap-2 text-sm"><span>${a.icon}</span><span class="flex-1 ${tone[a.tone] || ''}">${esc(a.text)}${a.action ? ` <button onclick="${a.action}" class="font-bold text-indigo-500 hover:underline">${a.label} →</button>` : ''}</span></li>`).join('')}</ul></section>` : ''}
                    ${prn.length ? `<section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">As needed</h3>${prn.map(it => { const last = (it.prnLog || []).slice(-1)[0]; const n = (it.prnLog || []).filter(t => t.startsWith(today)).length; const hrs = last ? (Date.now() - new Date(last)) / 3600000 : null; const ok = !it.minHours || hrs == null || hrs >= it.minHours; return `<div class="flex items-center gap-3 py-2"><span class="text-lg">${it.emoji || KINDS[it.kind]?.icon}</span><span class="flex-1 min-w-0"><span class="block font-medium truncate">${esc(it.name)} <span class="text-xs text-slate-400">${esc(it.dose || '')}</span></span><span class="block text-[11px] ${ok ? 'text-slate-400' : 'text-amber-600 font-bold'}">${last ? `last ${hrs < 1 ? Math.round(hrs * 60) + 'm' : Math.round(hrs) + 'h'} ago` : 'not taken yet'}${n ? ` · ${n} today` : ''}${!ok ? ` · wait ${Math.ceil(it.minHours - hrs)}h` : ''}</span></span><button onclick="app.carePRN('${it.id}')" class="text-xs font-bold ${ok ? 'bg-pink-600 text-white' : 'bg-slate-200 dark:bg-slate-700'} px-3 py-1.5 rounded-lg">Took one</button></div>`; }).join('')}</section>` : ''}
                    <section class="glass p-5 rounded-2xl"><div class="flex items-center justify-between mb-2"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">Water</h3><span class="text-xs text-slate-400">${water}/${goal}</span></div><div class="flex flex-wrap gap-1.5">${Array.from({ length: goal }, (_, i) => `<button onclick="app.careWater(${i < water ? i : i + 1})" class="w-8 h-10 rounded-lg text-lg ${i < water ? 'bg-sky-100 dark:bg-sky-900/40' : 'bg-slate-100 dark:bg-slate-800 opacity-50'}" aria-label="${i + 1} glasses">💧</button>`).join('')}</div></section>
                    <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">Running on empty?</h3><p class="text-sm text-slate-500 mb-3">Pick one tiny thing. That counts.</p><div class="flex gap-2"><button onclick="app.careMenuPick(1)" class="flex-1 glass py-2 rounded-xl text-sm font-bold">🔋 Low</button><button onclick="app.careMenuPick(2)" class="flex-1 glass py-2 rounded-xl text-sm font-bold">⚡ Some</button><button onclick="app.careMenuPick(3)" class="flex-1 glass py-2 rounded-xl text-sm font-bold">🔥 Good</button></div><div id="care-menu-pick" class="mt-3"></div></section>
                </div>
            </div>`;
        },
        _careEmpty() {
            return `<div class="glass p-8 rounded-3xl text-center max-w-2xl mx-auto">
                <div class="text-5xl mb-3">💖</div><div class="font-black text-2xl mb-2">Take care of you, without remembering everything</div>
                <p class="text-slate-500 mb-6">Add what you take and use. We'll line it up by time of day, count down your supply and nudge you before you run out.</p>
                <div class="grid sm:grid-cols-3 gap-3 mb-6 text-left">
                    <button onclick="app.openCareItem(null,{kind:'rx'})" class="glass p-4 rounded-2xl hover:ring-2 hover:ring-pink-400"><div class="font-bold">💊 Prescriptions</div><div class="text-xs text-slate-500">Doses, refills, pharmacy</div></button>
                    <button onclick="app.openCareItem(null,{kind:'supplement'})" class="glass p-4 rounded-2xl hover:ring-2 hover:ring-pink-400"><div class="font-bold">🌿 Vitamins</div><div class="text-xs text-slate-500">Daily, with food, supply</div></button>
                    <button onclick="app.openCareItem(null,{kind:'skincare'})" class="glass p-4 rounded-2xl hover:ring-2 hover:ring-pink-400"><div class="font-bold">🧴 Skincare</div><div class="text-xs text-slate-500">AM / PM order, expiry</div></button>
                </div>
                <button onclick="app.setCareView('routines')" class="text-sm font-bold text-pink-600 hover:underline">Or start with a routine template →</button>
            </div>`;
        },
        careWater(n) { const d = todayStr(); const log = this.care.log[d] = this.care.log[d] || {}; log._water = { n: Math.max(0, n) }; this._saveCare('log'); this._careChanged(); if (n === (this.care.prefs.water || 8)) this._celebrate?.('Hydrated 💧'); },
        careMenuPick(level) {
            const list = SELF_CARE_MENU.filter(x => x[0] === ['', '🔋', '⚡', '🔥'][level]);
            const pick = list[Math.floor(Math.random() * list.length)];
            const el = document.getElementById('care-menu-pick');
            if (el) el.innerHTML = `<div class="p-3 rounded-xl bg-pink-50 dark:bg-pink-900/30 flex items-center gap-2"><span class="text-xl">✨</span><span class="flex-1 font-bold text-sm">${esc(pick[1])}</span>${pick[2] ? `<button onclick="app.switchTab('${pick[2]}')" class="text-xs font-bold text-pink-600">Open</button>` : ''}<button onclick="app.careMenuPick(${level})" class="text-xs font-bold text-slate-400">Another</button></div>`;
        },
        _careStreak() {
            let n = 0;
            for (let i = 1; i < 400; i++) {
                const d = addDays(todayStr(), -i), p = this._careProgress(d);
                if (!p.meds) { if (i > 30) break; continue; }
                if (p.medsDone === p.meds) n++; else break;
            }
            const t = this._careProgress(todayStr());
            if (t.meds && t.medsDone === t.meds) n++;
            return n;
        },

        // ── Add / edit an item ──────────────────────────────────────
        openCareItem(id, prefill = {}) {
            const it = this.care.items.find(x => x.id === id) || Object.assign({ kind: 'supplement', name: '', brand: '', dose: '', form: 'Tablet', slots: ['morning'], sched: 'daily', days: [], food: '', notes: '', start: todayStr(), onHand: '', perDose: 1, refills: '', prescriber: '', pharmacy: '', rx: '', step: 'serum', actives: [], opened: '', pao: '', expires: '', minHours: '', maxDay: '', emoji: '' }, prefill);
            const isEdit = !!it.id;
            const chk = (name, val, on, label) => `<label class="inline-flex items-center gap-1.5 text-sm px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 cursor-pointer"><input type="checkbox" name="${name}" value="${val}" ${on ? 'checked' : ''} class="accent-pink-500">${label}</label>`;
            this.lifeModal(isEdit ? `Edit ${esc(it.name)}` : 'Add to your cabinet', `
                <div class="grid grid-cols-5 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-3">${Object.entries(KINDS).map(([k, v]) => `<button data-kind="${k}" class="py-2 rounded-lg text-xs font-bold ${it.kind === k ? 'bg-white dark:bg-slate-700 shadow' : 'text-slate-500'}" title="${v.label}">${v.icon}<span class="block text-[10px]">${v.label.split(' ')[0].replace('/', '')}</span></button>`).join('')}</div>
                <div class="grid grid-cols-[1fr_8rem] gap-3">${this._field('Name', `<input id="ci-name" class="${this._inputCls}" value="${esc(it.name)}" placeholder="Vitamin D, Sertraline, CeraVe cleanser…">`)}${this._field('Dose / amount', `<input id="ci-dose" class="${this._inputCls}" value="${esc(it.dose)}" placeholder="50 mg, 2 pumps">`)}</div>
                <div class="ci-med grid grid-cols-2 gap-3">
                    ${this._field('Form', `<select id="ci-form" class="${this._inputCls}">${FORMS.map(f => `<option ${it.form === f ? 'selected' : ''}>${f}</option>`).join('')}</select>`)}
                    ${this._field('Take it', `<select id="ci-food" class="${this._inputCls}"><option value="">Any time</option><option value="with" ${it.food === 'with' ? 'selected' : ''}>With food</option><option value="empty" ${it.food === 'empty' ? 'selected' : ''}>On an empty stomach</option></select>`)}
                </div>
                <div class="ci-skin grid grid-cols-2 gap-3">
                    ${this._field('Step', `<select id="ci-step" class="${this._inputCls}">${STEPS.slice().sort((a, b) => a[2] - b[2]).map(([k, l]) => `<option value="${k}" ${it.step === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
                    ${this._field('Brand', `<input id="ci-brand" class="${this._inputCls}" value="${esc(it.brand || '')}">`)}
                </div>
                <div class="ci-skin mb-3"><span class="block text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-1">Active ingredients</span><div class="flex flex-wrap gap-1.5">${ACTIVES.map(a => chk('act', a, (it.actives || []).includes(a), a)).join('')}</div></div>
                ${this._field('How often', `<select id="ci-sched" class="${this._inputCls}"><option value="daily" ${it.sched === 'daily' ? 'selected' : ''}>Every day</option><option value="alt" ${it.sched === 'alt' ? 'selected' : ''}>Every other day</option><option value="days" ${it.sched === 'days' ? 'selected' : ''}>On certain days</option><option value="prn" ${it.sched === 'prn' ? 'selected' : ''}>Only as needed</option></select>`)}
                <div id="ci-days" class="mb-3 flex flex-wrap gap-1.5">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => chk('dow', i, (it.days || []).includes(i), d)).join('')}</div>
                <div id="ci-slots" class="mb-3"><span class="block text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-1">When</span><div class="flex flex-wrap gap-1.5">${SLOTS.map(([k, l, ic]) => chk('slot', k, (it.slots || []).includes(k), `${ic} ${l}`)).join('')}</div></div>
                <div id="ci-prn" class="grid grid-cols-2 gap-3">${this._field('At least … hours apart', `<input id="ci-minh" type="number" min="0" step="0.5" class="${this._inputCls}" value="${esc(it.minHours)}">`)}${this._field('Max per day', `<input id="ci-max" type="number" min="0" class="${this._inputCls}" value="${esc(it.maxDay)}">`)}</div>
                <details class="ci-med mb-3" ${it.onHand !== '' || it.kind === 'rx' ? 'open' : ''}><summary class="text-sm font-bold cursor-pointer mb-2">Supply & refills</summary>
                    <div class="grid grid-cols-3 gap-3">
                        ${this._field('On hand', `<input id="ci-onhand" type="number" min="0" class="${this._inputCls}" value="${esc(it.onHand)}" placeholder="e.g. 30">`)}
                        ${this._field('Per dose', `<input id="ci-per" type="number" min="0" step="0.5" class="${this._inputCls}" value="${esc(it.perDose)}">`)}
                        <div class="ci-rx">${this._field('Refills left', `<input id="ci-refills" type="number" min="0" class="${this._inputCls}" value="${esc(it.refills)}">`)}</div>
                    </div>
                    <div class="ci-rx grid grid-cols-3 gap-3">
                        ${this._field('Prescriber', `<input id="ci-doc" class="${this._inputCls}" value="${esc(it.prescriber || '')}">`)}
                        ${this._field('Pharmacy', `<input id="ci-pharm" class="${this._inputCls}" value="${esc(it.pharmacy || '')}">`)}
                        ${this._field('Rx #', `<input id="ci-rxn" class="${this._inputCls}" value="${esc(it.rx || '')}">`)}
                    </div>
                </details>
                <details class="ci-skin mb-3" ${it.opened ? 'open' : ''}><summary class="text-sm font-bold cursor-pointer mb-2">Shelf life</summary>
                    <div class="grid grid-cols-3 gap-3">
                        ${this._field('Opened', `<input id="ci-open" type="date" class="${this._inputCls}" value="${esc(it.opened || '')}">`)}
                        ${this._field('Good for (months)', `<input id="ci-pao" type="number" min="1" class="${this._inputCls}" value="${esc(it.pao || '')}" placeholder="12">`)}
                        ${this._field('…or expires', `<input id="ci-exp" type="date" class="${this._inputCls}" value="${esc(it.expires || '')}">`)}
                    </div>
                    <p class="text-[11px] text-slate-400 -mt-1">Look for the little open-jar symbol on the pack — “12M” means 12 months after opening.</p>
                </details>
                ${this._field('Notes', `<input id="ci-notes" class="${this._inputCls}" value="${esc(it.notes || '')}" placeholder="What it's for, side effects to watch…">`)}
                <div class="flex justify-between gap-2 mt-4">
                    ${isEdit ? `<span class="flex gap-3"><button onclick="app.deleteCareItem('${it.id}')" class="text-red-500 font-bold text-sm">Delete</button><button onclick="app.toggleCarePause('${it.id}')" class="text-slate-500 font-bold text-sm">${it.paused ? 'Resume' : 'Pause'}</button></span>` : '<span></span>'}
                    <div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="ci-save" class="${this._btnCls}">Save</button></div>
                </div>`, w => {
                const q = s => w.querySelector(s);
                let kind = it.kind;
                const sync = () => {
                    const skin = kind === 'skincare', med = !skin;
                    w.querySelectorAll('.ci-skin').forEach(e => e.style.display = skin ? '' : 'none');
                    w.querySelectorAll('.ci-med').forEach(e => e.style.display = med ? '' : 'none');
                    w.querySelectorAll('.ci-rx').forEach(e => e.style.display = kind === 'rx' ? '' : 'none');
                    const sch = q('#ci-sched').value;
                    q('#ci-days').style.display = sch === 'days' ? '' : 'none';
                    q('#ci-slots').style.display = sch === 'prn' ? 'none' : '';
                    q('#ci-prn').style.display = sch === 'prn' ? '' : 'none';
                };
                w.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => {
                    kind = b.dataset.kind;
                    w.querySelectorAll('[data-kind]').forEach(x => x.className = `py-2 rounded-lg text-xs font-bold ${x === b ? 'bg-white dark:bg-slate-700 shadow' : 'text-slate-500'}`);
                    if (kind === 'skincare' && !isEdit) { w.querySelectorAll('input[name=slot]').forEach(x => x.checked = x.value === 'morning' || x.value === 'bedtime'); }
                    sync();
                });
                q('#ci-sched').onchange = sync;
                sync();
                q('#ci-save').onclick = () => {
                    const name = q('#ci-name').value.trim();
                    if (!name) return q('#ci-name').focus();
                    const rec = isEdit ? it : { id: uid(), created: todayStr() };
                    const vals = n => [...w.querySelectorAll(`input[name=${n}]:checked`)].map(x => x.value);
                    const sched = q('#ci-sched').value;
                    let slots = vals('slot');
                    if (!slots.length && sched !== 'prn') slots = ['morning'];
                    const num = s => { const v = q(s).value; return v === '' ? '' : Number(v); };
                    Object.assign(rec, {
                        kind, name, dose: q('#ci-dose').value.trim(), form: q('#ci-form').value, food: q('#ci-food').value, sched, slots, days: vals('dow').map(Number),
                        minHours: num('#ci-minh'), maxDay: num('#ci-max'), onHand: num('#ci-onhand'), perDose: Number(q('#ci-per').value) || 1, refills: num('#ci-refills'),
                        prescriber: q('#ci-doc').value.trim(), pharmacy: q('#ci-pharm').value.trim(), rx: q('#ci-rxn').value.trim(),
                        step: q('#ci-step').value, brand: q('#ci-brand').value.trim(), actives: vals('act'), opened: q('#ci-open').value, pao: num('#ci-pao'), expires: q('#ci-exp').value,
                        notes: q('#ci-notes').value.trim(), start: rec.start || todayStr()
                    });
                    if (sched === 'days' && !rec.days.length) rec.days = [parse(todayStr()).getDay()];
                    if (!isEdit) this.care.items.push(rec);
                    this._saveCare('items');
                    this.closeLifeModal();
                    this._careChanged();
                    const conflicts = kind === 'skincare' ? this._skinConflicts() : [];
                    this.showToast(conflicts.length ? `Saved — heads up: ${conflicts[0].slice(0, 90)}…` : isEdit ? 'Saved' : `${name} added to your ${kind === 'skincare' ? 'routine' : 'cabinet'}`);
                };
            });
        },
        deleteCareItem(id) {
            const i = this.care.items.findIndex(x => x.id === id);
            if (i < 0) return;
            const [it] = this.care.items.splice(i, 1);
            this._saveCare('items'); this.closeLifeModal(); this._careChanged();
            this.offerUndo?.(`Removed ${it.name}`, () => { this.care.items.splice(i, 0, it); this._saveCare('items'); this._careChanged(); });
        },
        toggleCarePause(id) { const it = this.care.items.find(x => x.id === id); if (!it) return; it.paused = !it.paused; this._saveCare('items'); this.closeLifeModal(); this._careChanged(); },
        _adherence(it, days = 30) {
            let due = 0, took = 0;
            for (let i = 0; i < days; i++) {
                const d = addDays(todayStr(), -i);
                if (i === 0) continue;
                if (!this._dueOn(it, d)) continue;
                (it.slots || []).forEach(s => { due++; if (this.care.log[d]?.[`${it.id}@${s}`]?.s === 'took') took++; });
            }
            return due ? took / due : null;
        },

        // ── Cabinet ─────────────────────────────────────────────────
        _cv_cabinet() {
            const meds = this.care.items.filter(i => i.kind !== 'skincare');
            const groups = ['rx', 'otc', 'supplement', 'body'];
            const row = it => {
                const sd = this._supplyDays(it), ad = this._adherence(it);
                const when = it.sched === 'prn' ? `As needed${it.minHours ? ` · ≥${it.minHours}h apart` : ''}` : `${it.sched === 'alt' ? 'Every other day' : it.sched === 'days' ? (it.days || []).map(d => ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][d]).join(' ') : 'Daily'} · ${(it.slots || []).map(s => SLOT[s]?.icon).join(' ')}`;
                return `<button onclick="app.openCareItem('${it.id}')" class="w-full flex items-center gap-3 py-3 text-left hover:bg-white/40 dark:hover:bg-slate-800/40 rounded-xl px-1 ${it.paused ? 'opacity-50' : ''}">
                    <span class="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-lg ${KINDS[it.kind].color}">${it.emoji || KINDS[it.kind].icon}</span>
                    <span class="flex-1 min-w-0"><span class="block font-bold truncate">${esc(it.name)} <span class="font-normal text-sm text-slate-400">${esc(it.dose || '')}</span>${it.paused ? ' <span class="text-[10px] text-slate-400">PAUSED</span>' : ''}</span><span class="block text-[11px] text-slate-400 truncate">${esc(when)}${it.food ? ` · ${it.food === 'with' ? 'with food' : 'empty stomach'}` : ''}${it.pharmacy ? ` · ${esc(it.pharmacy)}` : ''}</span></span>
                    ${ad != null ? `<span class="text-center hidden sm:block" data-vz-tip data-tip="Taken ${Math.round(ad * 100)}% of scheduled doses in the last 30 days"><span class="block text-sm font-black ${ad >= 0.9 ? 'text-emerald-600' : ad >= 0.7 ? 'text-amber-600' : 'text-rose-500'}">${Math.round(ad * 100)}%</span><span class="block text-[10px] text-slate-400">30 days</span></span>` : ''}
                    ${sd != null ? `<span class="w-24 shrink-0"><span class="block text-[11px] font-bold text-right ${sd <= 3 ? 'text-rose-500' : sd <= (this.care.prefs.refillDays || 7) ? 'text-amber-600' : 'text-slate-500'}">${sd}d left</span><span class="block h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden"><span class="block h-full ${sd <= 3 ? 'bg-rose-500' : sd <= 7 ? 'bg-amber-500' : 'bg-emerald-500'}" style="width:${Math.min(100, sd / 30 * 100)}%"></span></span></span>` : ''}
                </button>`;
            };
            return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 glass p-5 rounded-2xl">
                    ${groups.map(g => { const list = meds.filter(i => i.kind === g); return list.length ? `<div class="mb-4"><div class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-1">${KINDS[g].icon} ${KINDS[g].label}</div><div class="divide-y divide-slate-200/60 dark:divide-slate-700/60">${list.map(row).join('')}</div></div>` : ''; }).join('') || '<p class="text-sm text-slate-400 py-4 text-center">No meds or supplements yet.</p>'}
                    <div class="flex flex-wrap gap-2 mt-2"><button onclick="app.openCareItem(null,{kind:'rx'})" class="${this._ghostBtnCls} text-sm">+ Prescription</button><button onclick="app.openCareItem(null,{kind:'supplement'})" class="${this._ghostBtnCls} text-sm">+ Vitamin</button><button onclick="app.openCareItem(null,{kind:'otc',sched:'prn',slots:[]})" class="${this._ghostBtnCls} text-sm">+ As-needed med</button><button onclick="app.carePickSupplements()" class="${this._ghostBtnCls} text-sm">Pick common vitamins</button></div>
                </div>
                <div class="space-y-6">
                    <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">For your doctor</h3><p class="text-sm text-slate-500 mb-3">A clean, printable list of everything you take — handy at appointments and the pharmacy.</p><button onclick="app.printMedList()" class="${this._btnCls} text-sm w-full">🖨️ Print my med list</button></section>
                    <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Supply runway</h3>${V().hbars(meds.map(i => ({ label: i.name, value: this._supplyDays(i) || 0, color: (this._supplyDays(i) || 0) <= 7 ? 'var(--vz-warn)' : 'var(--vz-s3)' })).sort((a, b) => a.value - b.value), { money: false, unit: ' days', empty: 'Add “on hand” counts to see how long each lasts' })}</section>
                    <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Reminder times</h3>${SLOTS.map(([k, l, ic]) => `<label class="flex items-center gap-2 text-sm py-1"><span class="flex-1">${ic} ${l}</span><input type="time" value="${this.care.prefs.slots[k]}" onchange="app.care.prefs.slots['${k}']=this.value;app._saveCare('prefs')" class="bg-white/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1"></label>`).join('')}<label class="flex items-center gap-2 text-sm py-1 mt-1"><span class="flex-1">Warn me when supply is under</span><input type="number" min="1" max="30" value="${this.care.prefs.refillDays}" onchange="app.care.prefs.refillDays=+this.value||7;app._saveCare('prefs')" class="w-14 bg-white/70 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-right"> days</label><p class="text-[11px] text-slate-400 mt-2">Turn on notifications from the bell on the Today page to get a nudge at each time.</p></section>
                </div>
            </div>`;
        },
        carePickSupplements() {
            const COMMON = [['Multivitamin', '1 tablet', 'with'], ['Vitamin D3', '2000 IU', 'with'], ['Omega-3 / fish oil', '1000 mg', 'with'], ['Magnesium glycinate', '200 mg', ''], ['Vitamin B12', '1000 mcg', ''], ['Iron', '18 mg', 'empty'], ['Vitamin C', '500 mg', ''], ['Probiotic', '1 capsule', ''], ['Zinc', '15 mg', 'with'], ['Calcium', '500 mg', 'with'], ['Melatonin', '1–3 mg', ''], ['Creatine', '5 g', ''], ['Collagen', '10 g', ''], ['Folic acid', '400 mcg', ''], ['Prenatal vitamin', '1 tablet', 'with'], ['Fiber', '1 scoop', '']];
            this.lifeModal('Common vitamins & supplements', `<p class="text-sm text-slate-500 mb-3">Tap what you take. You can change doses and times after.</p><div class="grid grid-cols-2 gap-2 max-h-[50vh] overflow-y-auto">${COMMON.map(([n, d], i) => `<label class="flex items-center gap-2 glass p-2.5 rounded-xl text-sm cursor-pointer"><input type="checkbox" data-i="${i}" class="accent-pink-500 w-4 h-4"><span class="flex-1 truncate">${esc(n)}</span><span class="text-[11px] text-slate-400">${esc(d)}</span></label>`).join('')}</div>
                ${this._field('Take them', `<select id="cs-slot" class="${this._inputCls}">${SLOTS.map(([k, l, ic]) => `<option value="${k}">${ic} ${l}</option>`).join('')}</select>`)}
                <div class="flex justify-end gap-2 mt-4"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="cs-add" class="${this._btnCls}">Add</button></div>`, w => {
                w.querySelector('#cs-add').onclick = () => {
                    const slot = w.querySelector('#cs-slot').value;
                    const picks = [...w.querySelectorAll('input:checked')].map(x => COMMON[+x.dataset.i]);
                    picks.forEach(([name, dose, food]) => this.care.items.push({ id: uid(), kind: 'supplement', name, dose, form: 'Tablet', food, sched: 'daily', slots: [name === 'Melatonin' ? 'bedtime' : slot], days: [], onHand: '', perDose: 1, start: todayStr(), actives: [] }));
                    this._saveCare('items'); this.closeLifeModal(); this._careChanged();
                    this.showToast(`Added ${picks.length}`);
                };
            });
        },
        printMedList() {
            const meds = this.care.items.filter(i => i.kind !== 'skincare' && !i.paused);
            const rows = meds.map(i => `<tr><td><b>${esc(i.name)}</b>${i.brand ? '<br><small>' + esc(i.brand) + '</small>' : ''}</td><td>${esc(i.dose || '')} ${esc(i.form || '')}</td><td>${i.sched === 'prn' ? 'As needed' + (i.minHours ? `, at least ${i.minHours}h apart` : '') : (i.sched === 'alt' ? 'Every other day, ' : i.sched === 'days' ? (i.days || []).map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join('/') + ', ' : 'Daily, ') + (i.slots || []).map(s => SLOT[s].label.toLowerCase()).join(', ')}${i.food ? (i.food === 'with' ? ' · with food' : ' · empty stomach') : ''}</td><td>${KINDS[i.kind].label}</td><td>${esc(i.prescriber || '')}${i.pharmacy ? '<br><small>' + esc(i.pharmacy) + (i.rx ? ' · Rx ' + esc(i.rx) : '') + '</small>' : ''}</td><td>${esc(i.notes || '')}</td></tr>`).join('');
            const w = window.open('', '_blank');
            if (!w) return this.showToast('Allow pop-ups to print');
            w.document.write(`<!DOCTYPE html><html><head><title>Medication list — ${todayStr()}</title><style>body{font:14px/1.4 system-ui,sans-serif;margin:32px;color:#111}h1{font-size:22px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{text-align:left;border-bottom:1px solid #ddd;padding:8px 6px;vertical-align:top}th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#555}small{color:#666}.n{margin-top:24px;color:#666;font-size:12px}@media print{button{display:none}}</style></head><body><h1>Medications & supplements</h1><div>Updated ${new Date().toLocaleDateString(undefined, { dateStyle: 'long' })}</div><div style="margin-top:8px">Name: ______________________ &nbsp; Date of birth: __________ &nbsp; Allergies: ______________________</div><table><thead><tr><th>Name</th><th>Dose</th><th>When</th><th>Type</th><th>Prescriber / pharmacy</th><th>Notes</th></tr></thead><tbody>${rows || '<tr><td colspan="6">Nothing listed.</td></tr>'}</tbody></table><p class="n">Made with WebDesks. Bring this list to appointments and the pharmacy.</p><button onclick="print()">Print</button></body></html>`);
            w.document.close();
            setTimeout(() => { try { w.print(); } catch (e) {} }, 300);
        },

        // ── Skincare ───────────────────────────────────────────────
        _cv_skin() {
            const skin = this.care.items.filter(i => i.kind === 'skincare');
            const am = skin.filter(i => (i.slots || []).includes('morning')).sort((a, b) => (STEP[a.step]?.order || 6) - (STEP[b.step]?.order || 6));
            const pm = skin.filter(i => (i.slots || []).some(s => s === 'evening' || s === 'bedtime')).sort((a, b) => (STEP[a.step]?.order || 6) - (STEP[b.step]?.order || 6));
            const conflicts = this._skinConflicts();
            const today = todayStr();
            // Week grid: which products land on which night (for alternating schedules).
            const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
            const row = (it, n) => {
                const exp = this._expiry(it), days = exp ? diffDays(today, exp) : null;
                return `<button onclick="app.openCareItem('${it.id}')" class="w-full flex items-center gap-3 py-2.5 text-left hover:bg-white/40 dark:hover:bg-slate-800/40 rounded-xl px-1 ${it.paused ? 'opacity-50' : ''}">
                    <span class="w-7 h-7 shrink-0 rounded-full bg-pink-100 dark:bg-pink-900/40 text-pink-700 dark:text-pink-300 text-xs font-black flex items-center justify-center">${n}</span>
                    <span class="flex-1 min-w-0"><span class="block font-bold truncate">${esc(it.name)}${it.brand ? ` <span class="font-normal text-xs text-slate-400">${esc(it.brand)}</span>` : ''}</span><span class="block text-[11px] text-slate-400 truncate">${STEP[it.step]?.label || ''}${it.sched === 'alt' ? ' · every other day' : it.sched === 'days' ? ' · ' + (it.days || []).map(d => ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][d]).join(' ') : ''}${(it.actives || []).length ? ' · ' + it.actives.join(', ') : ''}</span></span>
                    ${days != null ? `<span class="text-[11px] font-bold ${days < 0 ? 'text-rose-500' : days < 30 ? 'text-amber-600' : 'text-slate-400'}">${days < 0 ? 'expired' : days < 60 ? days + 'd left' : 'exp ' + parse(exp).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })}</span>` : ''}
                </button>`;
            };
            return `
            ${conflicts.length ? `<div class="glass p-5 rounded-2xl mb-6 ring-2 ring-amber-300/60"><div class="text-xs font-bold uppercase tracking-widest text-amber-600 mb-2">🧪 Ingredient check</div><ul class="space-y-1.5 text-sm">${conflicts.map(c => `<li>• ${esc(c)}</li>`).join('')}</ul><p class="text-[11px] text-slate-400 mt-2">General guidance only — your dermatologist's advice wins.</p></div>` : ''}
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <section class="glass p-5 rounded-2xl"><div class="flex items-center justify-between mb-2"><h3 class="font-black">🌅 Morning</h3><button onclick="app.openCareItem(null,{kind:'skincare',slots:['morning'],step:'cleanser'})" class="text-[11px] font-bold text-pink-600">+ Add</button></div>${am.map((x, i) => row(x, i + 1)).join('') || '<p class="text-sm text-slate-400">Cleanser → moisturiser → SPF is a great start.</p>'}${am.length && !am.some(i => i.step === 'spf') ? '<p class="text-xs text-amber-600 font-bold mt-2">☀️ No SPF in your morning routine.</p>' : ''}</section>
                <section class="glass p-5 rounded-2xl"><div class="flex items-center justify-between mb-2"><h3 class="font-black">🌙 Night</h3><button onclick="app.openCareItem(null,{kind:'skincare',slots:['bedtime'],step:'cleanser'})" class="text-[11px] font-bold text-pink-600">+ Add</button></div>${pm.map((x, i) => row(x, i + 1)).join('') || '<p class="text-sm text-slate-400">Cleanser → treatment → moisturiser.</p>'}</section>
                <div class="space-y-6">
                    <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Next 7 nights</h3>${pm.length ? `<div class="space-y-1.5">${week.map(d => { const on = pm.filter(i => this._dueOn(i, d) && (i.step === 'treatment' || i.step === 'mask' || (i.actives || []).some(a => ['Retinoid', 'AHA', 'BHA', 'Benzoyl peroxide'].includes(a)))); return `<div class="flex items-center gap-2 text-sm"><span class="w-12 text-[11px] font-bold text-slate-400">${d === today ? 'Tonight' : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parse(d).getDay()]}</span><span class="flex-1 truncate">${on.length ? on.map(i => esc(i.name)).join(' + ') : '<span class="text-slate-400">Recovery night — just basics</span>'}</span></div>`; }).join('')}</div>` : '<p class="text-sm text-slate-400">Add night products to see your actives schedule.</p>'}</section>
                    <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">Layering order</h3><ol class="text-sm space-y-1 list-decimal pl-5 text-slate-600 dark:text-slate-300">${STEPS.filter(s => s[0] !== 'other' && s[0] !== 'mask').sort((a, b) => a[2] - b[2]).map(s => `<li>${s[1]}${s[0] === 'spf' ? ' <span class="text-slate-400">(AM only)</span>' : ''}</li>`).join('')}</ol><p class="text-[11px] text-slate-400 mt-2">Thinnest to thickest. We sort your routine this way automatically.</p></section>
                </div>
            </div>`;
        },

        // ── Routines ───────────────────────────────────────────────
        _cv_routines() {
            const r = this.care.routines;
            const today = todayStr();
            return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 grid sm:grid-cols-2 gap-4 content-start">
                    ${r.map(x => {
                        const log = this._logFor(today), done = x.steps.filter((_, i) => log[`r:${x.id}:${i}`]).length;
                        return `<section class="glass p-5 rounded-2xl ${x.paused ? 'opacity-60' : ''}"><div class="flex items-start justify-between gap-2 mb-2"><div><div class="font-black">${esc(x.emoji || '✨')} ${esc(x.name)}</div><div class="text-[11px] text-slate-400">${SLOT[x.slot]?.icon} ${SLOT[x.slot]?.label}${x.days?.length ? ' · ' + x.days.map(d => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ') : ' · every day'} · ${done}/${x.steps.length} today</div></div><button onclick="app.openRoutine('${x.id}')" class="text-slate-400 hover:text-pink-600" aria-label="Edit routine"><i data-lucide="pencil" class="w-4 h-4"></i></button></div>
                            <ol class="text-sm space-y-1">${x.steps.map((s, i) => `<li class="flex items-center gap-2"><button onclick="app.careMark('r:${x.id}:${i}','took')" class="w-5 h-5 rounded-md border-2 shrink-0 ${log[`r:${x.id}:${i}`] ? 'bg-pink-500 border-pink-500' : 'border-slate-300 dark:border-slate-600'}" aria-label="Toggle ${esc(s)}"></button><span class="${log[`r:${x.id}:${i}`] ? 'line-through text-slate-400' : ''}">${esc(s)}</span></li>`).join('')}</ol>
                            <button onclick="app.routineFocus('${x.id}')" class="mt-3 text-xs font-bold text-pink-600 hover:underline">▶ Step-by-step mode</button></section>`;
                    }).join('') || '<div class="glass p-6 rounded-2xl text-center text-slate-500 sm:col-span-2">No routines yet — start from a template on the right.</div>'}
                </div>
                <div class="space-y-6">
                    <section class="glass p-5 rounded-2xl"><div class="flex items-center justify-between mb-2"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">Templates</h3><button onclick="app.openRoutine()" class="text-[11px] font-bold text-pink-600">+ Blank</button></div>${ROUTINE_TEMPLATES.map((t, i) => `<button onclick="app.addRoutineTemplate(${i})" class="w-full text-left p-3 rounded-xl hover:bg-white/50 dark:hover:bg-slate-800/50"><div class="font-bold text-sm">${t.emoji} ${t.name}</div><div class="text-[11px] text-slate-400 truncate">${t.steps.join(' · ')}</div></button>`).join('')}</section>
                </div>
            </div>`;
        },
        addRoutineTemplate(i) { const t = ROUTINE_TEMPLATES[i]; this.care.routines.push({ id: uid(), name: t.name, emoji: t.emoji, slot: t.slot, days: t.days || [], steps: [...t.steps], created: todayStr() }); this._saveCare('routines'); this._careChanged(); this.showToast(`${t.name} added — it shows on Today`); },
        openRoutine(id) {
            const r = this.care.routines.find(x => x.id === id) || { name: '', emoji: '✨', slot: 'morning', days: [], steps: [] };
            const isEdit = !!r.id;
            this.lifeModal(isEdit ? 'Edit routine' : 'New routine', `
                <div class="grid grid-cols-[4rem_1fr] gap-3">${this._field('Icon', `<input id="rt-e" class="${this._inputCls} text-center text-xl" value="${esc(r.emoji)}" maxlength="4">`)}${this._field('Name', `<input id="rt-n" class="${this._inputCls}" value="${esc(r.name)}">`)}</div>
                ${this._field('When', `<select id="rt-s" class="${this._inputCls}">${SLOTS.map(([k, l, ic]) => `<option value="${k}" ${r.slot === k ? 'selected' : ''}>${ic} ${l}</option>`).join('')}</select>`)}
                <div class="mb-3"><span class="block text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-1">Days (none = every day)</span><div class="flex flex-wrap gap-1.5">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => `<label class="inline-flex items-center gap-1 text-sm px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800"><input type="checkbox" name="rd" value="${i}" ${(r.days || []).includes(i) ? 'checked' : ''} class="accent-pink-500">${d}</label>`).join('')}</div></div>
                ${this._field('Steps (one per line)', `<textarea id="rt-st" rows="7" class="${this._inputCls}">${esc(r.steps.join('\n'))}</textarea>`)}
                <div class="flex justify-between gap-2 mt-4">${isEdit ? `<span class="flex gap-3"><button id="rt-del" class="text-red-500 font-bold text-sm">Delete</button><button id="rt-p" class="text-slate-500 font-bold text-sm">${r.paused ? 'Resume' : 'Pause'}</button></span>` : '<span></span>'}<div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="rt-save" class="${this._btnCls}">Save</button></div></div>`, w => {
                if (isEdit) {
                    w.querySelector('#rt-del').onclick = () => { this.care.routines = this.care.routines.filter(x => x.id !== r.id); this._saveCare('routines'); this.closeLifeModal(); this._careChanged(); };
                    w.querySelector('#rt-p').onclick = () => { r.paused = !r.paused; this._saveCare('routines'); this.closeLifeModal(); this._careChanged(); };
                }
                w.querySelector('#rt-save').onclick = () => {
                    const name = w.querySelector('#rt-n').value.trim();
                    const steps = w.querySelector('#rt-st').value.split('\n').map(s => s.trim()).filter(Boolean);
                    if (!name || !steps.length) return;
                    const rec = isEdit ? r : { id: uid(), created: todayStr() };
                    Object.assign(rec, { name, emoji: w.querySelector('#rt-e').value || '✨', slot: w.querySelector('#rt-s').value, days: [...w.querySelectorAll('input[name=rd]:checked')].map(x => +x.value), steps });
                    if (!isEdit) this.care.routines.push(rec);
                    this._saveCare('routines'); this.closeLifeModal(); this._careChanged();
                };
            });
        },
        // One step at a time, full screen — easier to follow when your brain is foggy.
        routineFocus(id, i = 0) {
            const r = this.care.routines.find(x => x.id === id);
            if (!r) return;
            if (i >= r.steps.length) { this.closeLifeModal(); this._celebrate?.(`${r.name} done ✨`); return; }
            const key = `r:${r.id}:${i}`;
            this.lifeModal(`${esc(r.emoji || '✨')} ${esc(r.name)}`, `
                <div class="text-center py-6">
                    <div class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">Step ${i + 1} of ${r.steps.length}</div>
                    <div class="text-3xl font-black mb-6">${esc(r.steps[i])}</div>
                    <div class="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden mb-6"><div class="h-full bg-pink-500" style="width:${i / r.steps.length * 100}%"></div></div>
                    <div class="flex justify-center gap-2"><button id="rf-skip" class="${this._ghostBtnCls}">Skip</button><button id="rf-done" class="bg-pink-600 hover:bg-pink-700 text-white px-8 py-3 rounded-xl font-black text-lg">Done ✓</button></div>
                </div>`, w => {
                w.querySelector('#rf-done').onclick = () => { const log = this.care.log[todayStr()] = this.care.log[todayStr()] || {}; if (!log[key]) { log[key] = { s: 'took', t: hm(new Date()) }; this._saveCare('log'); } this._careChanged(); this.routineFocus(id, i + 1); };
                w.querySelector('#rf-skip').onclick = () => this.routineFocus(id, i + 1);
            });
        },

        // ── Appointments ───────────────────────────────────────────
        _apptNext(a) {
            if (a.next) return a.next;
            if (!a.last || !a.every) return null;
            const d = parse(a.last); d.setDate(d.getDate() + Math.round(Number(a.every) * 30.44)); return ymd(d);
        },
        _cv_appts() {
            const today = todayStr();
            const list = [...this.care.appts].sort((a, b) => (this._apptNext(a) || '9').localeCompare(this._apptNext(b) || '9'));
            return `
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 glass p-5 rounded-2xl">
                    ${list.map(a => { const n = this._apptNext(a), d = n ? diffDays(today, n) : null; return `<button onclick="app.openAppt('${a.id}')" class="w-full flex items-center gap-3 py-3 text-left border-b border-slate-200/60 dark:border-slate-700/60 last:border-0"><span class="text-2xl">🩺</span><span class="flex-1 min-w-0"><span class="block font-bold truncate">${esc(a.name)}</span><span class="block text-[11px] text-slate-400">${a.who ? esc(a.who) + ' · ' : ''}${a.last ? 'last ' + fmtDay(a.last) : 'never logged'}${a.every ? ` · every ${a.every < 1 ? Math.round(a.every * 4.35) + ' weeks' : a.every + ' month' + (a.every > 1 ? 's' : '')}` : ''}</span></span><span class="text-right text-xs font-bold ${d == null ? 'text-slate-400' : d < 0 ? 'text-rose-500' : d <= 30 ? 'text-amber-600' : 'text-slate-500'}">${d == null ? '—' : d < 0 ? `${-d}d overdue` : a.next ? `Booked ${fmtDay(n)}` : `Due ${fmtDay(n)}`}</span></button>`; }).join('') || '<p class="text-sm text-slate-400 py-4 text-center">Keep track of check-ups so they don\'t slip for years.</p>'}
                    <button onclick="app.openAppt()" class="${this._btnCls} text-sm mt-3">+ Add appointment</button>
                </div>
                <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">Common check-ups</h3>${APPT_TYPES.filter(([n]) => !this.care.appts.some(a => a.name === n)).map(([n, e]) => `<button onclick="app.care.appts.push({id:'${uid()}'+Math.random().toString(36).slice(2,5),name:${esc(JSON.stringify(n))},every:${e},last:'',next:''});app._saveCare('appts');app._careChanged()" class="w-full text-left text-sm py-1.5 hover:text-pink-600">+ ${esc(n)}</button>`).join('')}</section>
            </div>`;
        },
        openAppt(id) {
            const a = this.care.appts.find(x => x.id === id) || { name: '', who: '', every: 12, last: '', next: '', time: '09:00', notes: '' };
            const isEdit = !!a.id;
            this.lifeModal(isEdit ? esc(a.name) : 'Add appointment', `
                ${this._field('What', `<input id="ap-n" class="${this._inputCls}" value="${esc(a.name)}" placeholder="Dentist cleaning">`)}
                <div class="grid grid-cols-2 gap-3">
                    ${this._field('Doctor / place', `<input id="ap-w" class="${this._inputCls}" value="${esc(a.who || '')}">`)}
                    ${this._field('Repeat every (months)', `<input id="ap-e" type="number" min="0" step="0.25" class="${this._inputCls}" value="${esc(a.every)}">`)}
                    ${this._field('Last visit', `<input id="ap-l" type="date" class="${this._inputCls}" value="${esc(a.last || '')}">`)}
                    ${this._field('Next booked', `<input id="ap-x" type="date" class="${this._inputCls}" value="${esc(a.next || '')}">`)}
                </div>
                ${this._field('Notes / phone', `<input id="ap-no" class="${this._inputCls}" value="${esc(a.notes || '')}">`)}
                <label class="flex items-center gap-2 mb-2 text-sm"><input id="ap-cal" type="checkbox" class="w-4 h-4 accent-pink-500"> Put the booked date on my calendar</label>
                <div class="flex justify-between gap-2 mt-4">${isEdit ? `<span class="flex gap-3"><button id="ap-del" class="text-red-500 font-bold text-sm">Delete</button><button id="ap-went" class="text-emerald-600 font-bold text-sm">✓ I went today</button></span>` : '<span></span>'}<div class="flex gap-2"><button onclick="app.closeLifeModal()" class="${this._ghostBtnCls}">Cancel</button><button id="ap-s" class="${this._btnCls}">Save</button></div></div>`, w => {
                const q = s => w.querySelector(s);
                if (isEdit) {
                    q('#ap-del').onclick = () => { this.care.appts = this.care.appts.filter(x => x.id !== a.id); this._saveCare('appts'); this.closeLifeModal(); this._careChanged(); };
                    q('#ap-went').onclick = () => { a.last = todayStr(); a.next = ''; this._saveCare('appts'); this.closeLifeModal(); this._careChanged(); this._celebrate?.('Adulting achievement unlocked 🩺'); };
                }
                q('#ap-s').onclick = () => {
                    const name = q('#ap-n').value.trim();
                    if (!name) return q('#ap-n').focus();
                    const rec = isEdit ? a : { id: uid() };
                    Object.assign(rec, { name, who: q('#ap-w').value.trim(), every: parseFloat(q('#ap-e').value) || 0, last: q('#ap-l').value, next: q('#ap-x').value, notes: q('#ap-no').value.trim() });
                    if (q('#ap-cal').checked && rec.next && this.calEvents) {
                        this.calEvents.push({ id: uid(), title: `🩺 ${name}${rec.who ? ' — ' + rec.who : ''}`, start: rec.next, allDay: true, color: '#db2777' });
                        save('wd_cal_events', this.calEvents);
                    }
                    if (!isEdit) this.care.appts.push(rec);
                    this._saveCare('appts'); this.closeLifeModal(); this._careChanged(); this.lifeRefresh?.();
                };
            });
        },

        // ── Insights ───────────────────────────────────────────────
        _cv_insights() {
            const today = todayStr();
            const heat = {};
            const labels = [], pct = [], meds = [];
            for (let i = 90; i >= 1; i--) {
                const d = addDays(today, -i), p = this._careProgress(d);
                if (p.due) heat[d] = Math.round(p.pct * 100);
                if (i <= 30) { labels.push(parse(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })); pct.push(p.due ? Math.round(p.pct * 100) : null); meds.push(p.meds ? Math.round(p.medsDone / p.meds * 100) : null); }
            }
            const items = this.care.items.filter(i => i.sched !== 'prn' && !i.paused).map(i => ({ label: i.name, value: Math.round((this._adherence(i) ?? 0) * 100) })).sort((a, b) => a.value - b.value);
            const vals = Object.values(heat);
            const avg = vals.length ? Math.round(sum(vals) / vals.length) : null;
            const prn = this.care.items.filter(i => i.sched === 'prn' && (i.prnLog || []).length);
            const prnWeeks = Array.from({ length: 8 }, (_, i) => addDays(today, -7 * (7 - i) - parse(today).getDay()));
            return `
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                ${[['90-day average', avg == null ? '—' : avg + '%', 'of everything scheduled'], ['Dose streak', this._careStreak() + ' days', 'every dose taken'], ['Items tracked', this.care.items.length, `${this.care.items.filter(i => i.kind === 'skincare').length} skincare`], ['Routines', this.care.routines.length, `${sum(this.care.routines, r => r.steps.length)} steps`]].map(([l, v, s]) => `<div class="glass p-4 rounded-2xl"><div class="text-[11px] font-bold uppercase tracking-widest text-slate-400">${l}</div><div class="text-2xl font-black mt-1">${v}</div><div class="text-xs text-slate-400">${s}</div></div>`).join('')}
            </div>
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Consistency · last 13 weeks</h3>${V().heat(heat, { weeks: 13, levels: [25, 50, 75, 99], fmt: v => v ? v + '% done' : 'Nothing logged', lowLabel: '0%', highLabel: '100%', title: 'Daily self-care completion' })}</section>
                <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Last 30 days</h3>${V().line(labels, [{ name: 'Meds taken', values: meds, color: 'var(--vz-s5)' }, { name: 'Everything', values: pct, color: 'var(--vz-s1)' }], { money: false, unit: '%', title: 'Daily completion', empty: 'Check things off for a few days to see your trend' })}</section>
                <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">Adherence by item · 30 days</h3>${V().hbars(items, { money: false, unit: '%', color: 'var(--vz-s5)', empty: 'Add scheduled meds or products first' })}<p class="text-[11px] text-slate-400 mt-2">Lowest first — the ones that slip are worth a reminder or a new time slot.</p></section>
                <section class="glass p-5 rounded-2xl"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400 mb-3">As-needed use · per week</h3>${prn.length ? V().bars(prnWeeks.map(w => parse(w).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })), prn.slice(0, 4).map((it, k) => ({ name: it.name, values: prnWeeks.map(w => (it.prnLog || []).filter(t => t.slice(0, 10) >= w && t.slice(0, 10) < addDays(w, 7)).length) })), { money: false, title: 'As-needed doses per week', stacked: true }) + '<p class="text-[11px] text-slate-400 mt-2">Handy to show your doctor if you\'re reaching for something more often.</p>' : '<p class="text-sm text-slate-400">Log as-needed meds to see patterns.</p>'}</section>
            </div>`;
        }
    });
})();
