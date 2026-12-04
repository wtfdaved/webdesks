// ═══════════════════════════════════════════════════════════════
// WebDesks Security center (/secure/): two-step verification, the
// encrypted vault (password, recovery code, auto-lock) and sessions.
// ═══════════════════════════════════════════════════════════════
(() => {
    const K = window.K, V = window.WDVault, $ = K.$, $$ = K.$$, esc = K.esc, I = K.I;

    K.start({
        gate: $('#gate'), boot: $('#boot'),
        onReady: async ({ user }) => {
            try { await V.init(user.id); } catch (e) { }
            $('#app').hidden = false;
            render();
        }
    }).catch(e => { console.error(e); $('#boot').hidden = true; $('#gate').hidden = false; });

    async function render() {
        let st = null;
        try { st = K.online ? await K.mfa.status() : null; } catch (e) { }
        const mfaOn = !!(st && st.factors.length), vaultOn = !!V.header;
        const score = 40 + (mfaOn ? 35 : 0) + (vaultOn ? 25 : 0);
        $('#app').innerHTML = `<div class="sc-in">
            <header class="sc-top"><a class="icon-btn" href="/" title="Back to WebDesks">${I('arrow-left')}</a><h1>Security center</h1><div class="grow"></div><span class="small dim">${esc(K.user.email || '')}</span></header>
            <section class="sc-hero glass">
                <div class="score" style="--p:${score}%"><span>${score}</span></div>
                <div class="grow"><h2 style="margin:0 0 8px">${score === 100 ? 'Your account is locked down 🔐' : 'Strengthen your account'}</h2>
                <ul class="check-list">
                    <li>${I('check', 'sm yes')} Password sign-in over HTTPS, row-level security on every table</li>
                    <li>${mfaOn ? I('check', 'sm yes') : I('triangle-alert', 'sm no')} Two-step verification ${mfaOn ? 'is on' : 'is off — turn it on below'}</li>
                    <li>${vaultOn ? I('check', 'sm yes') : I('triangle-alert', 'sm no')} End-to-end encrypted vault ${vaultOn ? 'is set up' : 'not set up yet — it’s created the first time you open Circle'}</li>
                </ul></div>
            </section>
            <div class="sc-grid">
                <section class="sc-card glass"><h2>${I('smartphone')} Two-step verification</h2>
                    <p class="dim small">After your password, WebDesks asks for a 6-digit code from an authenticator app on your phone. With it on, encrypted Circle and Cut data can only be downloaded by a session that passed the second step.</p>
                    <div id="mfa">${!K.online ? '<p class="small dim">Connect to the internet to manage this.</p>' : mfaOn ? st.factors.map(f => `<div class="f-row"><span class="yes">${I('shield-check')}</span><div class="grow"><b>${esc(f.friendly_name || 'Authenticator app')}</b><div class="small dim">Added ${new Date(f.created_at).toLocaleDateString()}</div></div><button class="btn sm" data-rm="${f.id}">Remove</button></div>`).join('') + `<button class="btn wide" id="mfa-add">${I('plus', 'sm')} Add another authenticator</button>` : `<button class="btn primary wide" id="mfa-add">${I('shield-check', 'sm')} Turn on two-step verification</button>`}</div>
                </section>
                <section class="sc-card glass"><h2>${I('key-round')} Vault password</h2>
                    <p class="dim small">A second password, separate from sign-in, that encrypts Circle and Cut on your device (AES-256-GCM, Argon2id). WebDesks never sees it and can’t reset it.</p>
                    ${vaultOn ? `<button class="btn wide" id="v-pw">${I('key-round', 'sm')} Change vault password</button><button class="btn wide" id="v-rc">${I('refresh-cw', 'sm')} Create a new recovery code</button>` : `<a class="btn primary wide" href="/circle/">${I('lock', 'sm')} Set up your vault in Circle</a>`}
                </section>
                <section class="sc-card glass"><h2>${I('timer')} Auto-lock</h2>
                    <p class="dim small">Circle and Cut sync lock themselves after this much inactivity on this device, clearing decrypted data from memory.</p>
                    <select class="inp" id="v-lock" ${vaultOn ? '' : 'disabled'}>${[[1, '1 minute'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour']].map(([m, l]) => `<option value="${m}" ${V.uid && V.lockMinutes() === m ? 'selected' : ''}>${l}</option>`).join('')}</select>
                </section>
                <section class="sc-card glass"><h2>${I('log-out')} Sessions</h2>
                    <p class="dim small">Lost a device or signed in somewhere public? Sign out everywhere — every browser will need your password (and code) again.</p>
                    <button class="btn wide" id="out-all">${I('shield', 'sm')} Sign out on every device</button>
                </section>
                <section class="sc-card glass span2"><h2>${I('info')} How your data is protected</h2>
                    <ul class="check-list small dim">
                        <li>${I('lock', 'sm')} <span><b>Circle</b> (people, conversations, journal) and <b>Cut</b> project files are encrypted in your browser before they’re saved or synced. The server stores only ciphertext.</span></li>
                        <li>${I('key-round', 'sm')} <span>Your vault key is derived from your vault password with Argon2id (64 MiB memory, 3 passes), which makes guessing passwords slow and expensive even for someone with the database.</span></li>
                        <li>${I('hard-drive', 'sm')} <span><b>Cut</b> footage — your videos, photos and audio — never leaves your device.</span></li>
                        <li>${I('database', 'sm')} <span>Every table is protected by row-level security, so a signed-in member can only reach their own rows; with two-step on, the encrypted vault also requires a verified second step.</span></li>
                        <li>${I('eye-off', 'sm')} <span>Search, reminders and stats run on your device on decrypted data that only exists in memory while your vault is unlocked.</span></li>
                    </ul>
                    <div class="apps"><a class="app-link" href="/circle/"><span class="logo circle-logo" style="background:linear-gradient(135deg,#ff8fb1,#f0577f)">C</span>Circle</a><a class="app-link" href="/cut/"><span class="logo" style="background:linear-gradient(135deg,#2de2c2,#5b7bff,#8a3ffc)">✂</span>Cut</a><a class="app-link" href="/studio/"><span class="logo">S</span>Studio</a></div>
                </section>
            </div></div>`;
        if ($('#mfa-add')) $('#mfa-add').onclick = async () => { if (await K.mfa.enroll()) render(); };
        $$('[data-rm]').forEach(b => b.onclick = async () => { if (!await K.confirm('Remove this authenticator?', st.factors.length === 1 ? 'Two-step verification will be turned off.' : 'You can still sign in with your other authenticator.', 'Remove')) return; if (await K.mfa.remove(b.dataset.rm)) { K.toast('Authenticator removed'); render(); } });
        if ($('#v-pw')) $('#v-pw').onclick = changePw;
        if ($('#v-rc')) $('#v-rc').onclick = newRc;
        $('#v-lock').onchange = e => { V.setLockMinutes(+e.target.value); K.toast('Auto-lock updated'); };
        $('#out-all').onclick = async () => { if (await K.confirm('Sign out everywhere?', 'Every device and browser signed in to your account will be signed out, including this one.', 'Sign out everywhere')) K.signOut(true); };
    }
    async function changePw() {
        const ok = await K.modal({
            title: 'Change vault password',
            body: `<label class="lbl" for="cp1">Current vault password</label><input class="inp" type="password" id="cp1" autocomplete="current-password">
                <label class="lbl" for="cp2">New vault password</label><input class="inp" type="password" id="cp2" autocomplete="new-password"><div class="small dim strength" id="cps"></div>
                <label class="lbl" for="cp3">Confirm new password</label><input class="inp" type="password" id="cp3" autocomplete="new-password"><p class="err" id="cpe" hidden></p>`,
            actions: [{ label: 'Cancel' }, {
                label: 'Change password', primary: true, value: async b => {
                    const e = $('#cpe', b), a = $('#cp2', b).value;
                    if (!V.strength(a).ok) { e.textContent = 'Use at least 10 characters.'; e.hidden = false; return false; }
                    if (a !== $('#cp3', b).value) { e.textContent = 'The new passwords don’t match.'; e.hidden = false; return false; }
                    try { await V.changePassword($('#cp1', b).value, a); return true; } catch (x) { e.textContent = 'Your current vault password isn’t right.'; e.hidden = false; return false; }
                }
            }],
            onOpen: b => $('#cp2', b).addEventListener('input', e => { const s = V.strength(e.target.value); $('#cps', b).innerHTML = e.target.value ? `<span class="meter m${s.score}"><i></i><i></i><i></i><i></i></span> ${s.label}` : ''; })
        });
        if (ok) K.toast('Vault password changed ✓');
    }
    async function newRc() {
        const pw = await K.prompt('Confirm with your vault password', '', 'A new recovery code replaces the old one.', 'password');
        if (!pw) return;
        try {
            const code = await V.newRecoveryCode(pw);
            await K.modal({ title: 'Your new recovery code', body: `<p class="dim">The old code no longer works. Save this one somewhere safe.</p><div class="recovery mono">${esc(code)}</div><button class="btn sm" id="nrc-copy">${I('copy', 'sm')} Copy</button>`, actions: [{ label: 'I’ve saved it', primary: true, value: true }], onOpen: b => { $('#nrc-copy', b).onclick = () => navigator.clipboard.writeText(code).then(() => K.toast('Copied')); } });
        } catch (e) { K.toast('That vault password isn’t right.'); }
    }
})();
