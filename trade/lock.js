// WebDesks Trade — lock screen (/trade/).
// Account → two-step verification → membership → access code → terminal.
(() => {
    const { $, esc, I, h } = K;
    const params = new URLSearchParams(location.search);
    const next = params.get('next') === 'admin' ? 'admin' : 'app';
    const lockEl = $('#lock'), gateEl = $('#gate'), boot = $('#boot');
    const REASONS = {
        idle: 'Locked after a period of inactivity.',
        'other-tab': 'Locked from another tab.',
        expired: 'Your session ended. Enter your code to continue.',
        'signed-out': 'You signed out.',
        relock: 'Enter your code to open the terminal in this tab.',
        locked: 'Terminal locked.',
        'two-step': 'Verify with your authenticator first.'
    };
    const reason = REASONS[params.get('locked')] || '';

    const card = (inner, step = 3) => {
        boot.hidden = true; gateEl.hidden = true; lockEl.hidden = false;
        lockEl.innerHTML = '';
        const el = h(`<div class="lock-card glass">
            <div class="brand"><span class="logo trade-logo">₿</span><span class="brand-txt">Trade<small>by WebDesks · private</small></span></div>
            <div class="lock-steps" aria-hidden="true">${[0, 1, 2, 3].map(i => `<span class="${i <= step ? 'on' : ''}"></span>`).join('')}</div>
            ${inner}
            <div class="lock-meta"><span class="small dim">${esc(K.user ? K.user.email : '')}</span><button class="btn ghost sm" data-out>${I('log-out', 'sm')} Sign out</button></div>
        </div>`);
        lockEl.appendChild(el);
        $('[data-out]', el).onclick = () => { TR.forget(); K.signOut(); };
        return el;
    };
    const gate = msg => { boot.hidden = true; lockEl.hidden = true; gateEl.hidden = false; if (msg) $('[data-gate-note]', gateEl).innerHTML = msg; };

    const go = async (token, role) => {
        TR.setToken(token);
        try { await TR.establish(token); }
        catch (e) { TR.forget(); K.toast(e.message, 5000); return start(); }
        location.replace(next === 'admin' && role === 'owner' ? '/trade/admin/' : '/trade/app/');
    };

    // Mirrors the database rules so people see problems before sending.
    const codeProblem = c => {
        if (c.length < 8) return 'Use at least 8 characters.';
        if (c.length > 128) return 'Use 128 characters or fewer.';
        if (/^(.)\1*$/.test(c)) return 'Don’t repeat one character.';
        const l = c.toLowerCase();
        if (['01234567890123456789', '98765432109876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm'].some(s => s.includes(l))) return 'That’s a simple sequence — pick something harder to guess.';
        return '';
    };
    const strength = c => {
        let s = Math.min(c.length, 20) / 20 * 50;
        s += [/[a-z]/, /[A-Z]/, /\d/, /[^\w]/].filter(r => r.test(c)).length * 12.5;
        if (codeProblem(c)) s = Math.min(s, 20);
        return Math.min(100, s);
    };
    const eye = (inp, btn) => { btn.onclick = () => { inp.type = inp.type === 'password' ? 'text' : 'password'; btn.innerHTML = I(inp.type === 'password' ? 'eye' : 'eye-off', 'sm'); }; };

    async function start() {
        if (!K.enabled) return gate('Accounts aren’t switched on here. <a href="/">Back to WebDesks</a>');
        if (!K.hasStoredSession()) return gate();
        let s;
        try { s = await K.init(); } catch (e) { return gate('Couldn’t reach the sign-in service. Check your connection and <a href="">try again</a>.'); }
        if (!s) return gate();
        if (s.offline) return gate('You’re offline. The terminal needs a connection.');

        // ── Two-step verification is required for everyone ──
        let mf;
        try { mf = await K.mfa.status(); } catch (e) { return gate('Couldn’t check two-step verification. <a href="">Try again</a>.'); }
        if (!mf.factors.length) return needTwoStep();
        if (mf.current !== 'aal2') { boot.hidden = true; await K.mfa.challenge(); }

        // An unlocked session already in this tab?
        const t = TR.token();
        if (t) {
            try { const c = await TR.rpc('trade_check', { p_token: t }); if (c && c.ok) return go(t, c.role); } catch (e) { }
            TR.forget();
        }

        let st;
        try { st = await TR.rpc('trade_status'); }
        catch (e) { return card(`<h1>Not set up yet</h1><p class="lead">The terminal’s database isn’t ready. If you run this site, apply <span class="mono">supabase/migrations/20261209120000_trade_terminal.sql</span>.</p><p class="err">${esc(e.message)}</p>`, 2); }

        if (st.blocked) return card(`<h1>Not available</h1><p class="lead">Trade isn’t available on your WebDesks account.</p><p class="small dim">If you were asked to confirm your email address, <a href="/?verify=1">confirm it here</a> — access comes back as soon as you do.</p><p class="note"><a href="/">Back to WebDesks</a></p>`, 1);
        if (!st.member) return st.can_claim ? claim() : noAccess(st);
        if (st.status !== 'active') return card(`<h1>Access paused</h1><p class="lead">The owner has paused your access to the terminal.</p>`, 2);
        if (!st.code_set) return setCode(st);
        return enterCode(st);
    }

    function needTwoStep() {
        const el = card(`<div class="shield-ico" style="margin-top:22px">${I('shield-check', 'big')}</div>
            <h1>Turn on two-step verification</h1>
            <p class="lead">The terminal is only available to accounts protected by an authenticator app. It takes a minute.</p>
            <button class="btn primary lg wide" data-on>${I('shield-check', 'sm')} Set up authenticator</button>`, 0);
        $('[data-on]', el).onclick = async () => { if (await K.mfa.enroll()) { const sb = await K.client(); await sb.auth.refreshSession().catch(() => { }); start(); } };
    }

    // Not a member: ask to join the waitlist (the owner approves in admin).
    function noAccess(st = {}) {
        const w = st.waitlist;
        if (w && w.status === 'pending') {
            const el = card(`<div class="shield-ico" style="margin-top:22px">${I('clock', 'big')}</div>
                <h1>You’re on the waitlist</h1>
                <p class="lead">The owner will review your request. Come back here once you’re approved — you’ll set your own access code then.</p>
                <div class="kv"><small>Requested</small><b>${esc(new Date(w.since).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }))}</b></div>
                <p class="note"><button class="btn sm" data-leave>Leave the waitlist</button> · <a href="/">Back to WebDesks</a></p>`, 1);
            $('[data-leave]', el).onclick = async () => { try { await TR.rpc('trade_waitlist_leave'); start(); } catch (e) { K.toast(e.message, 4000); } };
            return;
        }
        const declined = w && w.status === 'declined';
        const el = card(`<h1>Request access</h1>
            <p class="lead">This terminal is private. ${declined ? 'Your last request wasn’t approved. You can ask again 30 days after it was declined.' : 'Join the waitlist and the owner will review your request.'}</p>
            <div class="kv"><small>Your account</small><b>${esc(K.user.email)}</b></div>
            <label class="lbl" for="wl-why">Why do you want access? (optional)</label>
            <textarea class="inp" id="wl-why" maxlength="300" rows="3" placeholder="How you trade, how you know the owner…"></textarea>
            <label class="check" style="margin-top:10px"><input type="checkbox" id="wl-terms"> I am 18+ and agree to the <a href="/trade-terms" target="_blank" rel="noopener">Terms of use</a> and <a href="/disclaimer" target="_blank" rel="noopener">Risk disclaimer</a>.</label>
            <button class="btn primary lg wide" data-join style="margin-top:12px">${I('user-plus', 'sm')} Join the waitlist</button>
            <p class="note"><a href="/">Back to WebDesks</a></p>`, 1);
        $('[data-join]', el).onclick = async e => {
            if (!$('#wl-terms', el).checked) return K.toast('Please agree to the Terms of use first');
            e.target.disabled = true;
            try {
                const r = await TR.rpc('trade_waitlist_join', { p_reason: $('#wl-why', el).value });
                if (!r.ok) { e.target.disabled = false; return K.toast(r.error, 5000); }
                K.toast('You’re on the list ✓'); start();
            } catch (err) { e.target.disabled = false; K.toast(err.message, 5000); }
        };
    }

    function claim() {
        const el = card(`<h1>Set up your terminal</h1>
            <p class="lead">You’re the site owner. Claim the terminal to become its admin — you’ll choose who else gets in. Nobody else can claim it.</p>
            <button class="btn primary lg wide" data-claim>${I('key-round', 'sm')} Claim as owner</button>`, 1);
        $('[data-claim]', el).onclick = async e => {
            e.target.disabled = true;
            try { await TR.rpc('trade_claim_owner'); start(); }
            catch (err) { e.target.disabled = false; K.toast(err.message, 5000); }
        };
    }

    function setCode(st) {
        const el = card(`<h1>Create your access code</h1>
            <p class="lead">You’ll need this code every time you open the terminal${st.role === 'owner' ? ' and the admin area' : ''}. It’s separate from your password and is stored only as a bcrypt hash.</p>
            <form autocomplete="off">
                <label class="lbl" for="c1">Access code <span class="small dim">8+ characters</span></label>
                <div class="row" style="gap:6px"><input class="inp code-inp" id="c1" type="password" autocomplete="new-password" maxlength="128" spellcheck="false"><button type="button" class="icon-btn" data-eye>${I('eye', 'sm')}</button></div>
                <div class="strength"><i></i></div>
                <label class="lbl" for="c2">Type it again</label>
                <input class="inp code-inp" id="c2" type="password" autocomplete="new-password" maxlength="128" spellcheck="false">
                <p class="err" hidden></p>
                <button class="btn primary lg wide" style="margin-top:16px">${I('lock', 'sm')} Save code &amp; open</button>
            </form>
            <p class="note">Mix words, numbers and symbols. Five wrong tries lock the terminal for 15 minutes, doubling each time.</p>`, 2);
        const c1 = $('#c1', el), c2 = $('#c2', el), err = $('.err', el), bar = $('.strength i', el);
        eye(c1, $('[data-eye]', el));
        c1.focus();
        c1.oninput = () => { const s = strength(c1.value); bar.style.width = s + '%'; bar.style.background = s < 45 ? 'var(--down)' : s < 75 ? 'var(--gold)' : 'var(--up)'; };
        $('form', el).onsubmit = async e => {
            e.preventDefault();
            err.hidden = true;
            const p = codeProblem(c1.value) || (c1.value !== c2.value ? 'The two codes don’t match.' : '');
            if (p) { err.textContent = p; err.hidden = false; return; }
            const b = $('button.primary', el); b.disabled = true;
            try {
                const r = await TR.rpc('trade_set_code', { p_code: c1.value, p_agent: navigator.userAgent.slice(0, 160) });
                c1.value = c2.value = '';
                if (r && r.ok) return go(r.token, st.role);
                err.textContent = (r && r.error) || 'Couldn’t save the code.'; err.hidden = false;
            } catch (x) { err.textContent = x.message; err.hidden = false; }
            b.disabled = false;
        };
    }

    function enterCode(st) {
        const el = card(`<h1>Enter access code</h1>
            ${reason ? `<p class="lead">${esc(reason)}</p>` : '<p class="lead">The terminal is locked.</p>'}
            <form autocomplete="off">
                <div class="row" style="gap:6px"><input class="inp code-inp" id="code" type="password" autocomplete="current-password" maxlength="128" spellcheck="false" aria-label="Access code"><button type="button" class="icon-btn" data-eye>${I('eye', 'sm')}</button></div>
                <p class="err" hidden></p>
                <button class="btn primary lg wide" style="margin-top:14px">${I('lock-open', 'sm')} Unlock</button>
            </form>
            <p class="note">Forgot it? ${st.role === 'owner' ? 'Reset the owner code from the Supabase SQL editor (see the README).' : 'Ask the owner to reset your code.'}</p>`, 3);
        const inp = $('#code', el), err = $('.err', el), btn = $('button.primary', el);
        eye(inp, $('[data-eye]', el));
        inp.focus();
        let timer = null;
        const lockedUntil = until => {
            const end = new Date(until).getTime();
            inp.disabled = btn.disabled = true;
            clearInterval(timer);
            const tick = () => {
                const s = Math.max(0, Math.round((end - Date.now()) / 1000));
                err.textContent = `Too many wrong codes. Try again in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.`; err.hidden = false;
                if (!s) { clearInterval(timer); inp.disabled = btn.disabled = false; err.hidden = true; inp.focus(); }
            };
            tick(); timer = setInterval(tick, 1000);
        };
        if (st.locked_until) lockedUntil(st.locked_until);
        $('form', el).onsubmit = async e => {
            e.preventDefault();
            if (!inp.value) return;
            btn.disabled = true; err.hidden = true;
            try {
                const r = await TR.rpc('trade_unlock', { p_code: inp.value, p_agent: navigator.userAgent.slice(0, 160) });
                inp.value = '';
                if (r && r.ok) return go(r.token, st.role);
                if (r && r.locked_until) return lockedUntil(r.locked_until);
                err.textContent = (r && r.error || 'Wrong access code.') + (r && r.tries_left ? ` ${r.tries_left} ${r.tries_left === 1 ? 'try' : 'tries'} left.` : '');
                err.hidden = false;
            } catch (x) { err.textContent = x.message; err.hidden = false; }
            btn.disabled = false; inp.focus();
        };
    }

    const run = () => start().catch(e => gate(esc(e.message)));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
