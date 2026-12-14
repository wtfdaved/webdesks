// ═══════════════════════════════════════════════════════════════
// WebDesks Trade — sessions in the browser (window.TR).
//
// The terminal (/trade/app/) is public: TR.open() tells it who is looking
// (a guest or a signed-in account, and whether Trade is paused) — no code.
//
// The owner's admin area keeps the access code. After the code is accepted the database returns a 256-bit session
// token. It lives in two places only:
//   • sessionStorage of this tab (gone when the tab closes), sent with the
//     data RPCs, which also require the member's own Supabase session at
//     two-step level;
//   • an HttpOnly cookie set by /api/trade/session, which the edge checks
//     before serving any file of the terminal or the admin area.
// Locking (button, L key, idle timer, another tab locking, the account
// signing out) revokes the token in the database and clears both.
// ═══════════════════════════════════════════════════════════════
(() => {
    const TR = window.TR = {};
    const KEY = 'wdtrade.tok';
    const chan = 'BroadcastChannel' in window ? new BroadcastChannel('wdtrade') : null;

    TR.token = () => { try { const t = sessionStorage.getItem(KEY); return /^[0-9a-f]{64}$/.test(t || '') ? t : null; } catch (e) { return null; } };
    TR.setToken = t => { try { sessionStorage.setItem(KEY, t); } catch (e) { } };
    TR.forget = () => { try { sessionStorage.removeItem(KEY); } catch (e) { } };

    TR.rpc = async (fn, args = {}) => {
        const sb = await K.client();
        const { data, error } = await sb.rpc(fn, args);
        if (error) { const e = new Error(error.message || 'Request failed'); e.code = error.code; throw e; }
        return data;
    };

    // Email through /api/trade/mail (owner tools, member recap). Sends the
    // member's own session so the database can check who is asking.
    TR.mail = async (action, payload = {}) => {
        const sb = await K.client();
        const { data } = await sb.auth.getSession();
        const jwt = data && data.session && data.session.access_token;
        if (!jwt) { const e = new Error('Sign in again to send email.'); throw e; }
        const res = await fetch('/api/trade/mail', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt },
            body: JSON.stringify({ action, ...payload })
        });
        const j = await res.json().catch(() => ({}));
        if (res.status === 401 || j.error === 'locked') {
            if (TR.token()) { TR.lock('expired'); throw new Error('Locked'); }
            throw new Error('Sign in again to send email.');
        }
        if (!j.ok) throw new Error(j.error || 'Couldn’t send.');
        return j;
    };

    // Hand the token to the edge so it sets the HttpOnly cookie.
    TR.establish = async token => {
        const res = await fetch('/api/trade/session', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token })
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j.ok) throw new Error(j.error || 'Couldn’t start the session.');
        return j;
    };

    let locking = false;
    TR.lock = async (reason = 'locked', broadcast = true) => {
        if (locking) return; locking = true;
        const t = TR.token();
        TR.forget();
        if (broadcast && chan) { try { chan.postMessage('lock'); } catch (e) { } }
        await Promise.allSettled([
            fetch('/api/trade/session', { method: 'DELETE', credentials: 'same-origin', cache: 'no-store' }),
            t ? TR.rpc('trade_lock', { p_token: t }) : null
        ]);
        location.replace('/trade/unlock/?locked=' + encodeURIComponent(reason));
    };
    if (chan) chan.onmessage = e => { if (e.data === 'lock') TR.lock('other-tab', false); };

    // Pages behind the lock (terminal, admin): verify everything again in the
    // browser, then keep checking. → { role, user }
    TR.guard = async ({ owner = false } = {}) => {
        const bounce = r => { TR.forget(); location.replace('/trade/unlock/?next=admin' + (r ? '&locked=' + r : '')); return new Promise(() => { }); };
        const t = TR.token();
        if (!t) return bounce('relock');
        let s;
        try { s = await K.init(); } catch (e) { return bounce('offline'); }
        if (!s || s.offline) return bounce();
        try { if (await K.mfa.needsChallenge()) return bounce('two-step'); } catch (e) { return bounce(); }
        let chk;
        try { chk = await TR.rpc('trade_check', { p_token: t }); } catch (e) { return bounce(); }
        if (!chk || !chk.ok) return bounce('expired');
        if (owner && chk.role !== 'owner') return bounce();
        // Re-check every minute; any failure locks.
        setInterval(async () => {
            if (document.hidden) return;
            try { const c = await TR.rpc('trade_check', { p_token: TR.token() }); if (!c || !c.ok) TR.lock('expired'); }
            catch (e) { if (e.code === '28000' || e.code === '42501') TR.lock('expired'); }
        }, 60000);
        const sb = await K.client();
        sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') TR.lock('signed-out'); });
        return { role: chk.role, user: s.user, expires: chk.expires_at };
    };

    // ── Public terminal ────────────────────────────────────────
    // → { user|null, guest, owner, blocked, paused, memberTools, mode }.
    // Works without an account; never throws (falls back to guest/open).
    TR.open = async () => {
        let user = null;
        if (K.enabled && K.hasStoredSession()) {
            try { const s = await K.init(); if (s && s.user) user = s.user; } catch (e) { const u = K.storedUser && K.storedUser(); if (u) user = u; }
        }
        let st = null;
        if (K.enabled) { try { st = await TR.rpc('trade_open_status'); } catch (e) { } }
        st = st || {};
        const signedIn = !!user && st.signed_in !== false;
        return {
            user: signedIn ? user : null, guest: !signedIn, owner: !!st.owner, blocked: !!st.blocked,
            paused: !!st.paused, mode: st.mode || 'everyone',
            // Member tools: signed in and not blocked (an unreachable database still lets the account try).
            memberTools: signedIn && (st.member_tools !== undefined ? !!st.member_tools : true)
        };
    };
    // The account's current Supabase access token (for /api/trade/kalshi), or ''.
    TR.jwt = async () => {
        try { const sb = await K.client(); const { data } = await sb.auth.getSession(); return (data && data.session && data.session.access_token) || ''; } catch (e) { return ''; }
    };

    // Idle auto-lock. minutes: 1–30 (the database also ends idle sessions after 30).
    let idleT = null, idleMin = 15, lastAct = Date.now();
    const bump = () => { lastAct = Date.now(); };
    TR.autoLock = minutes => {
        idleMin = Math.min(30, Math.max(1, +minutes || 15));
        if (idleT) return;
        ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, bump, { passive: true, capture: true }));
        idleT = setInterval(() => { if (Date.now() - lastAct > idleMin * 60000) TR.lock('idle'); }, 5000);
    };
    TR.idleLeft = () => Math.max(0, idleMin * 60000 - (Date.now() - lastAct));
})();
