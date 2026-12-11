// ═══════════════════════════════════════════════════════════════
// COMFORT — five everyday improvements to the app (v0.46).
//
//  1. Undo delete     — deleting a task shows "Task deleted · Undo" for
//                       6 seconds; Undo puts it back where it was.
//  2. Timer in tab    — while the Focus timer runs, the browser tab shows
//                       the time left and the tab icon fills as a ring,
//                       so you can see it from any other tab.
//  3. Break nudge     — when a focus session ends: "Take a 5-minute
//                       break?" with a countdown, and a ping when it's over.
//  4. Safety net      — closing or reloading the tab while a focus
//                       session, break or screen recording is running
//                       asks first, so nothing is lost by accident.
//  5. Space bar       — on the Focus tab, Space starts and pauses the timer.
// ═══════════════════════════════════════════════════════════════
(() => {
    if (!window.app) return;
    const app = window.app;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pad = n => String(n).padStart(2, '0');
    const fmt = s => `${Math.floor(s / 60)}:${pad(s % 60)}`;

    const css = document.createElement('style');
    css.textContent = `
.wd-action-toast{position:fixed;left:50%;bottom:2rem;z-index:520;transform:translate(-50%,12px);opacity:0;display:flex;align-items:center;gap:.5rem;max-width:calc(100vw - 1.5rem);padding:.45rem .45rem .45rem 1.1rem;border-radius:999px;background:#1e293b;color:#fff;font:600 .875rem/1.2 Inter,system-ui,sans-serif;box-shadow:0 18px 40px -14px rgba(15,23,42,.6);transition:opacity .2s,transform .2s}
.wd-action-toast.show{opacity:1;transform:translate(-50%,0)}
.wd-action-toast .msg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wd-action-toast button{border:0;border-radius:999px;padding:.5rem .9rem;font:inherit;cursor:pointer;white-space:nowrap}
.wd-action-toast .primary{background:#3f5efb;color:#fff}
.wd-action-toast .primary:hover{background:#3048e8}
.wd-action-toast .ghost{background:transparent;color:#cbd5e1}
.wd-action-toast .ghost:hover{color:#fff}
.wd-action-toast button:focus-visible{outline:3px solid #a5b4fc;outline-offset:2px}
.wd-action-toast .time{font-variant-numeric:tabular-nums}
@media (max-width:767px){.wd-action-toast{bottom:calc(5.8rem + env(safe-area-inset-bottom,0px))}}
@media (prefers-reduced-motion:reduce){.wd-action-toast{transition:none}}`;
    document.head.appendChild(css);

    // One action toast at a time; returns { el, close }.
    let current = null;
    function actionToast(html, { timeout = 6000, onClose, keep = false } = {}) {
        if (current && !keep) current.close(true);
        const el = document.createElement('div');
        el.className = 'wd-action-toast';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.innerHTML = html;
        document.body.appendChild(el);
        requestAnimationFrame(() => el.classList.add('show'));
        let timer = timeout ? setTimeout(() => close(), timeout) : 0;
        const close = (instant) => {
            clearTimeout(timer);
            if (current === api) current = null;
            el.classList.remove('show');
            setTimeout(() => el.remove(), instant || reduce ? 0 : 220);
            if (onClose) onClose();
        };
        const api = { el, close, hold() { clearTimeout(timer); timer = 0; } };
        el.addEventListener('mouseenter', () => { if (timer) { clearTimeout(timer); timer = -1; } });
        el.addEventListener('mouseleave', () => { if (timer === -1) timer = setTimeout(() => close(), 2500); });
        if (!keep) current = api;
        return api;
    }
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // ── 1. Undo delete ──────────────────────────────────────────
    if (typeof app.removeTask === 'function') {
        const origRemove = app.removeTask;
        app.removeTask = function (index) {
            const task = this.tasks && this.tasks[index];
            const r = origRemove.apply(this, arguments);
            if (!task) return r;
            const name = String(task.text || task.title || 'Task');
            const t = actionToast(`<span class="msg">Deleted “${esc(name.length > 32 ? name.slice(0, 31) + '…' : name)}”</span><button type="button" class="primary">Undo</button>`);
            t.el.querySelector('button').onclick = () => {
                this.tasks.splice(Math.min(index, this.tasks.length), 0, task);
                this.renderTasks();
                t.close();
                this.showToast && this.showToast('Task restored');
            };
            return r;
        };
    }

    // ── 2. Timer in the browser tab ─────────────────────────────
    const PREFIX = /^(?:⏳|☕) \d+:\d\d · /;
    const baseTitle = () => document.title.replace(PREFIX, '');
    const iconLinks = () => [...document.querySelectorAll('link[rel~="icon"]')];
    let savedIcons = null, iconImg = null, lastFrac = -1;
    function loadIcon() {
        if (iconImg) return;
        iconImg = new Image();
        iconImg.src = '/icon-96.png?v=45';
    }
    function drawIcon(frac, color) {
        const q = Math.round(frac * 40) / 40;           // redraw ~40 times a session
        if (q === lastFrac) return;
        lastFrac = q;
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d');
        if (iconImg && iconImg.complete && iconImg.naturalWidth) g.drawImage(iconImg, 10, 10, 44, 44);
        g.lineWidth = 7; g.lineCap = 'round';
        g.strokeStyle = 'rgba(148,163,184,.45)';
        g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = color;
        g.beginPath(); g.arc(32, 32, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, q)); g.stroke();
        let url; try { url = c.toDataURL('image/png'); } catch (e) { return; }
        const links = iconLinks();
        if (!savedIcons) savedIcons = links.map(l => [l, l.getAttribute('href')]);
        links.forEach(l => { if (l.rel !== 'apple-touch-icon') l.href = url; });
    }
    function restoreTab() {
        if (PREFIX.test(document.title)) document.title = baseTitle();
        if (savedIcons) { savedIcons.forEach(([l, h]) => l.setAttribute('href', h)); savedIcons = null; }
        lastFrac = -1;
    }
    function showInTab(secondsLeft, total, kind) {
        loadIcon();
        document.title = `${kind === 'break' ? '☕' : '⏳'} ${fmt(Math.max(0, secondsLeft))} · ${baseTitle()}`;
        drawIcon(total ? 1 - secondsLeft / total : 0, kind === 'break' ? '#22c55e' : '#3f5efb');
    }
    if (typeof app.updateTimerDisplay === 'function') {
        const origDisplay = app.updateTimerDisplay;
        app.updateTimerDisplay = function () {
            const r = origDisplay.apply(this, arguments);
            if (this.timerRunning) showInTab(this.timerTime, (this.timerMode || 25) * 60, 'focus');
            return r;
        };
        ['pauseTimer', 'resetTimer'].forEach(fn => {
            if (typeof app[fn] !== 'function') return;
            const orig = app[fn];
            app[fn] = function () { const r = orig.apply(this, arguments); if (!breakState) restoreTab(); return r; };
        });
    }

    // ── 3. Break nudge ──────────────────────────────────────────
    let breakState = null;
    function endBreak(done) {
        if (!breakState) return;
        clearInterval(breakState.iv);
        breakState = null;
        restoreTab();
        if (done) {
            app.vibrate && app.vibrate([120, 60, 120]);
            if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
                try { new Notification('Break’s over', { body: 'Ready for another focus round?', icon: '/icon-192.png?v=45', tag: 'wd-break' }); } catch (e) { }
            }
            const t = actionToast('<span class="msg">Break’s over — ready for another round?</span><button type="button" class="primary">Start focus</button><button type="button" class="ghost" aria-label="Dismiss">Later</button>', { timeout: 15000 });
            t.el.querySelector('.primary').onclick = () => { t.close(); if (!app.timerRunning) { app.currentTab !== 'timer' && app.switchTab && app.switchTab('timer'); app.toggleTimer(); } };
            t.el.querySelector('.ghost').onclick = () => t.close();
        }
    }
    function startBreak(minutes) {
        const total = minutes * 60;
        let left = total;
        const t = actionToast(`<span class="msg">☕ Break · <span class="time">${fmt(left)}</span></span><button type="button" class="ghost">End break</button>`, { timeout: 0, keep: true, onClose: () => endBreak(false) });
        const timeEl = t.el.querySelector('.time');
        breakState = { iv: 0, toast: t };
        showInTab(left, total, 'break');
        breakState.iv = setInterval(() => {
            left--;
            if (timeEl) timeEl.textContent = fmt(Math.max(0, left));
            showInTab(left, total, 'break');
            if (left <= 0) { const s = breakState; endBreak(true); if (s) s.toast.el.remove(); }
        }, 1000);
        t.el.querySelector('.ghost').onclick = () => t.close();
    }
    if (typeof app.completeTimer === 'function') {
        const origComplete = app.completeTimer;
        app.completeTimer = function () {
            const r = origComplete.apply(this, arguments);
            restoreTab();
            setTimeout(() => {
                const t = actionToast('<span class="msg">Session done 🎉 Take a 5-minute break?</span><button type="button" class="primary">Start break</button><button type="button" class="ghost">Skip</button>', { timeout: 20000 });
                t.el.querySelector('.primary').onclick = () => { t.close(true); startBreak(5); };
                t.el.querySelector('.ghost').onclick = () => t.close();
            }, 3200); // after the "Focus session complete" toast
            return r;
        };
    }
    // Starting focus again ends any break.
    if (typeof app.startTimer === 'function') {
        const origStart = app.startTimer;
        app.startTimer = function () {
            if (breakState) { const s = breakState; endBreak(false); s.toast.el.remove(); }
            return origStart.apply(this, arguments);
        };
    }

    // ── 4. Safety net before closing the tab ────────────────────
    addEventListener('beforeunload', e => {
        const recording = app.mediaRecorder && app.mediaRecorder.state === 'recording';
        if (app.timerRunning || recording || breakState) {
            e.preventDefault();
            e.returnValue = '';
            return '';
        }
    });

    // ── 5. Space bar starts / pauses the Focus timer ────────────
    document.addEventListener('keydown', e => {
        if (e.key !== ' ' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
        if (app.currentTab !== 'timer' || app._cmdkOpen) return;
        const a = document.activeElement;
        if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(a.tagName) || a.getAttribute('role') === 'button')) return;
        // A visible dialog or sheet owns the keyboard.
        if ([...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].some(d => {
            const r = d.getBoundingClientRect(), c = getComputedStyle(d);
            return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && c.visibility !== 'hidden' && c.opacity !== '0' && c.display !== 'none';
        })) return;
        if (typeof app.toggleTimer !== 'function') return;
        e.preventDefault();
        app.toggleTimer();
    });
})();
