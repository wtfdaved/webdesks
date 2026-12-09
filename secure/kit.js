// ═══════════════════════════════════════════════════════════════
// WebDesks secure kit — shared by Circle (/circle/), Cut (/cut/) and the
// Security center (/secure/).
//
//   • tiny UI helpers: $, esc, h, icons, toast, modal, prompt, confirm
//   • the WebDesks session (same `sb-webdesks-auth` storage as the rest of
//     the site, so signing in once signs you in everywhere)
//   • two-step verification (TOTP authenticator apps) through Supabase Auth
//     MFA: enrol, challenge, remove; apps refuse to open until a member who
//     has turned it on has passed the second step in this session.
// Everything hangs off window.K.
// ═══════════════════════════════════════════════════════════════
(() => {
    const K = window.K = window.K || {};
    const MAIN = window.WEBDESKS_SUPABASE || {};
    K.enabled = !!(MAIN.url && MAIN.anonKey);
    // A page can pin a self-hosted copy (Trade does, so its policy allows no CDN scripts).
    const SDK = window.WD_SUPABASE_SDK || 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js';

    // ── Helpers ────────────────────────────────────────────────
    K.$ = (sel, root = document) => root.querySelector(sel);
    K.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
    K.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    K.h = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
    K.uid = () => crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
    K.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    K.debounce = (fn, ms) => { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(t); fn(...a); }; return d; };
    K.sleep = ms => new Promise(r => setTimeout(r, ms));
    K.I = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(window.WD_ICONS || {})[name] || ''}</svg>`;
    K.loadScript = src => new Promise((res, rej) => {
        if (K.$(`script[data-src="${src}"]`)) return res();
        const s = document.createElement('script');
        s.src = src; s.async = true; s.dataset.src = src;
        s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
        document.head.appendChild(s);
    });
    K.download = (blob, name) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
    };
    K.pickFile = (accept, multiple = false) => new Promise(res => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = accept; inp.multiple = multiple; inp.style.display = 'none';
        inp.onchange = () => { res(Array.from(inp.files || [])); inp.remove(); };
        document.body.appendChild(inp); inp.click();
    });

    // ── Toast & modal ──────────────────────────────────────────
    let toastT;
    K.toast = (msg, ms = 2600) => {
        let t = K.$('#toast');
        if (!t) { t = K.h('<div id="toast" class="toast" role="status" aria-live="polite" hidden></div>'); document.body.appendChild(t); }
        t.textContent = msg; t.hidden = false;
        requestAnimationFrame(() => t.classList.add('show'));
        clearTimeout(toastT);
        toastT = setTimeout(() => { t.classList.remove('show'); setTimeout(() => (t.hidden = true), 250); }, ms);
    };
    // K.modal({title, body (html|node), actions:[{label, primary, danger, value}], wide, onOpen, cls}) → Promise(value)
    K.modal = opts => new Promise(resolve => {
        let root = K.$('#modal-root');
        if (!root) { root = K.h('<div id="modal-root"></div>'); document.body.appendChild(root); }
        const el = K.h(`<div class="modal" role="dialog" aria-modal="true" aria-label="${K.esc(opts.title || '')}">
            <div class="modal-bg"></div>
            <div class="modal-card glass ${opts.wide ? 'wide' : ''} ${opts.cls || ''}">
                <header><h2>${K.esc(opts.title || '')}</h2>${opts.locked ? '' : `<button class="icon-btn" data-x aria-label="Close">${K.I('x')}</button>`}</header>
                <div class="modal-body"></div>
                ${opts.actions ? `<footer>${opts.actions.map((a, i) => `<button class="btn ${a.primary ? 'primary' : ''} ${a.danger ? 'danger' : ''}" data-i="${i}">${K.esc(a.label)}</button>`).join('')}</footer>` : ''}
            </div></div>`);
        const body = K.$('.modal-body', el);
        if (typeof opts.body === 'string') body.innerHTML = opts.body; else if (opts.body) body.appendChild(opts.body);
        const close = v => { el.classList.remove('open'); setTimeout(() => el.remove(), 180); document.removeEventListener('keydown', onKey, true); resolve(v); };
        const onKey = e => { if (e.key === 'Escape' && !opts.locked) { e.stopPropagation(); close(null); } };
        document.addEventListener('keydown', onKey, true);
        el.addEventListener('click', async e => {
            if (!opts.locked && (e.target.closest('[data-x]') || e.target.classList.contains('modal-bg'))) return close(null);
            const b = e.target.closest('footer [data-i]');
            if (b) {
                const a = opts.actions[+b.dataset.i];
                const v = typeof a.value === 'function' ? await a.value(body, close) : a.value;
                if (v === false) return;
                close(v);
            }
        });
        el.close = close;
        root.appendChild(el);
        requestAnimationFrame(() => el.classList.add('open'));
        if (opts.onOpen) opts.onOpen(body, close);
        const f = K.$('input:not([type=checkbox]), textarea, select', body);
        if (f && !opts.noFocus) setTimeout(() => f.focus(), 60);
    });
    K.prompt = (title, value = '', label = '', type = 'text') => K.modal({
        title, body: `${label ? `<label class="lbl">${K.esc(label)}</label>` : ''}<input class="inp" id="pr-v" type="${type}" value="${K.esc(value)}">`,
        actions: [{ label: 'Cancel' }, { label: 'OK', primary: true, value: b => K.$('#pr-v', b).value }],
        onOpen: (b, close) => K.$('#pr-v', b).addEventListener('keydown', e => { if (e.key === 'Enter') close(e.target.value); })
    });
    K.confirm = (title, text, label = 'Delete', danger = true) => K.modal({ title, body: `<p>${K.esc(text)}</p>`, actions: [{ label: 'Cancel' }, { label, primary: !danger, danger, value: true }] });

    // ── Session ────────────────────────────────────────────────
    let sb = null;
    K.client = async () => {
        if (sb) return sb;
        await K.loadScript(SDK);
        sb = window.supabase.createClient(MAIN.url, MAIN.anonKey, {
            auth: { storageKey: 'sb-webdesks-auth', flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
        });
        sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT' && K.user) location.reload(); });
        return sb;
    };
    K.hasStoredSession = () => {
        try { const v = JSON.parse(localStorage.getItem('sb-webdesks-auth') || 'null'); return !!(v && (v.access_token || (v.currentSession && v.currentSession.access_token))); } catch (e) { return false; }
    };
    K.storedUser = () => { try { const v = JSON.parse(localStorage.getItem('sb-webdesks-auth')); const u = v.user || (v.currentSession && v.currentSession.user); return u ? { id: u.id, email: u.email } : null; } catch (e) { return null; } };

    // → { user, offline } or null when signed out. Throws when the sign-in
    // service can't be reached and there is no saved session to fall back on.
    K.init = async () => {
        if (!K.enabled) return null;
        try {
            await K.client();
            const { data } = await sb.auth.getSession();
            if (!data || !data.session) return null;
            K.user = { id: data.session.user.id, email: data.session.user.email };
            K.online = true;
            return { user: K.user, offline: false };
        } catch (e) {
            const u = K.hasStoredSession() && K.storedUser();
            if (u && !navigator.onLine) { K.user = u; K.online = false; return { user: u, offline: true }; }
            throw e;
        }
    };
    K.signOut = async (everywhere = false) => {
        try { await K.client(); await sb.auth.signOut(everywhere ? { scope: 'global' } : undefined); } catch (e) { }
        location.href = '/';
    };

    // ── Two-step verification (TOTP) ───────────────────────────
    const M = K.mfa = {};
    // → { current: 'aal1'|'aal2', next, factors: [verified totp] , all }
    M.status = async () => {
        await K.client();
        const [{ data: aal }, { data: f, error }] = await Promise.all([sb.auth.mfa.getAuthenticatorAssuranceLevel(), sb.auth.mfa.listFactors()]);
        if (error) throw error;
        return { current: aal && aal.currentLevel, next: aal && aal.nextLevel, factors: (f && f.totp || []).filter(x => x.status === 'verified'), all: (f && f.all) || [] };
    };
    M.needsChallenge = async () => {
        await K.client();
        const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
        return !!(data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2');
    };
    const codeInput = (id = 'mfa-code') => `<input class="inp code" id="${id}" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="123456" aria-label="6-digit code">`;

    // Full-screen second step. Resolves true once verified; the session is
    // then upgraded to aal2 (and refreshed) by Supabase.
    M.challenge = async (mount) => {
        const st = await M.status();
        const factor = st.factors[0];
        if (!factor) return true;
        return new Promise(resolve => {
            const card = K.h(`<div class="gate"><div class="gate-card glass narrow">
                <div class="shield-ico">${K.I('shield-check', 'big')}</div>
                <h1 class="h-sm">Two-step verification</h1>
                <p class="lead">Open your authenticator app and enter the 6-digit code for <b>WebDesks</b>.</p>
                <form id="mfa-form" autocomplete="off">${codeInput()}
                <p id="mfa-err" class="err" hidden></p>
                <button class="btn primary lg wide" id="mfa-go">Verify</button></form>
                ${st.factors.length > 1 ? `<label class="lbl">Authenticator</label><select class="inp" id="mfa-f">${st.factors.map(f => `<option value="${f.id}">${K.esc(f.friendly_name || 'Authenticator')}</option>`).join('')}</select>` : ''}
                <p class="small dim center">Lost your authenticator? Sign out, then contact support@webdesks.app from your account's email.</p>
                <button class="btn ghost wide" id="mfa-out">${K.I('log-out')} Sign out</button>
            </div></div>`);
            (mount || document.body).appendChild(card);
            const inp = K.$('#mfa-code', card), err = K.$('#mfa-err', card);
            setTimeout(() => inp.focus(), 50);
            inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 6); if (inp.value.length === 6) K.$('#mfa-form', card).requestSubmit(); });
            K.$('#mfa-out', card).onclick = () => K.signOut();
            K.$('#mfa-form', card).onsubmit = async e => {
                e.preventDefault();
                const code = inp.value.trim();
                if (!/^\d{6}$/.test(code)) { err.textContent = 'Enter the 6 digits from your app.'; err.hidden = false; return; }
                const btn = K.$('#mfa-go', card); btn.disabled = true; err.hidden = true;
                const fid = (K.$('#mfa-f', card) || {}).value || factor.id;
                const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fid, code });
                btn.disabled = false;
                if (error) { err.textContent = /invalid|expired/i.test(error.message) ? 'That code didn’t match. Check the time on your phone and try the newest code.' : error.message; err.hidden = false; inp.value = ''; inp.focus(); return; }
                card.remove();
                resolve(true);
            };
        });
    };

    // Modal to turn two-step verification on. → true when enrolled.
    M.enroll = async () => {
        await K.client();
        const st = await M.status();
        // Clear abandoned set-ups so a new one can start.
        for (const f of st.all.filter(f => f.status !== 'verified')) { try { await sb.auth.mfa.unenroll({ factorId: f.id }); } catch (e) { } }
        const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator ' + new Date().toISOString().slice(0, 16).replace('T', ' '), issuer: 'WebDesks' });
        if (error) { K.toast(/disabled|not enabled/i.test(error.message) ? 'Two-step verification isn’t switched on for this site yet.' : error.message, 4500); return false; }
        const qr = data.totp.qr_code || '';
        // supabase-js wraps the raw SVG in a data URL without encoding it; re-encode so '#' etc. can't cut it short.
        const svg = qr.startsWith('<') ? qr : (qr.match(/^data:image\/svg\+xml;[^,]*,(<[\s\S]*)$/) || [])[1];
        const qrSrc = svg ? 'data:image/svg+xml;utf8,' + encodeURIComponent(svg) : qr;
        const secret = data.totp.secret;
        const ok = await K.modal({
            title: 'Turn on two-step verification', cls: 'mfa-modal',
            body: `<ol class="steps">
                <li>Install an authenticator app — Google Authenticator, Microsoft Authenticator, 1Password, Authy or your phone's built-in passwords app.</li>
                <li>Scan this code with it (or enter the key by hand):
                    <div class="qr-wrap"><img alt="QR code for your authenticator app" src="${K.esc(qrSrc)}"></div>
                    <div class="secret mono" title="Setup key">${K.esc(secret.replace(/(.{4})/g, '$1 ').trim())}</div>
                    <button type="button" class="btn sm" id="mfa-copy">${K.I('copy', 'sm')} Copy key</button></li>
                <li>Enter the 6-digit code it shows: ${codeInput('mfa-new')}<p id="mfa-err2" class="err" hidden></p></li></ol>`,
            actions: [{ label: 'Cancel' }, {
                label: 'Verify & turn on', primary: true, value: async b => {
                    const code = K.$('#mfa-new', b).value.trim(), err = K.$('#mfa-err2', b);
                    if (!/^\d{6}$/.test(code)) { err.textContent = 'Enter the 6 digits from your app.'; err.hidden = false; return false; }
                    const r = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code });
                    if (r.error) { err.textContent = 'That code didn’t match — try the newest one.'; err.hidden = false; return false; }
                    return true;
                }
            }],
            onOpen: b => {
                K.$('#mfa-copy', b).onclick = () => navigator.clipboard.writeText(secret).then(() => K.toast('Key copied'));
                const i = K.$('#mfa-new', b); i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 6); });
                setTimeout(() => i.focus(), 80);
            }
        });
        if (!ok) { try { await sb.auth.mfa.unenroll({ factorId: data.id }); } catch (e) { } return false; }
        K.toast('Two-step verification is on ✓');
        return true;
    };

    M.remove = async factorId => {
        await K.client();
        if (await M.needsChallenge()) { K.toast('Verify with your authenticator first.'); return false; }
        const { error } = await sb.auth.mfa.unenroll({ factorId });
        if (error) { K.toast(error.message, 4000); return false; }
        await sb.auth.refreshSession().catch(() => { });
        return true;
    };

    // ── Boot: sign-in wall → second step → app ─────────────────
    // opts: { gate: el, boot: el, onReady({user, offline}) }
    K.start = async opts => {
        const gate = msg => {
            if (opts.boot) opts.boot.hidden = true;
            opts.gate.hidden = false;
            if (msg) { const n = K.$('[data-gate-note]', opts.gate); if (n) n.innerHTML = msg; }
        };
        if (!K.enabled) return gate('WebDesks accounts aren’t switched on here. <a href="/">Back to WebDesks</a>');
        if (!K.hasStoredSession()) return gate();
        let s;
        try { s = await K.init(); }
        catch (e) { return gate('Couldn’t reach the sign-in service. Check your connection and <a href="">try again</a>.'); }
        if (!s) return gate();
        if (!s.offline) {
            let need = false;
            try { need = await M.needsChallenge(); } catch (e) { }
            if (need) { if (opts.boot) opts.boot.hidden = true; await M.challenge(); }
        }
        if (opts.boot) opts.boot.hidden = true;
        opts.gate.hidden = true;
        await opts.onReady(s);
    };
})();
