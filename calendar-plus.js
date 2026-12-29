// ═══════════════════════════════════════════════════════════════
// CALENDAR PLUS — v0.51: a smoother calendar that's easy to plan in
//
//   1. A fresh look — soft colour-tinted event chips with an accent
//      edge, a round "today" marker, tinted weekends, a calmer
//      toolbar with a segmented view switcher, a busy-bar on every day
//      showing how full it is, and gentle transitions when you change
//      month, week or view.
//   2. Type to add — one box that understands plain English:
//      “Lunch with Sam Fri 1pm for 1h #social”, “Dentist tomorrow
//      3:30pm”, “Gym every Mon 7am”, “Pay rent on the 1st” — with a
//      live preview of what will be created. Event or Task.
//   3. Click to create — click any day or drag across hours and a
//      small card appears right there: type a title, press Enter.
//      “More options” opens the full form.
//   4. Day panel — pick a day and see everything on it (events, tasks
//      you can tick off, chores, bills, life items), how much free time
//      is left, add a task to that day in one line, and move unfinished
//      tasks to tomorrow.
//   5. Drag to schedule — undated tasks sit in the sidebar; drag one
//      onto a day (or a time in week/day view) to schedule it. A mini
//      month with busy dots jumps anywhere.
//   6. Categories — Work, Personal, Health, Family, Social, Errands,
//      Focus and Travel, each with its colour and emoji; set one with
//      #work in the quick-add box or in the form; show/hide them with
//      the chips above the calendar.
//   7. Repeating events — daily, weekdays, weekly, every 2 weeks,
//      monthly or yearly, with an end date; skip a single date; they
//      appear on Today, in reminders and in the .ics export.
//   + Keyboard: ← → move, T today, M / W / D / A switch view, E add.
// ═══════════════════════════════════════════════════════════════
(() => {
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parse = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
    const todayStr = () => ymd(new Date());
    const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
    const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
    const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
    const fromMin = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
    const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: m ? '2-digit' : undefined }); };
    const fmtDay = s => parse(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const load = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch (e) { return fb; } };
    const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const esc = s => app.escapeHtml(String(s ?? ''));
    const typing = t => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

    const CATS = {
        work: { label: 'Work', e: '💼', c: '#6366f1', alias: 'work job office meeting' },
        personal: { label: 'Personal', e: '🙂', c: '#0ea5e9', alias: 'personal me home' },
        health: { label: 'Health', e: '🩺', c: '#10b981', alias: 'health doctor gym fitness workout dentist' },
        family: { label: 'Family', e: '👨‍👩‍👧', c: '#f97316', alias: 'family kids mom dad' },
        social: { label: 'Social', e: '🎉', c: '#ec4899', alias: 'social friends party date fun' },
        errands: { label: 'Errands', e: '🛒', c: '#ca8a04', alias: 'errand errands shopping chores' },
        focus: { label: 'Focus', e: '🎯', c: '#8b5cf6', alias: 'focus deep study learning' },
        travel: { label: 'Travel', e: '✈️', c: '#14b8a6', alias: 'travel trip flight vacation' }
    };
    const REPEAT = { daily: 'Every day', weekdays: 'Every weekday', weekly: 'Every week', biweekly: 'Every 2 weeks', monthly: 'Every month', yearly: 'Every year' };
    const DOWS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

    const css = `
    /* ── 1. Look ─────────────────────────────────────────────── */
    #cal-root{--fc-border-color:rgba(148,163,184,.22);--fc-today-bg-color:transparent;--fc-event-border-color:transparent}
    #cal-root .fc{font-size:.85rem}
    #cal-root .fc-toolbar.fc-header-toolbar{margin-bottom:.9rem;gap:.5rem;flex-wrap:wrap}
    #cal-root .fc-toolbar-title{font-size:1.35rem;font-weight:900;letter-spacing:-.01em}
    #cal-root .fc-button{background:rgba(255,255,255,.65);color:#334155;border:1px solid rgba(148,163,184,.35);border-radius:.8rem !important;font-weight:700;padding:.4rem .75rem;transition:background .15s,color .15s,transform .1s}
    .dark #cal-root .fc-button{background:rgba(30,41,59,.7);color:#e2e8f0;border-color:rgba(71,85,105,.6)}
    #cal-root .fc-button:hover{background:#eef2ff;color:#4338ca}
    .dark #cal-root .fc-button:hover{background:#312e81;color:#fff}
    #cal-root .fc-button:active{transform:scale(.97)}
    #cal-root .fc-button-group{gap:.2rem;background:rgba(148,163,184,.14);padding:.2rem;border-radius:.95rem}
    #cal-root .fc-button-group .fc-button{border:0;background:transparent;margin:0 !important}
    #cal-root .fc-button-group .fc-button.fc-button-active,#cal-root .fc-button-primary:not(:disabled).fc-button-active{background:#fff;color:#4338ca;box-shadow:0 1px 4px rgba(15,23,42,.12) !important}
    .dark #cal-root .fc-button-group .fc-button.fc-button-active{background:#4f46e5;color:#fff}
    #cal-root .fc-today-button:disabled{opacity:.45}
    #cal-root .fc-scrollgrid{border-radius:1.1rem;overflow:hidden;border:1px solid var(--fc-border-color)}
    #cal-root .fc-col-header-cell{padding:.45rem 0;background:rgba(148,163,184,.07)}
    #cal-root .fc-col-header-cell-cushion{font-size:.72rem;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:#64748b}
    #cal-root .fc-day-sat,#cal-root .fc-day-sun{background:rgba(148,163,184,.05)}
    #cal-root .fc-daygrid-day{transition:background .15s}
    #cal-root .fc-daygrid-day:hover{background:rgba(99,102,241,.05)}
    #cal-root .fc-daygrid-day.cal-sel{background:rgba(99,102,241,.09);box-shadow:inset 0 0 0 2px rgba(99,102,241,.45)}
    #cal-root .fc-daygrid-day-top{flex-direction:row;padding:.3rem .35rem 0}
    #cal-root .fc-daygrid-day-number{font-weight:700;font-size:.8rem;width:1.75rem;height:1.75rem;display:flex;align-items:center;justify-content:center;border-radius:999px;padding:0}
    #cal-root .fc-day-today .fc-daygrid-day-number{background:#4f46e5;color:#fff !important}
    #cal-root .fc-day-today .fc-col-header-cell-cushion{color:#4f46e5}
    #cal-root .fc-day-other .fc-daygrid-day-number{opacity:.4}
    #cal-root .cal-load{position:absolute;right:.45rem;top:.65rem;width:28%;height:4px;border-radius:999px;background:rgba(148,163,184,.25);overflow:hidden;pointer-events:none}
    #cal-root .cal-load i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#34d399,#f59e0b 70%,#f43f5e)}
    #cal-root .fc-daygrid-day-frame{position:relative}
    #cal-root .fc-timegrid .cal-load{display:none}
    #cal-root .fc-event{border-radius:.55rem;border:0;box-shadow:none;transition:transform .12s,box-shadow .12s,filter .12s}
    #cal-root .fc-event:hover{transform:translateY(-1px);box-shadow:0 6px 16px -8px rgba(15,23,42,.45);filter:saturate(1.1)}
    #cal-root .fc-daygrid-event{margin:1px 4px 2px;padding:1px 2px}
    #cal-root .wd-soft{background:color-mix(in srgb,var(--ev) 16%,transparent) !important;border-left:3px solid var(--ev) !important;color:inherit !important}
    .dark #cal-root .wd-soft{background:color-mix(in srgb,var(--ev) 28%,transparent) !important}
    #cal-root .wd-soft .fc-event-main,#cal-root .wd-soft .fc-event-title,#cal-root .wd-soft .fc-event-time{color:inherit !important}
    #cal-root .fc-daygrid-dot-event .fc-daygrid-event-dot{border-color:var(--ev,#6366f1)}
    #cal-root .ce{display:flex;gap:.3rem;align-items:baseline;min-width:0;overflow:hidden;padding:1px 3px;line-height:1.25}
    #cal-root .ce b{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #cal-root .fc-daygrid-day-frame{container-type:inline-size}
    #cal-root .fc-daygrid-event .ce b{flex:1 1 auto;min-width:0}
    @container (max-width:150px){#cal-root .fc-daygrid-event .ce small,#cal-root .fc-daygrid-event .ce .rep{display:none}}
    #cal-root .ce small{font-size:.7rem;opacity:.75;white-space:nowrap}
    #cal-root .fc-timegrid-event .ce{flex-direction:column;align-items:flex-start;gap:0;padding:2px 4px}
    #cal-root .ce .rep{opacity:.6;font-size:.7rem}
    #cal-root .fc-timegrid-slot{height:2.6em}
    #cal-root .fc-timegrid-slot-label-cushion{font-size:.7rem;color:#94a3b8;font-weight:600}
    #cal-root .fc-timegrid-now-indicator-line{border-width:2px 0 0;border-color:#ef4444}
    #cal-root .fc-timegrid-now-indicator-arrow{border-color:#ef4444}
    #cal-root .fc-highlight{background:rgba(99,102,241,.16);border-radius:.6rem}
    #cal-root .fc-list{border-radius:1rem;overflow:hidden}
    #cal-root .fc-list-event:hover td{background:rgba(99,102,241,.07)}
    #cal-root .fc-more-link{font-weight:700;color:#4f46e5;font-size:.72rem;margin-left:4px}
    #cal-root .fc-popover{border-radius:1rem;overflow:hidden;box-shadow:0 20px 50px -20px rgba(15,23,42,.45)}
    #cal-root .fc-view-harness{transition:opacity .22s ease,transform .22s ease}
    #cal-root.cal-anim .fc-view-harness{opacity:0;transform:translateY(6px)}
    @media (prefers-reduced-motion:reduce){#cal-root .fc-view-harness,#cal-root .fc-event{transition:none}}
    @media (max-width:640px){#cal-root .fc-toolbar-title{font-size:1.05rem}#cal-root .fc-button{padding:.3rem .5rem;font-size:.75rem}#cal-root .cal-load{width:40%}}
    /* chips, quick add, side panel */
    .cal-chip{display:inline-flex;align-items:center;gap:.4rem;padding:.35rem .7rem;border-radius:999px;font-size:.72rem;font-weight:800;background:rgba(255,255,255,.6);border:1px solid rgba(148,163,184,.3);transition:opacity .15s,background .15s}
    .dark .cal-chip{background:rgba(30,41,59,.6);border-color:rgba(71,85,105,.6)}
    .cal-chip:hover{background:#eef2ff}.dark .cal-chip:hover{background:#312e81}
    .cal-chip .dot{width:.6rem;height:.6rem;border-radius:999px;display:inline-block}
    .cal-chip.off{opacity:.4}
    @media (max-width:1023px){.cal-filters{flex-wrap:nowrap !important;overflow-x:auto;scrollbar-width:none;margin-left:-.25rem;margin-right:-.25rem;padding:0 .25rem}.cal-filters::-webkit-scrollbar{display:none}.cal-filters #cal-cats{flex-wrap:nowrap !important}.cal-chip{flex-shrink:0}.cal-quick{padding:.4rem}.cal-quick #cal-quick-in{min-width:0;flex-basis:100%;order:3}.cal-quick #cal-quick-go{order:2;margin-left:auto}.cal-quick #cal-quick-preview{order:4}}
    .cal-kind button{padding:.35rem .7rem;border-radius:.6rem;font-size:.8rem;font-weight:800;color:#64748b}
    .cal-kind button.on{background:#fff;color:#4338ca;box-shadow:0 1px 3px rgba(15,23,42,.15)}
    .dark .cal-kind button.on{background:#4f46e5;color:#fff}
    .cal-quick{transition:box-shadow .15s}
    .cal-quick:focus-within{box-shadow:0 0 0 3px rgba(99,102,241,.35)}
    .cal-preview{display:flex;flex-wrap:wrap;gap:.3rem}
    .cal-preview span{background:rgba(99,102,241,.1);color:#4338ca;font-weight:700;border-radius:999px;padding:.15rem .5rem}
    .dark .cal-preview span{background:rgba(99,102,241,.25);color:#c7d2fe}
    .cal-card{border-radius:1.4rem;padding:1rem}
    .cal-mini{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}
    .cal-mini .h{font-size:.62rem;font-weight:800;color:#94a3b8;padding:.2rem 0}
    .cal-mini button{position:relative;font-size:.75rem;font-weight:600;aspect-ratio:1;border-radius:.6rem;transition:background .12s}
    .cal-mini button:hover{background:rgba(99,102,241,.1)}
    .cal-mini button.o{opacity:.35}
    .cal-mini button.t{color:#4f46e5;font-weight:900}
    .cal-mini button.s{background:#4f46e5;color:#fff}
    .cal-mini button.inv{background:rgba(99,102,241,.08)}
    .cal-mini button .dots{position:absolute;bottom:3px;left:50%;transform:translateX(-50%);display:flex;gap:2px}
    .cal-mini button .dots i{width:3px;height:3px;border-radius:9px;background:currentColor;opacity:.55}
    .cal-item{display:flex;align-items:center;gap:.6rem;padding:.45rem .4rem;border-radius:.75rem;transition:background .12s}
    .cal-item:hover{background:rgba(148,163,184,.12)}
    .cal-item .bar{width:4px;align-self:stretch;border-radius:9px;flex-shrink:0}
    .cal-drag{cursor:grab;touch-action:none}
    .cal-drag:active{cursor:grabbing}
    .fc-event-dragging,.cal-drag.fc-event-mirror{opacity:.85}
    #cal-pop{position:fixed;z-index:380;width:min(340px,92vw);border-radius:1.2rem;padding:.9rem;box-shadow:0 24px 60px -20px rgba(15,23,42,.5);animation:calPop .14s ease-out}
    @keyframes calPop{from{opacity:0;transform:translateY(6px) scale(.98)}to{opacity:1;transform:none}}
    `;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

    // ── Natural-language parsing for the quick-add box ───────────────
    const parseQuick = (raw, kindHint) => {
        let s = ' ' + raw.trim() + ' ';
        const today = todayStr();
        const out = { kind: kindHint || 'event', title: '', date: null, start: null, end: null, allDay: true, cat: '', repeat: null, chips: [] };
        if (/^\s*(task|todo|to-do)\s*:?\s+/i.test(s)) { out.kind = 'task'; s = s.replace(/^\s*(task|todo|to-do)\s*:?\s+/i, ' '); }
        // #category
        s = s.replace(/\s#([\w-]+)/g, (m, tag) => {
            const t = tag.toLowerCase();
            const hit = Object.entries(CATS).find(([k, c]) => k === t || c.alias.split(' ').includes(t));
            if (hit) { out.cat = hit[0]; return ' '; }
            return m;
        });
        // repeat
        const rp = [
            [/\s(every\s?day|daily)\b/i, 'daily'], [/\s(every\s?weekday|weekdays)\b/i, 'weekdays'],
            [/\severy\s(other|2nd|second)\s?week\b|\s(bi-?weekly|every 2 weeks)\b/i, 'biweekly'],
            [/\s(every\s?week|weekly)\b/i, 'weekly'], [/\s(every\s?month|monthly)\b/i, 'monthly'], [/\s(every\s?year|yearly|annually)\b/i, 'yearly']
        ];
        for (const [re, f] of rp) if (re.test(s)) { out.repeat = { freq: f }; s = s.replace(re, ' '); break; }
        const everyDow = s.match(/\severy\s(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\b/i);
        if (everyDow) { out.repeat = { freq: 'weekly' }; const i = DOWS.indexOf(everyDow[1].slice(0, 3).toLowerCase()); let d = today; while (parse(d).getDay() !== i) d = addDays(d, 1); out.date = d; s = s.replace(everyDow[0], ' '); }
        // duration: for 1h / for 90 min / for 2 hours
        let dur = null;
        s = s.replace(/\sfor\s(\d+(?:\.\d+)?)\s?(h|hr|hrs|hours?|m|min|mins|minutes?)\b/i, (m, n, u) => { dur = /^h/i.test(u) ? Math.round(parseFloat(n) * 60) : parseInt(n, 10); return ' '; });
        // time range 1-2pm / 1pm-3pm / 13:00-14:30
        const T = '(\\d{1,2})(?::(\\d{2}))?\\s?(am|pm|a|p)?';
        const toHM = (h, m, ap, apFallback) => { h = parseInt(h, 10); m = parseInt(m || '0', 10); ap = (ap || apFallback || '').toLowerCase(); if (ap.startsWith('p') && h < 12) h += 12; if (ap.startsWith('a') && h === 12) h = 0; if (!ap && h >= 1 && h <= 6) h += 12; return h > 23 || m > 59 ? null : `${pad(h)}:${pad(m)}`; };
        const range = s.match(new RegExp(`\\s(?:from\\s)?${T}\\s?(?:-|–|to|until)\\s?${T}(?=\\s)`, 'i'));
        if (range && (range[3] || range[6] || range[2] || range[5])) {
            out.start = toHM(range[1], range[2], range[3], range[6]); out.end = toHM(range[4], range[5], range[6]);
            s = s.replace(range[0], ' ');
        } else {
            const at = s.match(new RegExp(`\\s(?:at\\s|@\\s?)?${T}(?=\\s)`, 'i'));
            if (at && (at[3] || at[2] || /\s(at|@)\s?\d/i.test(at[0]))) { out.start = toHM(at[1], at[2], at[3]); s = s.replace(at[0], ' '); }
            const word = s.match(/\s(noon|midday|midnight|morning|afternoon|evening|tonight)\b/i);
            if (!out.start && word) { out.start = { noon: '12:00', midday: '12:00', midnight: '00:00', morning: '09:00', afternoon: '14:00', evening: '18:00', tonight: '19:00' }[word[1].toLowerCase()]; if (word[1].toLowerCase() === 'tonight') out.date = out.date || today; s = s.replace(word[0], ' '); }
        }
        // date
        const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
        const rel = s.match(/\s(today|tod|tomorrow|tmr|tmrw|day after tomorrow)\b/i);
        if (rel) { const w = rel[1].toLowerCase(); out.date = w.startsWith('day') ? addDays(today, 2) : w.startsWith('tod') ? today : addDays(today, 1); s = s.replace(rel[0], ' '); }
        const inN = s.match(/\sin\s(\d+)\s(days?|weeks?)\b/i);
        if (!out.date && inN) { out.date = addDays(today, parseInt(inN[1], 10) * (/^w/i.test(inN[2]) ? 7 : 1)); s = s.replace(inN[0], ' '); }
        const dow = s.match(/\s(?:on\s)?(next\s)?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\b/i);
        if (!out.date && dow) { const i = DOWS.indexOf(dow[2].slice(0, 3).toLowerCase()); let d = addDays(today, 1); while (parse(d).getDay() !== i) d = addDays(d, 1); if (dow[1]) d = addDays(d, 7); out.date = d; s = s.replace(dow[0], ' '); }
        const md = s.match(new RegExp(`\\s(?:on\\s)?(${months.join('|')})[a-z]*\\.?\\s(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s(\\d{4}))?\\b`, 'i')) || s.match(new RegExp(`\\s(?:on\\s)?(\\d{1,2})(?:st|nd|rd|th)?\\s(?:of\\s)?(${months.join('|')})[a-z]*\\b`, 'i'));
        if (!out.date && md) {
            const isMonFirst = isNaN(parseInt(md[1], 10));
            const mo = months.indexOf((isMonFirst ? md[1] : md[2]).slice(0, 3).toLowerCase()), day = parseInt(isMonFirst ? md[2] : md[1], 10);
            let y = md[3] ? parseInt(md[3], 10) : new Date().getFullYear();
            let d = ymd(new Date(y, mo, day)); if (!md[3] && d < today) d = ymd(new Date(y + 1, mo, day));
            out.date = d; s = s.replace(md[0], ' ');
        }
        const slash = s.match(/\s(?:on\s)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
        if (!out.date && slash) { let y = slash[3] ? (slash[3].length === 2 ? 2000 + +slash[3] : +slash[3]) : new Date().getFullYear(); let d = ymd(new Date(y, +slash[1] - 1, +slash[2])); if (!slash[3] && d < today) d = ymd(new Date(y + 1, +slash[1] - 1, +slash[2])); out.date = d; s = s.replace(slash[0], ' '); }
        const nth = s.match(/\s(?:on\s)?the\s(\d{1,2})(?:st|nd|rd|th)\b/i);
        if (!out.date && nth) { const n = +nth[1]; const t = parse(today); let d = ymd(new Date(t.getFullYear(), t.getMonth(), n)); if (d < today) d = ymd(new Date(t.getFullYear(), t.getMonth() + 1, n)); out.date = d; s = s.replace(nth[0], ' '); }
        out.title = s.replace(/\s(on|at|for|from)\s*$/i, ' ').replace(/\s+/g, ' ').trim();
        out.title = out.title.charAt(0).toUpperCase() + out.title.slice(1);
        if (out.start) {
            out.allDay = false;
            if (!out.end) out.end = fromMin(Math.min(toMin(out.start) + (dur || 60), 23 * 60 + 59));
        }
        if (!out.date) out.date = out.start && out.start < hm(new Date()) && !out.repeat ? addDays(today, 1) : today;
        if (out.kind === 'task' && out.repeat) out.repeat = null;
        return out;
    };

    // Occurrences of a repeating event between two dates (inclusive).
    const occurrences = (e, from, to) => {
        const r = e.repeat;
        if (!r || !r.freq) return [];
        const base = e.start.slice(0, 10);
        const span = e.end ? Math.max(0, diffDays(base, e.end.slice(0, 10))) : 0;
        const until = r.until && r.until < to ? r.until : to;
        const skip = new Set(r.skip || []);
        const out = [];
        let d = base, n = 0;
        const step = x => {
            const dt = parse(x);
            if (r.freq === 'daily') dt.setDate(dt.getDate() + 1);
            else if (r.freq === 'weekdays') { do { dt.setDate(dt.getDate() + 1); } while (dt.getDay() === 0 || dt.getDay() === 6); }
            else if (r.freq === 'weekly') dt.setDate(dt.getDate() + 7);
            else if (r.freq === 'biweekly') dt.setDate(dt.getDate() + 14);
            else if (r.freq === 'monthly') { const day = parse(base).getDate(); dt.setDate(1); dt.setMonth(dt.getMonth() + 1); dt.setDate(Math.min(day, new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate())); }
            // Yearly keeps the start's month and day; Feb 29 falls on Feb 28 in other years,
            // as Bills does and as the .ics export tells other calendar apps.
            else if (r.freq === 'yearly') { const b = parse(base), y = dt.getFullYear() + 1; return ymd(new Date(y, b.getMonth(), Math.min(b.getDate(), new Date(y, b.getMonth() + 1, 0).getDate()))); }
            return ymd(dt);
        };
        // Jump close to the window for daily-ish rules so long series stay fast.
        if ((r.freq === 'daily' || r.freq === 'weekly' || r.freq === 'biweekly') && from > base) {
            const k = r.freq === 'daily' ? 1 : r.freq === 'weekly' ? 7 : 14;
            const jumps = Math.floor((diffDays(base, from) - span) / k);
            if (jumps > 1) d = addDays(base, (jumps - 1) * k);
        }
        while (d <= until && n++ < 2000) {
            if (addDays(d, span) >= from && !skip.has(d) && !(r.freq === 'weekdays' && [0, 6].includes(parse(d).getDay()))) out.push(d);
            d = step(d);
        }
        return out;
    };

    const orig = { _calFeed: app._calFeed, _eventsOn: app._eventsOn, _reminderDue: app._reminderDue, renderTasks: app.renderTasks, onLifeTab: app.onLifeTab, initLife: app.initLife, toggleCalLayer: app.toggleCalLayer };

    Object.assign(app, {
        _calDay: null,
        _calPrefs() { return Object.assign({ hiddenCats: [], dayStart: '09:00', dayEnd: '18:00' }, load('wd_cal_prefs', {})); },
        _calSavePrefs(p) { save('wd_cal_prefs', p); },
        calParse: (t, k) => parseQuick(t, k),

        // ── 6 & 7. Feed: categories filter + repeating events ───────
        _calFeed(start, end) {
            let out = orig._calFeed.call(this, start, end);
            const hidden = new Set(this._calPrefs().hiddenCats);
            const from = ymd(start), to = addDays(ymd(end), -1);
            if (this.calLayers?.event) this.calEvents.filter(e => e.repeat).forEach(e => {
                const time = e.allDay ? '' : e.start.slice(10);
                const endTime = !e.allDay && e.end ? e.end.slice(10) : '';
                const span = e.end ? Math.max(0, diffDays(e.start, e.end)) : 0;
                occurrences(e, from, to).forEach(d => out.push({
                    id: `r-${e.id}-${d}`, title: e.title, allDay: !!e.allDay,
                    start: d + time, end: e.allDay ? (span ? addDays(addDays(d, span), 1) : undefined) : (endTime ? addDays(d, span) + endTime : undefined),
                    backgroundColor: e.color || '#6366f1', borderColor: e.color || '#6366f1', startEditable: false, durationEditable: false,
                    extendedProps: { kind: 'event', ref: e.id, occ: d, repeat: e.repeat.freq, tip: e.notes || '', cat: e.cat || '' }
                }));
            });
            if (hidden.size) out = out.filter(ev => !(ev.extendedProps && ev.extendedProps.kind === 'event' && hidden.has(ev.extendedProps.cat || 'none')));
            return out;
        },
        _eventsOn(date) {
            const base = orig._eventsOn.call(this, date).filter(e => !e.repeat);
            this.calEvents.filter(e => e.repeat).forEach(e => {
                const occ = occurrences(e, date, date);
                if (occ.length) {
                    const span = e.end ? diffDays(e.start, e.end) : 0;
                    base.push(Object.assign({}, e, { start: occ[0] + (e.allDay ? '' : e.start.slice(10)), end: e.end ? addDays(occ[0], span) + (e.allDay ? '' : e.end.slice(10)) : '', _occ: occ[0] }));
                }
            });
            return base.sort((a, b) => (a.allDay ? '0' : a.start).localeCompare(b.allDay ? '0' : b.start));
        },
        _reminderDue() {
            const due = orig._reminderDue ? orig._reminderDue.call(this) : [];
            try {
                if (!this._reminderPrefs || !this._reminderPrefs().on) return due;
                const now = Date.now(), today = todayStr(), lead = (this._reminderPrefs().lead || 10) * 60000;
                this.calEvents.filter(e => e.repeat && !e.allDay).forEach(e => {
                    if (!occurrences(e, today, today).length) return;
                    const ts = new Date(`${today}${e.start.slice(10)}`).getTime();
                    if (now >= ts - lead && now < ts + 30 * 60000) due.push({ key: `event-${e.id}-${today}`, title: `📅 ${e.title}`, body: ts > now ? `Starts at ${fmtTime(e.start.slice(11, 16))}` : 'Starting now', tab: 'calendar' });
                });
            } catch (err) {}
            return due;
        },
        _calCatField(e) {
            return this._field('Category', `<div class="flex flex-wrap gap-1.5" id="ev-cats">${Object.entries(CATS).map(([k, c]) => `<button type="button" data-cat="${k}" class="cal-chip ${e.cat === k ? '' : 'off'}" style="${e.cat === k ? `background:${c.c};color:#fff;border-color:${c.c}` : ''}"><span class="dot" style="background:${c.c}"></span>${c.e} ${c.label}</button>`).join('')}</div>`);
        },
        _calRepeatField(e) {
            const r = e.repeat || {};
            return `<div class="grid grid-cols-2 gap-3">${this._field('Repeats', `<select id="ev-repeat" class="${this._inputCls}"><option value="">Doesn't repeat</option>${Object.entries(REPEAT).map(([k, v]) => `<option value="${k}" ${r.freq === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}<div id="ev-until-wrap" class="${r.freq ? '' : 'invisible'}">${this._field('Until (optional)', `<input id="ev-until" type="date" class="${this._inputCls}" value="${esc(r.until || '')}">`)}</div></div>`;
        },
        _calModalMount(wrap, e, setColor) {
            let cat = e.cat || '';
            wrap._calCat = () => cat;
            wrap.querySelectorAll('#ev-cats [data-cat]').forEach(b => b.onclick = () => {
                cat = cat === b.dataset.cat ? '' : b.dataset.cat;
                wrap.querySelectorAll('#ev-cats [data-cat]').forEach(x => { const on = x.dataset.cat === cat, c = CATS[x.dataset.cat].c; x.classList.toggle('off', !on); x.style.cssText = on ? `background:${c};color:#fff;border-color:${c}` : ''; });
                if (cat) {
                    setColor(CATS[cat].c);
                    wrap.querySelectorAll('.ev-color').forEach(x => { const on = x.dataset.color.toLowerCase() === CATS[cat].c; x.classList.toggle('ring-2', on); x.classList.toggle('ring-indigo-500', on); });
                }
            });
            const rs = wrap.querySelector('#ev-repeat');
            if (rs) rs.onchange = () => wrap.querySelector('#ev-until-wrap').classList.toggle('invisible', !rs.value);
            if (e.kind === 'task') { const t = wrap.querySelector('[data-kind="task"]'); t && t.click(); }
        },
        _calReadExtra(wrap, rec) {
            rec.cat = wrap._calCat ? wrap._calCat() : (rec.cat || '');
            const f = wrap.querySelector('#ev-repeat')?.value;
            if (f) rec.repeat = Object.assign({}, rec.repeat || {}, { freq: f, until: wrap.querySelector('#ev-until').value || '' });
            else delete rec.repeat;
        },
        skipOccurrence(id, d) {
            const e = this.calEvents.find(x => x.id === id);
            if (!e || !e.repeat) return;
            e.repeat.skip = [...new Set([...(e.repeat.skip || []), d])];
            this._saveEvents(); this.closeLifeModal(); this.lifeRefresh();
            this.offerUndo ? this.offerUndo(`Skipped ${fmtDay(d)}`, () => { e.repeat.skip = e.repeat.skip.filter(x => x !== d); this._saveEvents(); this.lifeRefresh(); }) : this.showToast(`Skipped ${fmtDay(d)}`);
        },
        duplicateEvent(id) {
            const e = this.calEvents.find(x => x.id === id);
            if (!e) return;
            const c = JSON.parse(JSON.stringify(e)); c.id = uid(); c.title = e.title + ' (copy)';
            this.calEvents.push(c); this._saveEvents(); this.closeLifeModal(); this.lifeRefresh();
            this.openEventModal(c);
        },
        calEventClick(info) {
            const x = info.event.extendedProps;
            if (x.kind === 'event' && x.occ) {
                const e = this.calEvents.find(v => v.id === x.ref);
                if (e) this.openEventModal(Object.assign({}, e, { _occ: x.occ }));
                return true;
            }
            this._closePop();
            return false;
        },

        // ── 1. Look ────────────────────────────────────────────────
        calEventDidMount(info) {
            const ev = info.event, x = ev.extendedProps || {};
            const col = ev.backgroundColor || (x.cat && CATS[x.cat]?.c) || '#6366f1';
            info.el.style.setProperty('--ev', col);
            if (x.kind === 'event' || x.kind === 'task' || x.kind === 'life' || x.kind === 'bill') info.el.classList.add('wd-soft');
        },
        calEventContent(arg) {
            const ev = arg.event, x = ev.extendedProps || {};
            if (arg.view.type.startsWith('list')) return { html: `<span>${esc(ev.title)}</span>` };
            const c = x.kind === 'event' ? CATS[x.cat] : null;
            const grid = arg.view.type.startsWith('timeGrid');
            const t = !ev.allDay && arg.timeText ? arg.timeText.replace(/\s?([ap])m/gi, (m0, ap) => ap.toLowerCase()) : '';
            const time = t ? `<small>${esc(t)}</small>` : '';
            const title = `<b>${c ? c.e + ' ' : ''}${esc(ev.title)}</b>`;
            return { html: `<div class="ce">${grid ? title + time : title + time}${x.repeat ? '<span class="rep" title="Repeats">↻</span>' : ''}</div>` };
        },
        calEventsSet() {
            clearTimeout(this._calLoadT);
            this._calLoadT = setTimeout(() => this._calPaintLoad(), 30);
        },
        _calPaintLoad() {
            if (!this._calendar) return;
            const mins = {};
            this._calendar.getEvents().forEach(ev => {
                const x = ev.extendedProps || {};
                if (x.kind === 'none') return;
                const d = ymd(ev.start);
                const m = ev.allDay ? (x.kind === 'chores-day' ? 30 : 20) : Math.max(15, ((ev.end || new Date(ev.start.getTime() + 3600000)) - ev.start) / 60000);
                mins[d] = (mins[d] || 0) + m;
            });
            document.querySelectorAll('#cal-root .fc-daygrid-day[data-date]').forEach(cell => {
                const d = cell.dataset.date, m = mins[d] || 0;
                const frame = cell.querySelector('.fc-daygrid-day-frame');
                if (!frame) return;
                let bar = frame.querySelector('.cal-load');
                if (!m) { bar?.remove(); return; }
                if (!bar) { bar = document.createElement('div'); bar.className = 'cal-load'; bar.innerHTML = '<i></i>'; frame.appendChild(bar); }
                bar.querySelector('i').style.width = Math.min(100, m / 480 * 100) + '%';
                bar.title = `About ${m >= 60 ? (m / 60).toFixed(m % 60 ? 1 : 0) + 'h' : m + 'm'} planned`;
                cell.classList.toggle('cal-sel', d === this._calDay);
            });
            document.querySelectorAll('#cal-root .fc-daygrid-day[data-date]').forEach(c => c.classList.toggle('cal-sel', c.dataset.date === this._calDay));
            this._calSub();
            this.renderCalSide();
        },
        calDatesSet(info) {
            const root = document.getElementById('cal-root');
            if (root && this._calAnimOK) { root.classList.add('cal-anim'); requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('cal-anim'))); }
            this._calAnimOK = true;
            const mid = new Date((info.start.getTime() + info.end.getTime()) / 2);
            this._calMini = ymd(new Date(mid.getFullYear(), mid.getMonth(), 1));
            if (!this._calDay || this._calDay < ymd(info.start) || this._calDay >= ymd(info.end)) {
                const t = todayStr();
                this._calDay = t >= ymd(info.start) && t < ymd(info.end) ? t : ymd(info.start.getDate() === 1 || info.view.type !== 'dayGridMonth' ? info.start : mid);
                if (info.view.type === 'dayGridMonth') this._calDay = t >= ymd(info.start) && t < ymd(info.end) && parse(t).getMonth() === mid.getMonth() ? t : ymd(new Date(mid.getFullYear(), mid.getMonth(), 1));
            }
            if (info.view.type === 'timeGridDay') this._calDay = ymd(info.start);
            this.renderCalSide();
        },
        _calSub() {
            const el = document.getElementById('cal-sub');
            if (!el || !this._calendar) return;
            const v = this._calendar.view;
            const evs = this._calendar.getEvents().filter(e => e.start >= v.activeStart && e.start < v.activeEnd);
            const n = k => evs.filter(e => e.extendedProps.kind === k).length;
            const booked = evs.filter(e => !e.allDay && e.extendedProps.kind === 'event').reduce((s, e) => s + ((e.end || e.start) - e.start) / 3600000, 0);
            const label = v.type === 'dayGridMonth' ? 'This month' : v.type === 'timeGridDay' ? 'This day' : 'This week';
            el.textContent = `${label}: ${n('event')} event${n('event') === 1 ? '' : 's'} · ${n('task')} task${n('task') === 1 ? '' : 's'}${booked ? ` · ${booked.toFixed(booked % 1 ? 1 : 0)}h booked` : ''}`;
        },

        // ── 3. Click to create ────────────────────────────────────
        calDateClick(info) {
            this.calSelectDay(ymd(info.date), false);
        },
        calSelect(info) {
            const allDay = info.allDay;
            const s = ymd(info.start), e = addDays(ymd(info.end), allDay ? -1 : 0);
            this.calSelectDay(s, false);
            this._openPop(info.jsEvent, { date: s, endDate: allDay && e > s ? e : '', allDay, startTime: allDay ? '' : hm(info.start), endTime: allDay ? '' : hm(info.end) });
            this._calendar.unselect();
            return true;
        },
        calNavDay(date) { this.calSelectDay(ymd(date), false); this._calendar.changeView('timeGridDay', date); },
        _closePop() { document.getElementById('cal-pop')?.remove(); },
        _openPop(jsEvent, p) {
            this._closePop();
            const pop = document.createElement('div');
            pop.id = 'cal-pop';
            pop.className = 'glass bg-white/95 dark:bg-slate-900/95';
            pop.setAttribute('role', 'dialog');
            pop.setAttribute('aria-label', 'Quick add');
            const when = `${parse(p.date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}${p.endDate ? ' – ' + fmtDay(p.endDate) : ''}${p.allDay ? '' : ' · ' + fmtTime(p.startTime) + '–' + fmtTime(p.endTime)}`;
            let kind = 'event', cat = '';
            pop.innerHTML = `
                <div class="flex items-center justify-between mb-2"><div class="text-xs font-bold text-slate-500">${esc(when)}</div><button class="cp-x p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700" aria-label="Close">✕</button></div>
                <div class="cal-kind flex p-1 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 mb-2 w-max"><button type="button" data-k="event" class="on">📅 Event</button><button type="button" data-k="task">☐ Task</button></div>
                <input class="cp-in ${this._inputCls}" placeholder="What's happening?" autocomplete="off">
                <div class="cp-cats flex flex-wrap gap-1 mt-2">${Object.entries(CATS).map(([k, c]) => `<button type="button" data-c="${k}" class="text-base w-8 h-8 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700" title="${c.label}">${c.e}</button>`).join('')}</div>
                <div class="flex justify-between items-center mt-3"><button class="cp-more text-xs font-bold text-indigo-500 hover:underline">More options…</button><button class="cp-save ${this._btnCls} !py-2 !px-4 text-sm">Save</button></div>`;
            document.body.appendChild(pop);
            const r = pop.getBoundingClientRect();
            const x = jsEvent ? jsEvent.clientX : innerWidth / 2, y = jsEvent ? jsEvent.clientY : innerHeight / 2;
            pop.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px';
            pop.style.top = (y + r.height + 20 > innerHeight ? Math.max(8, y - r.height - 12) : y + 12) + 'px';
            const inp = pop.querySelector('.cp-in');
            setTimeout(() => inp.focus(), 20);
            pop.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { kind = b.dataset.k; pop.querySelectorAll('[data-k]').forEach(x2 => x2.classList.toggle('on', x2 === b)); pop.querySelector('.cp-cats').style.display = kind === 'task' ? 'none' : ''; inp.focus(); });
            pop.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { cat = cat === b.dataset.c ? '' : b.dataset.c; pop.querySelectorAll('[data-c]').forEach(x2 => x2.style.background = x2.dataset.c === cat ? CATS[x2.dataset.c].c + '33' : ''); inp.focus(); });
            const go = () => {
                const t = inp.value.trim();
                if (!t) return inp.focus();
                this._closePop();
                if (kind === 'task') { this.tasks.push({ text: t, date: p.date, time: p.allDay ? '' : p.startTime, done: false, id: this._taskId() }); this.renderTasks(); this.showToast('Task added'); return; }
                const rec = { id: uid(), title: t, allDay: p.allDay, color: cat ? CATS[cat].c : '#6366f1', notes: '', cat };
                if (p.allDay) { rec.start = p.date; rec.end = p.endDate || ''; } else { rec.start = `${p.date}T${p.startTime}`; rec.end = `${p.date}T${p.endTime}`; }
                this.calEvents.push(rec); this._saveEvents(); this.lifeRefresh();
                this.showToast('Event added');
            };
            pop.querySelector('.cp-save').onclick = go;
            inp.onkeydown = e => { if (e.key === 'Enter') go(); if (e.key === 'Escape') this._closePop(); };
            pop.querySelector('.cp-x').onclick = () => this._closePop();
            pop.querySelector('.cp-more').onclick = () => { this._closePop(); this.openEventModal({ title: inp.value.trim(), date: p.date, endDate: p.endDate, allDay: p.allDay, startTime: p.startTime || '09:00', endTime: p.endTime || '10:00', cat, color: cat ? CATS[cat].c : undefined, kind }); };
            setTimeout(() => {
                const off = ev => { if (!pop.isConnected) return document.removeEventListener('pointerdown', off, true); if (!pop.contains(ev.target) && !ev.target.closest('.fc-daygrid-day, .fc-timegrid-slot, .fc-timegrid-col')) { this._closePop(); document.removeEventListener('pointerdown', off, true); } };
                document.addEventListener('pointerdown', off, true);
            }, 0);
        },

        // ── 4 & 5. Day panel, mini month, unscheduled tasks ───────
        calSelectDay(d, go = true) {
            this._calDay = d;
            if (go && this._calendar) {
                const v = this._calendar.view;
                if (d < ymd(v.activeStart) || d >= ymd(v.activeEnd) || v.type === 'timeGridDay') this._calendar.gotoDate(d);
            }
            document.querySelectorAll('#cal-root .fc-daygrid-day[data-date]').forEach(c => c.classList.toggle('cal-sel', c.dataset.date === d));
            this.renderCalSide();
        },
        calMiniMove(n) { const d = parse(this._calMini || todayStr()); d.setMonth(d.getMonth() + n, 1); this._calMini = ymd(d); this.renderCalSide(); },
        _dayItems(d) {
            const start = parse(d), end = parse(addDays(d, 1));
            return this._calFeed(start, end).filter(ev => {
                const s = String(ev.start).slice(0, 10);
                const e = ev.end ? String(ev.end).slice(0, 10) : s;
                return s === d || (s < d && (ev.allDay ? e > d : e >= d));
            }).sort((a, b) => (a.allDay ? '0' : String(a.start)).localeCompare(b.allDay ? '0' : String(b.start)));
        },
        _freeTime(d) {
            const p = this._calPrefs();
            const from = toMin(p.dayStart), to = toMin(p.dayEnd);
            const busy = this._dayItems(d).filter(ev => !ev.allDay && String(ev.start).length > 10).map(ev => {
                const s = toMin(String(ev.start).slice(11, 16));
                const e = ev.end && String(ev.end).slice(0, 10) === d ? toMin(String(ev.end).slice(11, 16)) : s + 60;
                return [Math.max(from, s), Math.min(to, e)];
            }).filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
            const free = [];
            let cur = from;
            if (d === todayStr()) { const n = new Date(); cur = Math.max(cur, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 15) * 15); }
            busy.forEach(([s, e]) => { if (s > cur) free.push([cur, s]); cur = Math.max(cur, e); });
            if (to > cur) free.push([cur, to]);
            return free.filter(([s, e]) => e - s >= 15);
        },
        calToggleTask(id) {
            const t = this.tasks.find(x => x.id === id);
            if (!t) return;
            if (this.todayToggleTask) this.todayToggleTask(id); else { t.done = !t.done; this.renderTasks(); }
        },
        calAddDayTask(e) {
            if (e && e.key !== 'Enter') return;
            const inp = document.getElementById('cal-day-add');
            const v = inp && inp.value.trim();
            if (!v) return;
            const p = parseQuick(v, 'task');
            const d = /\b(today|tomorrow|tmr|mon|tue|wed|thu|fri|sat|sun|\d{1,2}\/\d{1,2})/i.test(v) ? p.date : this._calDay || todayStr();
            this.tasks.push({ text: p.title || v, date: d, time: p.allDay ? '' : p.start, done: false, id: this._taskId() });
            inp.value = '';
            this.renderTasks();
            setTimeout(() => document.getElementById('cal-day-add')?.focus(), 30);
        },
        calRollover(d) {
            const list = this.tasks.filter(t => !t.done && t.date === d);
            if (!list.length) return;
            const to = d < todayStr() ? todayStr() : addDays(d, 1);
            const before = list.map(t => [t, t.date]);
            list.forEach(t => { t.date = to; });
            this.renderTasks();
            const msg = `Moved ${list.length} task${list.length > 1 ? 's' : ''} to ${to === todayStr() ? 'today' : fmtDay(to)}`;
            this.offerUndo ? this.offerUndo(msg, () => { before.forEach(([t, dd]) => { t.date = dd; }); this.renderTasks(); }) : this.showToast(msg);
        },
        calScheduleTask(id, d) { const t = this.tasks.find(x => x.id === id); if (!t) return; t.date = d || this._calDay || todayStr(); this.renderTasks(); this.showToast(`Scheduled for ${t.date === todayStr() ? 'today' : fmtDay(t.date)}`); },
        calDrop(info) {
            const id = info.draggedEl?.dataset?.taskId;
            if (!id) return;
            const t = this.tasks.find(x => String(x.id) === String(id));
            if (!t) return;
            t.date = ymd(info.date);
            t.time = info.allDay ? '' : hm(info.date);
            this.renderTasks();
            this.showToast(`📌 ${t.text} → ${fmtDay(t.date)}${t.time ? ' ' + fmtTime(t.time) : ''}`);
        },
        renderCalSide(force) {
            const aside = document.getElementById('cal-side');
            if (!aside || !this._lifeReady) return;
            let side = document.getElementById('cal-side-inner');
            if (!side) { side = document.createElement('div'); side.id = 'cal-side-inner'; side.className = 'flex flex-col gap-4'; aside.prepend(side); }
            if (!force && document.activeElement && document.activeElement.id === 'cal-day-add' && document.activeElement.value) return;
            const today = todayStr(), d = this._calDay || today;
            // Mini month
            const mm = this._calMini || ymd(new Date(parse(d).getFullYear(), parse(d).getMonth(), 1));
            const m0 = parse(mm), first = new Date(m0.getFullYear(), m0.getMonth(), 1);
            const gridStart = new Date(first); gridStart.setDate(1 - first.getDay());
            const gridEnd = new Date(gridStart); gridEnd.setDate(gridStart.getDate() + 42);
            const counts = {};
            this._calFeed(gridStart, gridEnd).forEach(ev => { if (ev.extendedProps?.kind === 'none') return; const k = String(ev.start).slice(0, 10); counts[k] = (counts[k] || 0) + 1; });
            const v = this._calendar?.view;
            const inView = x => v && x >= ymd(v.activeStart) && x < ymd(v.activeEnd);
            const cells = Array.from({ length: 42 }, (_, i) => {
                const dt = new Date(gridStart); dt.setDate(gridStart.getDate() + i);
                const k = ymd(dt), n = counts[k] || 0;
                return `<button onclick="app.calSelectDay('${k}')" class="${dt.getMonth() !== m0.getMonth() ? 'o' : ''} ${k === today ? 't' : ''} ${k === d ? 's' : inView(k) ? 'inv' : ''}" aria-label="${dt.toDateString()}${n ? `, ${n} items` : ''}">${dt.getDate()}${n ? `<span class="dots">${'<i></i>'.repeat(Math.min(3, n))}</span>` : ''}</button>`;
            }).join('');
            // Day panel
            const items = this._dayItems(d);
            const free = this._freeTime(d);
            const freeMin = free.reduce((s, [a, b]) => s + b - a, 0);
            const undone = this.tasks.filter(t => !t.done && t.date === d).length;
            const kindIcon = { event: '📅', task: '☐', chore: '🧹', 'chores-day': '🧹', bill: '💲', life: '✨' };
            const row = ev => {
                const x = ev.extendedProps || {};
                const col = ev.backgroundColor || '#6366f1';
                const time = !ev.allDay && String(ev.start).length > 10 ? fmtTime(String(ev.start).slice(11, 16)) : 'All day';
                if (x.kind === 'task') {
                    const t = this.tasks.find(tt => tt.id === x.ref);
                    return `<div class="cal-item"><span class="bar" style="background:${col}"></span><button onclick="app.calToggleTask(${x.ref})" class="w-5 h-5 shrink-0 rounded-md border-2 ${t?.done ? 'bg-sky-500 border-sky-500 text-white' : 'border-slate-300 dark:border-slate-600'} flex items-center justify-center text-[10px]" aria-label="Toggle task">${t?.done ? '✓' : ''}</button><button onclick="app.openTaskModal(${x.ref})" class="flex-1 min-w-0 text-left"><span class="block text-sm font-medium truncate ${t?.done ? 'line-through text-slate-400' : ''}">${esc(t?.text || ev.title)}</span><span class="block text-[11px] text-slate-400">${time}</span></button></div>`;
                }
                const click = x.kind === 'event' ? (x.occ ? `app.openEventModal(Object.assign({}, app.calEvents.find(e=>e.id==='${x.ref}'), {_occ:'${x.occ}'}))` : `app.openEventModal(app.calEvents.find(e=>e.id==='${x.ref}'))`) : x.kind === 'chores-day' ? `app.openChoreDay('${x.date}')` : x.kind === 'bill' ? `app.toggleBillPaid('${x.ref}','${x.date}')` : x.kind === 'life' ? `app.openLifeItem(${esc(JSON.stringify({ go: x.go }))})` : '';
                const c = CATS[x.cat];
                return `<button ${click ? `onclick="${click}"` : ''} class="cal-item w-full text-left"><span class="bar" style="background:${col}"></span><span class="flex-1 min-w-0"><span class="block text-sm font-medium truncate">${c ? c.e + ' ' : kindIcon[x.kind] && x.kind !== 'event' ? kindIcon[x.kind] + ' ' : ''}${esc(ev.title)}</span><span class="block text-[11px] text-slate-400">${time}${!ev.allDay && ev.end && String(ev.end).length > 10 ? '–' + fmtTime(String(ev.end).slice(11, 16)) : ''}${x.repeat ? ' · ↻ ' + REPEAT[x.repeat].toLowerCase() : ''}</span></span></button>`;
            };
            const inbox = this.tasks.filter(t => !t.done && !t.date);
            const dl = parse(d);
            side.innerHTML = `
                <section class="glass cal-card">
                    <div class="flex items-center justify-between mb-2"><button onclick="app.calSelectDay('${ymd(new Date(m0.getFullYear(), m0.getMonth(), 1))}')" class="font-black text-sm hover:text-indigo-500">${m0.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</button><span class="flex gap-1"><button onclick="app.calMiniMove(-1)" class="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700" aria-label="Previous month"><i data-lucide="chevron-left" class="w-4 h-4"></i></button><button onclick="app.calSelectDay('${today}')" class="px-2 text-[11px] font-bold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700">Today</button><button onclick="app.calMiniMove(1)" class="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700" aria-label="Next month"><i data-lucide="chevron-right" class="w-4 h-4"></i></button></span></div>
                    <div class="cal-mini">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => `<span class="h">${x}</span>`).join('')}${cells}</div>
                </section>
                <section class="glass cal-card">
                    <div class="flex items-start justify-between gap-2 mb-1">
                        <div><div class="text-[11px] font-bold uppercase tracking-widest ${d === today ? 'text-indigo-500' : 'text-slate-400'}">${d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : d === addDays(today, -1) ? 'Yesterday' : dl.toLocaleDateString(undefined, { weekday: 'long' })}</div><div class="text-lg font-black leading-tight">${dl.toLocaleDateString(undefined, { weekday: d === today || Math.abs(diffDays(today, d)) === 1 ? 'long' : undefined, month: 'long', day: 'numeric' })}</div></div>
                        <button onclick="app._calendar && app._calendar.changeView('timeGridDay','${d}')" class="text-[11px] font-bold text-indigo-500 hover:underline shrink-0 mt-1">Day view →</button>
                    </div>
                    <div class="text-[11px] text-slate-500 mb-2">${freeMin ? `🕊️ ${freeMin >= 60 ? (freeMin / 60).toFixed(freeMin % 60 ? 1 : 0) + 'h' : freeMin + 'm'} free · ${free.slice(0, 3).map(([a, b]) => `${fmtTime(fromMin(a))}–${fmtTime(fromMin(b))}`).join(', ')}${free.length > 3 ? '…' : ''}` : d < today ? '' : '⛔ No free time between ' + fmtTime(this._calPrefs().dayStart) + ' and ' + fmtTime(this._calPrefs().dayEnd)}</div>
                    <div class="space-y-0.5 max-h-[300px] overflow-y-auto">${items.length ? items.map(row).join('') : '<p class="text-sm text-slate-400 py-2">Nothing planned — a clear day.</p>'}</div>
                    <input id="cal-day-add" onkeydown="app.calAddDayTask(event)" class="${this._inputCls} text-sm mt-3" placeholder="+ Add a task to this day (Enter)">
                    ${undone && d <= today ? `<button onclick="app.calRollover('${d}')" class="mt-2 text-xs font-bold text-amber-600 hover:underline">↪ Move ${undone} unfinished task${undone > 1 ? 's' : ''} to ${d < today ? 'today' : 'tomorrow'}</button>` : ''}
                </section>
                <section class="glass cal-card">
                    <div class="flex items-center justify-between mb-1"><h3 class="text-xs font-bold uppercase tracking-widest text-slate-400">Unscheduled tasks · ${inbox.length}</h3></div>
                    <p class="text-[11px] text-slate-400 mb-2">${inbox.length ? 'Drag one onto a day or a time.' : 'Tasks without a date show here, ready to drag in.'}</p>
                    <div id="cal-inbox" class="space-y-1 max-h-[260px] overflow-y-auto">${inbox.slice(0, 30).map(t => `<div class="cal-item cal-drag glass !rounded-xl" data-task-id="${t.id}" title="Drag onto the calendar"><span class="text-slate-400">⠿</span><span class="flex-1 text-sm truncate">${esc(t.text)}</span><button onclick="app.calScheduleTask(${t.id})" class="text-[10px] font-bold text-indigo-500 shrink-0" title="Schedule on the selected day">→ ${d === today ? 'Today' : parse(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</button></div>`).join('')}</div>
                </section>`;
            this._rebuildIcons();
            this._calDraggable();
        },
        _calDraggable() {
            if (this._calDragOn || !window.FullCalendar || !FullCalendar.Draggable) return;
            const side = document.getElementById('cal-side');
            if (!side) return;
            this._calDragOn = new FullCalendar.Draggable(side, { itemSelector: '.cal-drag', eventData: el => ({ title: el.querySelector('.text-sm')?.textContent || 'Task', create: false, duration: '00:30' }) });
        },
        renderCalCats() {
            const el = document.getElementById('cal-cats');
            if (!el) return;
            const hidden = new Set(this._calPrefs().hiddenCats);
            el.innerHTML = Object.entries(CATS).map(([k, c]) => `<button onclick="app.toggleCalCat('${k}')" class="cal-chip ${hidden.has(k) ? 'off' : ''}" aria-pressed="${!hidden.has(k)}"><span class="dot" style="background:${c.c}"></span>${c.e} ${c.label}</button>`).join('');
        },
        toggleCalCat(k) {
            const p = this._calPrefs();
            p.hiddenCats = p.hiddenCats.includes(k) ? p.hiddenCats.filter(x => x !== k) : [...p.hiddenCats, k];
            this._calSavePrefs(p);
            this.renderCalCats();
            this._calendar?.refetchEvents();
        },
        toggleCalLayer(layer) {
            orig.toggleCalLayer.call(this, layer);
            document.querySelectorAll(`[data-cal-layer="${layer}"]`).forEach(b => b.classList.toggle('off', this.calLayers[layer] === false));
        },

        // ── 2. Quick-add box ─────────────────────────────────────
        _calQuickBind() {
            const box = document.getElementById('cal-quick');
            if (!box || box._bound) return;
            box._bound = true;
            let kind = 'event';
            const inp = box.querySelector('#cal-quick-in'), prev = box.querySelector('#cal-quick-preview');
            const show = () => {
                const v = inp.value.trim();
                if (!v) { prev.innerHTML = ''; return; }
                const p = parseQuick(v, kind);
                const c = CATS[p.cat];
                prev.innerHTML = [`${p.kind === 'task' ? '☐ Task' : '📅 Event'}`, parse(p.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }), p.allDay ? (p.kind === 'task' ? '' : 'All day') : `${fmtTime(p.start)}${p.kind === 'task' ? '' : '–' + fmtTime(p.end)}`, c ? `${c.e} ${c.label}` : '', p.repeat ? `↻ ${REPEAT[p.repeat.freq]}` : ''].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
            };
            box.querySelectorAll('[data-qk]').forEach(b => b.onclick = () => { kind = b.dataset.qk; box.querySelectorAll('[data-qk]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); inp.focus(); show(); });
            const go = () => {
                const v = inp.value.trim();
                if (!v) return inp.focus();
                const p = parseQuick(v, kind);
                if (!p.title) return inp.focus();
                if (p.kind === 'task') {
                    this.tasks.push({ text: p.title, date: p.date, time: p.allDay ? '' : p.start, done: false, id: this._taskId() });
                    this.renderTasks();
                    this.showToast(`Task added for ${p.date === todayStr() ? 'today' : fmtDay(p.date)}`);
                } else {
                    const rec = { id: uid(), title: p.title, allDay: p.allDay, color: p.cat ? CATS[p.cat].c : '#6366f1', notes: '', cat: p.cat };
                    if (p.allDay) { rec.start = p.date; rec.end = ''; } else { rec.start = `${p.date}T${p.start}`; rec.end = `${p.date}T${p.end}`; }
                    if (p.repeat) rec.repeat = p.repeat;
                    this.calEvents.push(rec); this._saveEvents(); this.lifeRefresh();
                    this.showToast(`Added: ${p.title} · ${fmtDay(p.date)}${p.allDay ? '' : ' ' + fmtTime(p.start)}`);
                }
                this.calSelectDay(p.date);
                inp.value = ''; prev.innerHTML = '';
            };
            inp.oninput = show;
            inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } if (e.key === 'Escape') inp.blur(); };
            box.querySelector('#cal-quick-go').onclick = go;
        },

        // ── Keyboard ─────────────────────────────────────────────
        _calKeys() {
            if (this._calKeysOn) return;
            this._calKeysOn = true;
            let lastKey = '', lastAt = 0;
            document.addEventListener('keydown', e => {
                const prevKey = lastKey, prevAt = lastAt;
                lastKey = e.key.toLowerCase(); lastAt = Date.now();
                if (this.currentTab !== 'calendar' || !this._calendar || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || this._cmdkOpen || document.querySelector('#life-modal.flex') || document.getElementById('cal-pop')) return;
                if (prevKey === 'g' && Date.now() - prevAt < 1600) return; // a G-chord belongs to go-to keys
                const k = e.key;
                const C = this._calendar;
                const act = { ArrowLeft: () => C.prev(), ArrowRight: () => C.next(), t: () => { C.today(); this.calSelectDay(todayStr(), false); }, m: () => C.changeView('dayGridMonth'), w: () => C.changeView('timeGridWeek'), d: () => C.changeView('timeGridDay', this._calDay || todayStr()), a: () => C.changeView('listWeek'), e: () => document.getElementById('cal-quick-in')?.focus() }[k.length === 1 ? k.toLowerCase() : k];
                if (act) { e.preventDefault(); act(); }
            });
        },
        calShortcutsHelp() {
            const row = (k, l) => `<div class="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 text-sm"><span>${l}</span><span>${k.map(x => `<kbd class="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded font-mono text-xs font-bold ml-1">${x}</kbd>`).join('')}</span></div>`;
            this.lifeModal('Calendar shortcuts', row(['←', '→'], 'Previous / next') + row(['T'], 'Today') + row(['M'], 'Month') + row(['W'], 'Week') + row(['D'], 'Day') + row(['A'], 'Agenda') + row(['E'], 'Type to add') + `<p class="text-xs text-slate-500 mt-3">Click a day or drag across times to add right there. Drag unscheduled tasks from the sidebar onto the calendar.</p>`);
        },

        // ── Wiring ───────────────────────────────────────────────
        onLifeTab(tabId) {
            orig.onLifeTab.call(this, tabId);
            if (tabId === 'calendar') {
                this._calQuickBind(); this.renderCalCats(); this.renderCalSide(); this._calKeys();
                // The "What fits before my next event?" card lives in the sidebar, so the calendar comes first.
                const bridge = document.getElementById('ad-bridge-cal'), aside = document.getElementById('cal-side');
                if (bridge && aside && bridge.parentElement !== aside) { bridge.classList.add('cal-card'); aside.appendChild(bridge); }
            }
        },
        renderTasks(...a) {
            const r = orig.renderTasks.apply(this, a);
            if (this.currentTab === 'calendar' && this._calendar) { this._calendar.refetchEvents(); this.renderCalSide(); }
            return r;
        },
        initLife(...a) {
            orig.initLife.apply(this, a);
            document.querySelectorAll('[data-cal-layer]').forEach(b => b.classList.toggle('off', this.calLayers && this.calLayers[b.dataset.calLayer] === false));
            if (this.paletteActions && !this._cpPal) {
                this._cpPal = true;
                this.paletteActions.push(
                    { id: 'act-cal-add', label: 'Add to calendar (type it)', icon: 'calendar-plus', keywords: 'calendar add event schedule meeting appointment', run: () => { app.switchTab('calendar'); setTimeout(() => document.getElementById('cal-quick-in')?.focus(), 120); } },
                    { id: 'act-cal-today', label: 'Calendar: today', icon: 'calendar-check', keywords: 'calendar today day agenda', run: () => { app.switchTab('calendar'); setTimeout(() => app.calSelectDay(todayStr()), 200); } }
                );
            }
        }
    });
})();
