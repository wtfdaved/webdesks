// WebDesks Trade — admin (owner only). Every call carries the unlocked
// session token and is re-checked in the database (trade__require owner).
(() => {
    const { $, esc, I } = K;
    const when = t => (t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
    const ago = t => {
        if (!t) return 'never';
        const s = (Date.now() - new Date(t).getTime()) / 1000;
        return s < 90 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago';
    };
    const call = async (fn, args = {}) => {
        try { return await TR.rpc(fn, { p_token: TR.token(), ...args }); }
        catch (e) { if (e.code === '28000' || e.code === '42501') TR.lock('expired'); throw e; }
    };
    const EVENTS = {
        unlock: 'Unlocked', unlock_failed: 'Wrong code', lockout: 'Locked out', unlock_while_locked: 'Tried while locked', code_set: 'Created access code',
        code_changed: 'Changed access code', change_code_failed: 'Wrong current code', owner_claimed: 'Claimed ownership', owner_set_by_sql: 'Owner set (SQL)',
        member_added: 'Access granted', admin_suspend: 'Access paused', admin_activate: 'Access resumed', admin_remove: 'Access removed',
        admin_reset_code: 'Code reset', admin_clear_lock: 'Lockout cleared', admin_sign_out: 'Sessions ended', admin_note: 'Note edited', admin_search: 'Account search', site_access: 'Features changed', site_ban: 'Banned', site_unban: 'Unbanned', waitlist_join: 'Joined waitlist', waitlist_approved: 'Waitlist approved', waitlist_declined: 'Waitlist declined', inbox_handled: 'Inbox message handled', stepup: 'Confirmed with access code', stepup_failed: 'Wrong code (confirm)', user_deleted: 'Account deleted', verify_paired: 'Verification connected', verify_policy: 'Verification policy', feature_mode: 'Feature mode changed', email_domain: 'Email domain blocklist', bulk_access: 'Bulk access change', mail_nudge: 'Asked to verify', mail_reply: 'Reply sent', mail_welcome: 'Welcome sent', mail_test: 'Test email'
    };
    const BAD = /failed|lockout|while_locked|ban|declined|deleted/;

    async function members() {
        const box = $('#members');
        let list;
        try { list = await call('trade_admin_members'); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
        $('#mem-h').innerHTML = `${I('users', 'sm')} Members · ${list.length}`;
        box.innerHTML = list.map(m => {
            const name = m.display_name || (m.username ? '@' + m.username : m.email);
            const pills = [
                m.role === 'owner' ? '<span class="pill warn">Owner</span>' : '',
                m.status === 'suspended' ? '<span class="pill bad">Paused</span>' : '<span class="pill ok">Active</span>',
                m.has_2fa ? `<span class="pill ok">${I('shield-check', 'sm')} 2-step</span>` : `<span class="pill bad">${I('shield-alert', 'sm')} No 2-step — can’t enter</span>`,
                m.code_set ? '<span class="pill">Code set</span>' : '<span class="pill warn">No code yet</span>',
                m.locked_until ? `<span class="pill bad">Locked until ${esc(when(m.locked_until))}</span>` : '',
                m.sessions ? `<span class="pill ok">${m.sessions} open now</span>` : ''
            ].join(' ');
            const own = m.role === 'owner';
            return `<div class="member" data-u="${esc(m.user_id)}">
                <div class="avatar">${esc(m.avatar || '👤')}</div>
                <div><b>${esc(name)}</b> ${pills}
                    <div class="meta"><span>${esc(m.email || '')}</span>${m.username ? `<span>@${esc(m.username)}</span>` : ''}<span>Added ${esc(when(m.added_at))}</span><span>Last unlock ${esc(ago(m.last_unlock_at))}</span><span>Last sign-in ${esc(ago(m.last_sign_in_at))}</span>${m.failed_count ? `<span class="warn">${m.failed_count} wrong code${m.failed_count > 1 ? 's' : ''}</span>` : ''}${m.note ? `<span>“${esc(m.note)}”</span>` : ''}</div>
                </div>
                <div class="acts">
                    ${m.sessions ? `<button class="btn sm" data-act="sign_out">${own ? 'End my other sessions' : 'End sessions'}</button>` : ''}
                    ${m.locked_until || m.failed_count ? '<button class="btn sm" data-act="clear_lock">Clear lockout</button>' : ''}
                    <button class="btn sm" data-act="note">Note</button>
                    ${own ? '' : `${m.code_set ? '<button class="btn sm" data-act="reset_code">Reset code</button>' : ''}
                        ${m.status === 'active' ? '<button class="btn sm" data-act="suspend">Pause</button>' : '<button class="btn sm" data-act="activate">Resume</button>'}
                        <button class="btn sm danger" data-act="remove">Remove</button>`}
                </div></div>`;
        }).join('') || '<p class="empty">No members.</p>';
    }

    async function act(user, action) {
        const confirms = {
            remove: ['Remove access?', 'They will be locked out immediately and their terminal data (journal, alerts, settings) is deleted.', 'Remove'],
            suspend: ['Pause access?', 'Their open sessions end now. You can resume access later.', 'Pause'],
            reset_code: ['Reset their access code?', 'Their sessions end now and they will create a new code next time they open the terminal.', 'Reset']
        };
        let note = null;
        if (confirms[action] && !await K.confirm(...confirms[action])) return;
        if (action === 'note') { note = await K.prompt('Note', '', 'A private note for yourself (200 characters)'); if (note == null) return; }
        try {
            const r = await call('trade_admin_update', { p_user: user, p_action: action, p_note: note });
            if (!r.ok) return K.toast(r.error, 4000);
            K.toast('Done'); members(); audit();
        } catch (e) { K.toast(e.message, 4000); }
    }

    async function find(q) {
        const box = $('#found');
        box.innerHTML = '<span class="spinner"></span>';
        let res;
        try { res = await call('trade_admin_find', { p_query: q }); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
        if (!res.length) { box.innerHTML = '<p class="empty">No WebDesks account with that exact username or email.</p>'; return; }
        box.innerHTML = res.map(u => `<div class="member" data-add="${esc(u.user_id)}">
            <div class="avatar">${esc(u.avatar || '👤')}</div>
            <div><b>${esc(u.display_name || (u.username ? '@' + u.username : u.email))}</b> ${u.has_2fa ? `<span class="pill ok">${I('shield-check', 'sm')} 2-step on</span>` : `<span class="pill warn">2-step off — they’ll be asked to turn it on</span>`}
                <div class="meta"><span>${esc(u.email)}</span>${u.username ? `<span>@${esc(u.username)}</span>` : ''}<span>Joined ${esc(when(u.created_at))}</span></div></div>
            <div class="acts">${u.member ? '<span class="pill">Already a member</span>' : `<button class="btn primary sm" data-grant>${I('user-plus', 'sm')} Give access</button>`}</div></div>`).join('');
    }

    async function audit() {
        let rows;
        try { rows = await call('trade_admin_audit', { p_limit: 200 }); } catch (e) { $('#audit').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
        $('#audit').innerHTML = rows.length ? `<table class="tbl audit"><thead><tr><th>When</th><th>Event</th><th>Member</th><th>By</th><th>Detail</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(when(r.at))}</td><td class="${BAD.test(r.event) ? 'down' : ''}">${esc(EVENTS[r.event] || r.event)}</td><td>${esc(r.who || '—')}</td><td>${esc(r.by || '—')}</td><td class="dim">${esc(r.detail && Object.keys(r.detail).length ? Object.entries(r.detail).map(([k, v]) => k + ': ' + String(v).slice(0, 60)).join(', ') : '')}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No events yet.</p>';
    }


    // ══ Site-wide: every account, feature access, bans, waitlist ══
    const FEATURES = [['trade', 'Trade', 'activity'], ['circle', 'Circle', 'heart'], ['cut', 'Cut', 'clapperboard'], ['studio', 'Studio', 'palette'], ['fitness', 'Fitness', 'flame']];
    const FNAME = Object.fromEntries(FEATURES.map(f => [f[0], f[1]]));
    const U = { q: '', filter: 'all', off: 0, lim: 25, rows: new Map() };
    const nameOf = u => u.display_name || (u.username ? '@' + u.username : u.email);

    async function stats() {
        let s; try { s = await call('site_admin_stats'); } catch (e) { return; }
        const t = (k, v, sub) => `<div class="kv glass-in"><small>${k}</small><b>${v}</b>${sub ? `<span class="small dim">${sub}</span>` : ''}</div>`;
        $('#stats').innerHTML = t('Accounts', s.users, `+${s.new_7d} this week`) + t('Active 7 days', s.active_7d) + t('Two-step on', s.with_2fa, s.users ? Math.round(100 * s.with_2fa / s.users) + '%' : '') +
            t('Trade members', s.trade_members) + t('Waitlist', s.waitlist) + t('Restricted', s.restricted) + t('Banned', s.banned);
        $('#wl-n').textContent = s.waitlist || '';
    }

    // ══ People: real-user signals, bulk actions, details, delete, access ══
    const FLAG = { disposable: 'Throwaway email domain', never_back: 'Never came back after signing up', no_data: 'Nothing saved yet', random_email: 'Random-looking address', unverified: 'Email not confirmed' };
    const realPill = u => u.verified ? `<span class="pill ok" title="Confirmed their email">${I('shield-check', 'sm')} Verified</span>`
        : u.score >= 60 ? `<span class="pill" title="${esc((u.flags || []).map(f => FLAG[f]).join(' · '))}">Likely real · ${u.score}</span>`
        : u.score >= 35 ? `<span class="pill warn" title="${esc((u.flags || []).map(f => FLAG[f]).join(' · '))}">Unconfirmed · ${u.score}</span>`
        : `<span class="pill bad" title="${esc((u.flags || []).map(f => FLAG[f]).join(' · '))}">Suspicious · ${u.score}</span>`;
    const TOOLS = () => { const R = window.WD_ROUTES; if (!R) return []; const seen = new Set(); return R.ROUTES.filter(r => !r.dt && !seen.has(r.tab) && seen.add(r.tab)).map(r => ['tool:' + r.tab, r.name]); };
    const keyName = k => FNAME[k] || (TOOLS().find(t => t[0] === k) || [k, k.replace(/^tool:/, '')])[1];
    const SEL = new Set();
    let TRUST = null;
    async function trust() { try { TRUST = await call('site_admin_trust'); } catch (e) { TRUST = null; } return TRUST; }

    async function users() {
        const box = $('#users');
        let r;
        try { r = await call('site_admin_users', { p_query: U.q, p_filter: U.filter, p_offset: U.off, p_limit: U.lim }); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
        U.rows = new Map(r.users.map(u => [u.user_id, u]));
        [...SEL].forEach(id => { if (!U.rows.has(id)) SEL.delete(id); });
        $('#users-h').innerHTML = `${I('users', 'sm')} Accounts · ${r.total}${r.suspicious ? ` · <button class="linkish" data-u-filter="suspicious">${r.suspicious} look suspicious</button>` : ''}`;
        box.innerHTML = r.users.map(u => {
            const off = u.blocked || [];
            const own = u.is_me || (u.trade && u.trade.role === 'owner');
            const pills = [
                u.is_me ? '<span class="pill warn">You · owner</span>' : '',
                realPill(u),
                u.banned ? '<span class="pill bad">Banned</span>' : '',
                u.has_2fa ? `<span class="pill ok">${I('shield-check', 'sm')} 2-step</span>` : '',
                u.trade ? `<span class="pill ${u.trade.status === 'active' ? 'ok' : 'warn'}">Trade ${u.trade.role === 'owner' ? 'owner' : u.trade.status === 'active' ? 'member' : 'paused'}</span>` : '',
                u.waitlist && u.waitlist.status === 'pending' ? '<span class="pill warn">Waitlist</span>' : '',
                ...off.map(f => `<span class="pill bad">${esc(keyName(f))} off</span>`),
                ...(u.granted || []).map(f => `<span class="pill ok">${esc(keyName(f))} granted</span>`)
            ].join(' ');
            return `<div class="member ${SEL.has(u.user_id) ? 'sel' : ''}" data-uu="${esc(u.user_id)}">
                <div class="avatar u-pick">${own ? esc(u.avatar || '👤') : `<input type="checkbox" class="u-sel" aria-label="Select ${esc(u.email)}" ${SEL.has(u.user_id) ? 'checked' : ''}>`}</div>
                <div><b>${esc(nameOf(u))}</b> ${pills}
                    <div class="meta"><span>${esc(u.email || '')}</span>${u.username ? `<span>@${esc(u.username)}</span>` : ''}<span>Joined ${esc(when(u.created_at))}</span><span>Last sign-in ${esc(ago(u.last_sign_in_at))}</span>${u.note ? `<span>“${esc(u.note)}”</span>` : ''}</div></div>
                <div class="acts"><button class="btn sm" data-u-act="details">${I('info', 'sm')} Details</button>${own ? '' : `<button class="btn sm" data-u-act="access">${I('sliders-horizontal', 'sm')} Access</button>
                    ${!u.trade && !off.includes('trade') && !u.banned ? `<button class="btn sm" data-u-act="trade">${I('user-plus', 'sm')} Give Trade</button>` : ''}
                    ${u.banned ? '<button class="btn sm" data-u-act="unban">Unban</button>' : '<button class="btn sm" data-u-act="ban">Ban</button>'}
                    <button class="btn sm danger" data-u-act="delete" title="Delete this account">${I('trash-2', 'sm')}</button>`}</div></div>`;
        }).join('') || '<p class="empty">No accounts match.</p>';
        const pages = Math.ceil(r.total / U.lim), pg = Math.floor(U.off / U.lim);
        $('#u-pager').innerHTML = pages > 1 ? `<button class="btn sm" data-pg="-1" ${pg === 0 ? 'disabled' : ''}>${I('chevron-left', 'sm')}</button><span class="small dim num">Page ${pg + 1} of ${pages}</span><button class="btn sm" data-pg="1" ${pg >= pages - 1 ? 'disabled' : ''}>${I('chevron-right', 'sm')}</button>` : '';
        bulkBar();
    }
    function bulkBar() {
        const bar = $('#u-bulk'), n = SEL.size;
        bar.hidden = !n;
        if (!n) return;
        bar.innerHTML = `<b>${n} selected</b><button class="btn sm" data-bulk="verify">${I('mail', 'sm')} Ask to verify</button><button class="btn sm" data-bulk="restrict">${I('sliders-horizontal', 'sm')} Turn off…</button><button class="btn sm" data-bulk="allow">Turn back on…</button><button class="btn sm danger" data-bulk="delete">${I('trash-2', 'sm')} Delete ${n}</button><span class="sp"></span><button class="btn sm ghost" data-bulk="clear">Clear</button>`;
    }
    async function bulk(act) {
        const ids = [...SEL], list = ids.map(id => U.rows.get(id)).filter(Boolean);
        if (act === 'clear') { SEL.clear(); return users(); }
        if (act === 'delete') return deleteUsers(list);
        if (act === 'verify') {
            try { const r = await TR.mail('nudge', { users: ids }); K.toast(`Verification request sent to ${r.sent}${r.failed ? ` · ${r.failed} failed` : ''}${r.skipped ? ` · ${r.skipped} skipped` : ''}`, 5000); mailStatus(); } catch (e) { K.toast(e.message, 5000); }
            return;
        }
        const keys = await pickKeys(act === 'restrict' ? `Turn off for ${ids.length} accounts` : `Turn back on for ${ids.length} accounts`);
        if (!keys || !keys.length) return;
        try {
            const r = await call('site_admin_bulk_access', { p_users: ids, p_block: act === 'restrict' ? keys : [], p_unblock: act === 'allow' ? keys : [] });
            if (!r.ok) return K.toast(r.error, 4000);
            K.toast(`Updated ${r.updated} accounts ✓`); users(); audit();
        } catch (e) { K.toast(e.message, 4000); }
    }
    function pickKeys(title) {
        return K.modal({
            title, wide: true,
            body: `<p class="lbl" style="margin-top:0">Apps</p><div class="acc-grid">${FEATURES.map(([k, l, ic]) => `<label class="acc"><span>${I(ic, 'sm')} ${l}</span><input type="checkbox" class="switch" data-k="${k}"></label>`).join('')}</div>
                <p class="lbl">Tools</p><div class="acc-grid tools">${TOOLS().map(([k, l]) => `<label class="acc"><span>${esc(l)}</span><input type="checkbox" class="switch" data-k="${esc(k)}"></label>`).join('')}</div>`,
            actions: [{ label: 'Cancel' }, { label: 'Apply', primary: true, value: b => [...b.querySelectorAll('[data-k]:checked')].map(i => i.dataset.k) }]
        });
    }

    // One person: apps (allowed / off / granted for invite-only) and tools (on / off).
    async function editAccess(u) {
        if (!TRUST) await trust();
        const modes = (TRUST && TRUST.features) || {};
        const blocked = new Set(u.blocked || []), granted = new Set(u.granted || []);
        const appRow = ([k, label, ic]) => {
            const md = modes[k] || 'everyone';
            const val = blocked.has(k) ? 'off' : granted.has(k) ? 'grant' : 'on';
            return `<div class="acc"><span>${I(ic, 'sm')} ${label}${md !== 'everyone' ? ` <small class="dim">· ${md === 'invite' ? 'invite-only' : 'off for everyone'}</small>` : ''}</span>
                <select class="inp sm" data-app="${k}"><option value="on" ${val === 'on' ? 'selected' : ''}>${md === 'invite' ? 'No invite' : 'Allowed'}</option>${md === 'invite' ? `<option value="grant" ${val === 'grant' ? 'selected' : ''}>Invited ✓</option>` : ''}<option value="off" ${val === 'off' ? 'selected' : ''}>Blocked</option></select></div>`;
        };
        const v = await K.modal({
            title: `Access for ${nameOf(u)}`, wide: true,
            body: `<p class="small dim" style="margin-top:0">Apps are enforced by the database (their data is refused). Tools run in the browser, so for tools this hides and blocks them for this account while signed in.</p>
                <p class="lbl">Apps</p><div class="acc-grid">${FEATURES.map(appRow).join('')}</div>
                <p class="lbl">Tools <button type="button" class="linkish" id="acc-all">all on</button> · <button type="button" class="linkish" id="acc-none">all off</button></p>
                <div class="acc-grid tools">${TOOLS().map(([k, l]) => `<label class="acc"><span>${esc(l)}</span><input type="checkbox" class="switch" data-t="${esc(k)}" ${blocked.has(k) ? '' : 'checked'}></label>`).join('')}</div>
                <label class="lbl" for="acc-note">Private note (optional)</label><input class="inp" id="acc-note" maxlength="200" value="${esc(u.note || '')}">`,
            onOpen: b => { $('#acc-all', b).onclick = () => b.querySelectorAll('[data-t]').forEach(i => { i.checked = true; }); $('#acc-none', b).onclick = () => b.querySelectorAll('[data-t]').forEach(i => { i.checked = false; }); },
            actions: [{ label: 'Cancel' }, { label: 'Save', primary: true, value: b => ({
                blocked: [...[...b.querySelectorAll('[data-app]')].filter(s => s.value === 'off').map(s => s.dataset.app), ...[...b.querySelectorAll('[data-t]')].filter(i => !i.checked).map(i => i.dataset.t)],
                granted: [...b.querySelectorAll('[data-app]')].filter(s => s.value === 'grant').map(s => s.dataset.app),
                note: $('#acc-note', b).value }) }]
        });
        if (!v) return;
        try {
            const r = await call('site_admin_set_access_v2', { p_user: u.user_id, p_blocked: v.blocked, p_granted: v.granted, p_note: v.note });
            if (!r.ok) return K.toast(r.error, 4000);
            K.toast(v.blocked.length ? `Saved — ${v.blocked.length} turned off` : 'Saved — everything on'); users(); stats(); audit();
        } catch (e) { K.toast(e.message, 4000); }
    }

    // Step-up: re-enter the access code (valid 5 minutes) before deleting.
    async function stepup() {
        const code = await K.modal({
            title: 'Confirm it’s you',
            body: `<p class="small dim" style="margin-top:0">Deleting accounts can’t be undone, so enter your Trade access code. It stays confirmed for 5 minutes.</p><input class="inp code-inp" id="su-code" type="password" autocomplete="current-password" aria-label="Access code">`,
            actions: [{ label: 'Cancel' }, { label: 'Confirm', primary: true, value: b => $('#su-code', b).value || false }]
        });
        if (!code) return false;
        const r = await call('site_admin_stepup', { p_code: code });
        if (r.locked) { K.toast(r.error, 5000); TR.lock('locked'); return false; }
        if (!r.ok) { K.toast(r.error, 4000); return false; }
        return true;
    }
    async function deleteUsers(list) {
        list = list.filter(u => !u.is_me && !(u.trade && u.trade.role === 'owner'));
        if (!list.length) return;
        const one = list.length === 1, phrase = one ? list[0].email : `DELETE ${list.length}`;
        const v = await K.modal({
            title: one ? `Delete ${list[0].email}?` : `Delete ${list.length} accounts?`,
            body: `<p style="margin-top:0">This permanently deletes ${one ? 'the account' : 'these accounts'} and ${one ? 'its' : 'their'} saved data (Desk, Fitness, vaults, Trade). It can’t be undone. A record of the email and date is kept.</p>
                ${one ? '' : `<p class="small dim">${list.slice(0, 8).map(u => esc(u.email)).join(', ')}${list.length > 8 ? ` and ${list.length - 8} more` : ''}</p>`}
                <label class="lbl" for="del-confirm">Type <b>${esc(phrase)}</b> to confirm</label><input class="inp" id="del-confirm" autocomplete="off" spellcheck="false">
                <label class="lbl" for="del-reason">Reason (kept with the record, optional)</label><input class="inp" id="del-reason" maxlength="200" placeholder="e.g. fake sign-up">`,
            actions: [{ label: 'Cancel' }, { label: one ? 'Delete account' : `Delete ${list.length}`, danger: true, value: b => {
                if ($('#del-confirm', b).value.trim().toLowerCase() !== phrase.toLowerCase()) { K.toast('Type it exactly to confirm'); return false; }
                return { confirm: $('#del-confirm', b).value.trim(), reason: $('#del-reason', b).value };
            } }]
        });
        if (!v) return;
        const go = () => call('site_admin_delete_users', { p_users: list.map(u => u.user_id), p_confirm: v.confirm, p_reason: v.reason || null });
        try {
            let r = await go();
            if (!r.ok && r.stepup) { if (!await stepup()) return; r = await go(); }
            if (!r.ok) return K.toast(r.error, 5000);
            K.toast(`Deleted ${r.deleted} account${r.deleted === 1 ? '' : 's'}${r.skipped && r.skipped.length ? ` · skipped ${r.skipped.length}` : ''} ✓`, 5000);
            list.forEach(u => SEL.delete(u.user_id));
            users(); stats(); members(); waitlist(); audit(); safety();
        } catch (e) { K.toast(e.message, 5000); }
    }

    async function details(u) {
        let d;
        try { d = await call('site_admin_user_detail', { p_user: u.user_id }); } catch (e) { return K.toast(e.message, 4000); }
        if (!d.ok) return K.toast(d.error, 4000);
        const row = (k, v) => `<div class="kv"><small>${k}</small><b>${v}</b></div>`;
        const own = u.is_me || (u.trade && u.trade.role === 'owner');
        const v = await K.modal({
            title: nameOf(u), wide: true,
            body: `<p class="small dim" style="margin-top:0">${esc(u.email)} · joined ${esc(when(u.created_at))} · last sign-in ${esc(ago(u.last_sign_in_at))}</p>
                <div class="det-real">${realPill(u)} ${(u.flags || []).filter(f => f !== 'unverified' || !u.verified).map(f => `<span class="pill">${esc(FLAG[f])}</span>`).join(' ') || '<span class="small dim">No warning signs</span>'}</div>
                <div class="win-grid num" style="margin:10px 0">
                    ${row('Email', u.verified ? 'Confirmed' + (d.verify && d.verify.verified_at ? ' ' + esc(when(d.verify.verified_at)) : '') : d.verify && d.verify.last_sent_at ? 'Code sent ' + esc(ago(d.verify.last_sent_at)) : 'Not confirmed')}
                    ${row('Two-step', u.has_2fa ? 'On' : 'Off')}
                    ${row('Desk', d.data.desk_kb != null ? `${d.data.desk_kb} KB · ${esc(ago(d.data.desk_updated))}` : 'Nothing saved')}
                    ${row('Fitness · vault · Trade', [d.data.fitness ? 'Fitness' : '', d.data.vault ? 'Vault' : '', d.data.trade_data ? 'Trade' : ''].filter(Boolean).join(' · ') || '—')}
                    ${row('Trade', u.trade ? esc(u.trade.role === 'owner' ? 'Owner' : u.trade.status) : u.waitlist ? 'Waitlist · ' + esc(u.waitlist.status) : 'No access')}
                    ${row('Turned off', (u.blocked || []).length ? esc((u.blocked || []).map(keyName).join(', ')) : 'Nothing')}
                </div>
                ${d.inbox.length ? `<p class="lbl">Messages they sent</p>${d.inbox.map(i => `<div class="small">${esc(i.kind === 'trade_access' ? 'Trade access request' : i.subject || 'Contact')} · <span class="dim">${esc(ago(i.at))}</span></div>`).join('')}` : ''}
                ${d.mail.length ? `<p class="lbl">Emails sent to them</p>${d.mail.map(m => `<div class="small">${esc(MAILKIND[m.kind] || m.kind)} · ${m.ok ? 'sent' : '<span class="down">failed</span>'} · <span class="dim">${esc(ago(m.at))}</span></div>`).join('')}` : ''}
                ${d.events.length ? `<p class="lbl">Activity</p><div class="det-ev">${d.events.map(e => `<div class="small"><span class="${BAD.test(e.event) ? 'down' : ''}">${esc(EVENTS[e.event] || e.event)}</span> · <span class="dim">${esc(when(e.at))}</span></div>`).join('')}</div>` : ''}`,
            actions: own ? [{ label: 'Close' }] : [{ label: 'Close' }, ...(u.verified ? [] : [{ label: 'Ask to verify', value: 'verify' }]), { label: 'Access…', value: 'access' }, { label: 'Delete…', danger: true, value: 'delete' }]
        });
        if (v === 'access') editAccess(u);
        else if (v === 'delete') deleteUsers([u]);
        else if (v === 'verify') { try { const r = await TR.mail('nudge', { users: [u.user_id] }); K.toast(r.sent ? 'Verification request sent ✓' : 'Couldn’t send', 4000); } catch (e) { K.toast(e.message, 4000); } }
    }

    // CSV of every account in the current filter (with real-user signals).
    async function exportCsv() {
        try {
            const r = await call('site_admin_users', { p_query: U.q, p_filter: U.filter, p_offset: 0, p_limit: 5000 });
            const q = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
            const head = ['email', 'username', 'joined', 'last_sign_in', 'verified', 'score', 'flags', 'two_step', 'trade', 'banned', 'turned_off'];
            const rows = r.users.map(u => [u.email, u.username, u.created_at, u.last_sign_in_at, u.verified, u.score, (u.flags || []).join(' '), u.has_2fa, u.trade ? u.trade.role + '/' + u.trade.status : '', u.banned, (u.blocked || []).join(' ')].map(q).join(','));
            const url = URL.createObjectURL(new Blob([head.join(',') + '\n' + rows.join('\n')], { type: 'text/csv' }));
            const a = document.createElement('a'); a.href = url; a.download = `webdesks-accounts-${new Date().toISOString().slice(0, 10)}.csv`; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            K.toast(`Exported ${r.users.length} accounts`);
        } catch (e) { K.toast(e.message, 4000); }
    }

    // ── Safety tab: verification policy, feature modes, sign-up protection, deleted record ──
    async function safety() {
        const box = $('#safety'); const t = await trust();
        if (!t) { box.innerHTML = '<p class="err">Needs the database migration 20261213120000_site_trust.sql.</p>'; return; }
        const v = t.verify || {}, modes = t.features || {};
        const pair = MAIL.verify || {};
        const sel = (k, md) => `<select class="inp sm" data-mode="${esc(k)}"><option value="everyone" ${md === 'everyone' ? 'selected' : ''}>Everyone</option><option value="invite" ${md === 'invite' ? 'selected' : ''}>Invite-only</option><option value="off" ${md === 'off' ? 'selected' : ''}>Off for everyone</option></select>`;
        box.innerHTML = `
            <section class="sf"><h3>${I('shield-check', 'sm')} Real people only</h3>
                <p class="small dim">Members confirm their email with a 6-digit code. ${t.counts.verified} of ${t.counts.users} accounts are confirmed. ${pair.available ? (pair.paired ? '<span class="ok-t">Verification is connected.</span>' : '') : '<b class="down">Needs email sending (RESEND_API_KEY) to work.</b>'}</p>
                <div class="seg sf-mode" id="sf-mode">${[['off', 'Off'], ['nudge', 'Ask (banner)'], ['required', 'Required']].map(([k, l]) => `<button data-v="${k}" class="${(v.mode || 'nudge') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
                <label class="check" style="margin:10px 0 0">With “Required”, unconfirmed accounts get <input class="inp num xs" id="sf-grace" type="number" min="0" max="90" value="${v.grace_days ?? 7}"> days — counted from sign-up, or from the day you switch it on if that’s later — then lose member apps and tools until they confirm.${v.mode === 'required' && v.since ? ` <span class="dim">Required since ${esc(when(v.since))}.</span>` : ''}</label>
                <div class="row gap" style="margin-top:10px"><button class="btn sm primary" id="sf-save">Save</button><button class="btn sm" id="sf-nudge">${I('mail', 'sm')} Ask everyone unconfirmed to verify</button></div></section>
            <section class="sf"><h3>${I('sliders-horizontal', 'sm')} Who can use each app and tool</h3>
                <p class="small dim">“Invite-only” means only people you mark as invited (in their Access) can use it. You can always use everything.</p>
                <p class="small dim"><b>Trade is public.</b> Everyone = open to the public (guests get the basic terminal, any signed-in account gets every tool) · Invite-only = guests keep the basics, member tools only for invited accounts · Off = Trade shows “Back soon” to everyone but you.</p>
                <div class="acc-grid">${FEATURES.map(([k, l, ic]) => `<div class="acc"><span>${I(ic, 'sm')} ${l}</span>${sel(k, modes[k] || 'everyone')}</div>`).join('')}</div>
                <details class="sf-tools"><summary>Tools (${TOOLS().length})</summary><div class="acc-grid tools">${TOOLS().map(([k, l]) => `<div class="acc"><span>${esc(l)}</span>${sel(k, modes[k] || 'everyone')}</div>`).join('')}</div></details></section>
            <section class="sf"><h3>${I('shield-alert', 'sm')} Sign-up protection</h3>
                <p class="small dim">New sign-ups from throwaway or blocked email domains are refused before the account exists. Turn it on once in Supabase → Authentication → Hooks → <b>Before user created</b> → Postgres → <span class="mono">public.hook_before_user_created</span>.</p>
                <form class="row gap" id="sf-dom"><input class="inp" id="sf-dom-q" placeholder="block a domain, e.g. spam.example" maxlength="253" style="flex:1"><button class="btn sm primary">Block</button></form>
                <div class="sf-doms">${t.domains.filter(d => d.kind === 'blocked').map(d => `<span class="pill bad">${esc(d.domain)} <button class="linkish" data-undom="${esc(d.domain)}" aria-label="Unblock ${esc(d.domain)}">✕</button></span>`).join(' ') || '<span class="small dim">No extra domains blocked.</span>'}</div>
                <p class="small dim" style="margin-top:6px">${t.domains.filter(d => d.kind === 'disposable').length} known throwaway-email domains are blocked automatically.</p></section>
            <section class="sf"><h3>${I('trash-2', 'sm')} Deleted accounts</h3>
                ${t.deleted.length ? `<table class="tbl audit"><thead><tr><th>Email</th><th>Joined</th><th>Deleted</th><th>Reason</th></tr></thead><tbody>${t.deleted.map(x => `<tr><td>${esc(x.email || '')}</td><td>${esc(when(x.joined_at))}</td><td>${esc(when(x.deleted_at))}</td><td>${esc(x.reason || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">None yet.</p>'}</section>`;
        $('#sf-mode').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; $$('#sf-mode button').forEach(x => x.classList.toggle('on', x === b)); };
        $('#sf-save').onclick = async () => {
            const mode = $('#sf-mode .on').dataset.v, grace = Math.max(0, Math.min(90, +$('#sf-grace').value || 0));
            if (mode === 'required' && (t.verify || {}).mode !== 'required' && !await K.confirm('Require email confirmation?', `Everyone unconfirmed sees a banner now and has ${grace} days to confirm; after that they lose member apps and tools until they do. Tip: first use “Ask everyone unconfirmed to verify”.`, 'Require', false)) return;
            const r = await call('site_admin_set_verify', { p_mode: mode, p_grace: grace });
            K.toast(r.ok ? 'Saved ✓' : r.error, 3000); safety(); audit();
        };
        $('#sf-nudge').onclick = async e => {
            e.target.disabled = true;
            try {
                const list = await call('site_admin_users', { p_query: '', p_filter: 'unverified', p_offset: 0, p_limit: 50 });
                const ids = list.users.filter(u => !u.is_me).map(u => u.user_id);
                if (!ids.length) { K.toast('Everyone is confirmed ✓'); return; }
                if (!await K.confirm(`Email ${ids.length} unconfirmed account${ids.length === 1 ? '' : 's'}?`, 'Each gets a short note asking them to confirm their email (up to 50 at a time).', 'Send', false)) return;
                const r = await TR.mail('nudge', { users: ids });
                K.toast(`Sent ${r.sent}${r.failed ? ` · ${r.failed} failed` : ''}`, 5000); mailStatus();
            } catch (x) { K.toast(x.message, 5000); } finally { e.target.disabled = false; }
        };
        box.querySelectorAll('[data-mode]').forEach(s => { s.onchange = async () => {
            const r = await call('site_admin_set_feature', { p_feature: s.dataset.mode, p_mode: s.value });
            K.toast(r.ok ? `${keyName(s.dataset.mode)}: ${s.options[s.selectedIndex].text}` : r.error, 3000); TRUST = null; audit();
        }; });
        $('#sf-dom').onsubmit = async e => { e.preventDefault(); const r = await call('site_admin_domain', { p_domain: $('#sf-dom-q').value, p_add: true }); if (!r.ok) return K.toast(r.error, 4000); K.toast('Blocked ✓'); safety(); };
        box.querySelectorAll('[data-undom]').forEach(b => { b.onclick = async () => { await call('site_admin_domain', { p_domain: b.dataset.undom, p_add: false }); safety(); }; });
    }

    async function userAct(id, act) {
        const u = U.rows.get(id); if (!u) return;
        try {
            if (act === 'access') return editAccess(u);
            if (act === 'details') return details(u);
            if (act === 'delete') return deleteUsers([u]);
            if (act === 'ban' || act === 'unban') {
                const ban = act === 'ban';
                if (ban && !await K.confirm(`Ban ${nameOf(u)}?`, 'They are signed out everywhere, can’t sign in again, and every feature refuses their data until you unban them. Nothing is deleted.', 'Ban')) return;
                const r = await call('site_admin_ban', { p_user: id, p_ban: ban });
                if (!r.ok) return K.toast(r.error, 4000);
                K.toast(ban ? (r.auth ? 'Banned' : 'Banned in WebDesks (couldn’t update the sign-in service — they may stay signed in until their session expires)') : 'Unbanned', 5000);
            } else if (act === 'trade') {
                const r = await call('trade_admin_add', { p_user: id });
                if (!r.ok) return K.toast(r.error, 4000);
                K.toast('Trade access granted ✓');
                members();
            }
            users(); stats(); audit();
        } catch (e) { K.toast(e.message, 4000); }
    }

    const WL = new Map();
    async function waitlist() {
        const box = $('#waitlist');
        let list; try { list = await call('site_admin_waitlist'); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
        WL.clear(); list.forEach(w => WL.set(w.user_id, w));
        const pend = list.filter(w => w.status === 'pending');
        $('#wl-h').innerHTML = `${I('clock', 'sm')} Waitlist · ${pend.length} waiting`;
        box.innerHTML = list.map(w => `<div class="member" data-wl="${esc(w.user_id)}">
            <div class="avatar">${esc(w.avatar || '👤')}</div>
            <div><b>${esc(nameOf(w))}</b> ${w.status === 'pending' ? '<span class="pill warn">Waiting</span>' : w.status === 'approved' ? '<span class="pill ok">Approved</span>' : '<span class="pill bad">Declined</span>'} ${w.has_2fa ? `<span class="pill ok">${I('shield-check', 'sm')} 2-step</span>` : '<span class="pill">No 2-step yet</span>'}
                <div class="meta"><span>${esc(w.email || '')}</span><span>Asked ${esc(ago(w.since))}</span><span>Account since ${esc(when(w.joined))}</span></div>
                ${w.reason ? `<p class="small" style="margin:6px 0 0">“${esc(w.reason)}”</p>` : ''}</div>
            <div class="acts">${w.status === 'pending' ? `<button class="btn sm" data-wl-act="0">Decline</button><button class="btn primary sm" data-wl-act="1">${I('check', 'sm')} Approve</button>` : ''}</div></div>`).join('') || '<p class="empty">Nobody is waiting.</p>';
    }
    async function decide(id, approve) {
        try {
            const r = await call('site_admin_waitlist_decide', { p_user: id, p_approve: approve });
            if (!r.ok) return K.toast(r.error, 4000);
            K.toast(approve ? 'Approved — they can open Trade once two-step is on' : 'Declined'); waitlist(); stats(); members(); audit();
            const w = WL.get(id);
            if (approve && w && w.email) compose({ kind: 'welcome', user: id, to: w.email, subject: 'You’re in — welcome to WebDesks Trade', body: TPL.invite.body(w) });
        } catch (e) { K.toast(e.message, 4000); }
    }
    // ── Inbox: contact messages + Trade access requests ──
    async function inbox() {
        const box = $('#inbox');
        let list;
        try { list = await call('site_admin_inbox', { p_kind: $('#ib-kind').value, p_open_only: $('#ib-open').checked, p_limit: 150 }); }
        catch (e) { box.innerHTML = `<p class="err">${esc(/site_admin_inbox/.test(e.message) ? 'The inbox needs the database migration 20261211120000_site_inbox.sql.' : e.message)}</p>`; return; }
        const open = list.filter(m => !m.handled).length;
        $('#ib-h').innerHTML = `${I('inbox', 'sm')} Inbox · ${list.length}${open ? ` · ${open} open` : ''}`;
        box.innerHTML = list.map(m => {
            const isReq = m.kind === 'trade_access';
            const acct = m.account_id ? (m.trade_status ? `<span class="pill ok">Trade ${esc(m.trade_status === 'active' ? 'member' : m.trade_status)}</span>` : '<span class="pill">Has an account</span>') : (isReq ? '<span class="pill warn">No account yet</span>' : '');
            IB.set(String(m.id), m);
            return `<div class="member ib ${m.handled ? 'done' : ''}" data-ib="${esc(String(m.id))}" ${m.account_id ? `data-acct="${esc(m.account_id)}"` : ''}>
                <div class="avatar">${isReq ? '🔑' : '✉️'}</div>
                <div><b>${esc(m.name || m.email)}</b> <span class="pill ${isReq ? 'warn' : ''}">${isReq ? 'Trade access' : 'Contact'}</span> ${acct} ${m.emailed ? '<span class="pill ok">Emailed</span>' : m.mail_error ? `<span class="pill bad" title="${esc(m.mail_error)}">Alert failed</span>` : ''} ${m.acked ? '<span class="pill">Confirmed to sender</span>' : ''} ${m.replied_at ? `<span class="pill ok">Replied ${esc(ago(m.replied_at))}</span>` : ''} ${m.handled ? '<span class="pill">Done</span>' : ''}
                    <div class="meta"><span>${esc(m.email)}</span><span>${esc(ago(m.created_at))}</span>${m.subject ? `<span>${esc(m.subject)}</span>` : ''}</div>
                    ${m.message ? `<p class="small ib-msg">${esc(m.message)}</p>` : ''}</div>
                <div class="acts"><button class="btn sm" data-ib-act="reply">${I('mail', 'sm')} Reply</button>
                    ${isReq && m.account_id && !m.trade_status ? `<button class="btn sm primary" data-ib-act="grant">${I('user-plus', 'sm')} Give Trade</button>` : ''}
                    <button class="btn sm" data-ib-act="${m.handled ? 'reopen' : 'done'}">${m.handled ? 'Reopen' : `${I('check', 'sm')} Done`}</button></div></div>`;
        }).join('') || `<p class="empty">${$('#ib-open').checked ? 'Nothing open — all caught up.' : 'No messages yet.'}</p>`;
    }
    // Reply templates: pick one, your email app opens with it filled in (edit before sending).
    const IB = new Map();
    const TPL = {
        invite: { t: 'Trade is open — how to start', when: m => m.kind === 'trade_access', body: () => `Hi,\n\nThanks for your interest in WebDesks Trade — it’s now open to everyone, no invite or access code needed.\n\nTo open it:\n1. Go to https://webdesks.app/trade/app/ — the basic terminal works right away, no account needed.\n2. For every tool (journal, alerts, labs, recap…), sign in or create a free account at https://webdesks.app/login with this email.\n\nTrade is an information tool — please read the risk disclaimer: https://webdesks.app/disclaimer\n\nEnjoy,\nWebDesks` },
        account: { t: 'Create an account first', when: m => m.kind === 'trade_access' && !m.account_id, body: () => `Hi,\n\nThanks for asking about WebDesks Trade. Access is tied to a WebDesks account, so the first step is to create a free one with this email address at https://webdesks.app/login?mode=signup.\n\nOnce you have, reply here (or request access from https://webdesks.app/trade) and I’ll set you up.\n\nThanks,\nWebDesks` },
        later: { t: 'Not right now (waitlist)', when: m => m.kind === 'trade_access', body: () => `Hi,\n\nThanks for your interest in WebDesks Trade. It’s a small private beta and I’m not adding new members right now, but you’re on the list and I’ll email you as soon as a spot opens.\n\nThanks for your patience,\nWebDesks` },
        thanks: { t: 'Thanks — looking into it', when: m => m.kind === 'contact', body: m => `Hi${m.name ? ' ' + m.name : ''},\n\nThanks for getting in touch about “${m.subject || 'WebDesks'}”. I’m looking into it and will follow up shortly.\n\nBest,\nWebDesks` },
        blank: { t: 'Blank reply', when: () => true, body: () => '' }
    };
    // Pick a template → edit it → send from WebDesks (or open your email app).
    function replyTo(m) {
        const opts = Object.entries(TPL).filter(([, x]) => x.when(m));
        K.modal({
            title: `Reply to ${m.email}`,
            body: `<p class="small dim" style="margin-top:0">Pick a starting point — you can edit it before it goes.</p><div class="tpl-list">${opts.map(([k, x]) => `<button class="btn" data-tpl="${k}">${esc(x.t)}</button>`).join('')}</div>`,
            onOpen: (b, close) => b.addEventListener('click', e => {
                const k = e.target.closest('[data-tpl]'); if (!k) return;
                close();
                const quote = m.message ? `\n\n— You wrote —\n${m.message.split('\n').map(l => '> ' + l).join('\n')}` : '';
                compose({ kind: k.dataset.tpl === 'invite' ? 'welcome' : 'reply', id: m.id, to: m.email, subject: m.kind === 'trade_access' ? (k.dataset.tpl === 'invite' ? 'You’re in — welcome to WebDesks Trade' : 'Your WebDesks Trade access request') : 'Re: ' + (m.subject || 'your message to WebDesks'), body: TPL[k.dataset.tpl].body(m) + quote });
            }),
            actions: [{ label: 'Cancel' }]
        });
    }
    // The editor. `id` = inbox message, or `user` = account (welcome after the waitlist).
    async function compose(o) {
        const v = await K.modal({
            title: `Email ${o.to}`, wide: true,
            body: `<label class="lbl" for="cm-subj">Subject</label><input class="inp" id="cm-subj" maxlength="180" value="${esc(o.subject || '')}">
                <label class="lbl" for="cm-body" style="margin-top:10px">Message</label><textarea class="inp cm-body" id="cm-body" rows="12" maxlength="8000">${esc(o.body || '')}</textarea>
                <p class="small dim" style="margin:8px 0 0">Sent from ${esc(MAIL.from || 'WebDesks')} · replies come back to ${esc(MAIL.inbox || 'hello@webdesks.app')}.${MAIL.configured === false ? ' <b class="down">Email isn’t set up on the site — use “Open in my email app”.</b>' : ''}</p>`,
            actions: [{ label: 'Cancel' }, { label: 'Open in my email app', value: b => ({ app: true, subject: $('#cm-subj', b).value, body: $('#cm-body', b).value }) },
                { label: 'Send', primary: true, value: async b => {
                    const subject = $('#cm-subj', b).value.trim(), body = $('#cm-body', b).value;
                    if (!subject || body.trim().length < 2) { K.toast('Write a subject and a message'); return false; }
                    const btn = b.closest('.modal-card').querySelector('footer .primary'); btn.disabled = true; btn.textContent = 'Sending…';
                    try { await TR.mail(o.kind, { id: o.id || undefined, user: o.user || undefined, subject, body }); return { sent: true }; }
                    catch (e) { btn.disabled = false; btn.textContent = 'Send'; K.toast(e.message, 5000); return false; }
                } }]
        });
        if (!v) return;
        if (v.app) {
            const a = document.createElement('a');
            a.href = `mailto:${encodeURIComponent(o.to).replace(/%40/g, '@')}?subject=${encodeURIComponent(v.subject)}&body=${encodeURIComponent(v.body)}`;
            a.click();
            return;
        }
        K.toast(`Sent to ${o.to} ✓`);
        inbox(); inboxCount(); mailStatus(); audit();
    }
    // Email health: is sending set up, how it's going, a test button and the log.
    let MAIL = {};
    async function mailStatus() {
        const el = $('#ib-mail');
        try { MAIL = await TR.mail('status'); } catch (e) { el.innerHTML = `<span class="pill bad">Email status unavailable</span>`; return; }
        el.innerHTML = MAIL.configured
            ? `<span class="pill ok">${I('mail', 'sm')} Email on · ${esc(MAIL.via)}</span><span class="small dim">from ${esc(MAIL.from)} · ${MAIL.sent_24h || 0} sent today${MAIL.failed_24h ? ` · <b class="down">${MAIL.failed_24h} failed</b>` : ''}${MAIL.last_ok ? ` · last ${esc(ago(MAIL.last_ok))}` : ''}</span>`
            : `<span class="pill bad">${I('mail', 'sm')} Email off</span><span class="small dim">Add RESEND_API_KEY in Cloudflare → Workers &amp; Pages → your project → Settings → Variables and Secrets, then redeploy.</span>`;
        el.insertAdjacentHTML('beforeend', `<span class="sp"></span><button class="btn sm" id="mail-test">Send test email</button><button class="btn sm" id="mail-log">Delivery log</button>`);
        $('#mail-test').onclick = async e => { e.target.disabled = true; try { const r = await TR.mail('test'); K.toast(`Test sent to ${r.to} — check your inbox ✓`, 5000); } catch (x) { K.toast(x.message, 6000); } e.target.disabled = false; mailStatus(); };
        $('#mail-log').onclick = () => K.modal({
            title: 'Email delivery log', wide: true,
            body: (MAIL.log || []).length ? `<table class="tbl audit"><thead><tr><th>When</th><th>Type</th><th>To</th><th>Result</th></tr></thead><tbody>${MAIL.log.map(l => `<tr><td>${esc(when(l.at))}</td><td>${esc(MAILKIND[l.kind] || l.kind)}</td><td>${esc(l.to_email)}</td><td>${l.ok ? '<span class="ok-t">Sent</span>' : `<span class="down">Failed</span> <span class="small dim">${esc(l.error || '')}</span>`}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Nothing sent yet.</p>',
            actions: [{ label: 'Close' }]
        });
    }
    const MAILKIND = { notify: 'New-message alert', ack: 'Confirmation to sender', reply: 'Reply', welcome: 'Welcome', recap: 'Member recap', test: 'Test' };
    async function inboxCount() { try { const n = await call('site_admin_inbox_count'); $('#ib-n').textContent = n || ''; } catch (e) { } }
    async function inboxAct(row, act) {
        try {
            if (act === 'grant') {
                const r = await call('trade_admin_add', { p_user: row.dataset.acct });
                if (!r.ok) return K.toast(r.error, 4000);
                await call('site_admin_inbox_handle', { p_id: +row.dataset.ib, p_handled: true });
                K.toast('Trade access granted ✓'); members(); users();
                const m = IB.get(row.dataset.ib);
                if (m) compose({ kind: 'welcome', id: m.id, to: m.email, subject: 'You’re in — welcome to WebDesks Trade', body: TPL.invite.body(m) });
            } else {
                const r = await call('site_admin_inbox_handle', { p_id: +row.dataset.ib, p_handled: act === 'done' });
                if (!r.ok) return K.toast(r.error, 4000);
            }
            inbox(); inboxCount(); audit();
        } catch (e) { K.toast(e.message, 4000); }
    }

    function tab(t) {
        document.querySelectorAll('#a-tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
        document.querySelectorAll('[data-tabp]').forEach(p => { p.hidden = p.dataset.tabp !== t; });
        try { sessionStorage.setItem('wdAdminTab', t); } catch (e) { }
    }

    async function boot() {
        await TR.guard({ owner: true });
        TR.autoLock(10);
        $('#boot').hidden = true; $('#app').hidden = false;
        $('#btn-lock').innerHTML = I('lock'); $('#btn-lock').onclick = () => TR.lock('locked');
        $('#to-term').innerHTML = `${I('activity', 'sm')} Terminal`;
        $('#add-h').innerHTML = `${I('user-plus', 'sm')} Give someone access`;
        $('#aud-h').innerHTML = `${I('history', 'sm')} Security log`;
        $('#refresh').innerHTML = `${I('refresh-cw', 'sm')} Refresh`;
        $('#refresh').onclick = () => { members(); audit(); };
        $('#find').onsubmit = e => { e.preventDefault(); const q = $('#q').value.trim(); if (q.length >= 3) find(q); };
        document.addEventListener('click', async e => {
            const b = e.target.closest('[data-act]');
            if (b) return act(b.closest('[data-u]').dataset.u, b.dataset.act);
            const g = e.target.closest('[data-grant]');
            if (g) {
                g.disabled = true;
                try {
                    const r = await call('trade_admin_add', { p_user: g.closest('[data-add]').dataset.add });
                    if (!r.ok) { g.disabled = false; return K.toast(r.error, 4000); }
                    K.toast('Access granted ✓'); $('#found').innerHTML = ''; $('#q').value = ''; members(); audit();
                } catch (x) { g.disabled = false; K.toast(x.message, 4000); }
            }
        });
        $('#u-refresh').innerHTML = `${I('refresh-cw', 'sm')} Refresh`; $('#u-refresh').onclick = () => { users(); stats(); };
        $('#u-find').onsubmit = e => { e.preventDefault(); U.q = $('#u-q').value.trim(); U.filter = $('#u-filter').value; U.off = 0; users(); };
        $('#u-filter').onchange = () => { U.filter = $('#u-filter').value; U.off = 0; users(); };
        $('#a-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) tab(b.dataset.tab); };
        let t0 = 'users'; try { t0 = sessionStorage.getItem('wdAdminTab') || 'users'; } catch (e) { }
        tab(t0);
        document.addEventListener('click', e => {
            const a = e.target.closest('[data-u-act]'); if (a) return userAct(a.closest('[data-uu]').dataset.uu, a.dataset.uAct);
            const w = e.target.closest('[data-wl-act]'); if (w) { w.disabled = true; return decide(w.closest('[data-wl]').dataset.wl, w.dataset.wlAct === '1'); }
            const p = e.target.closest('[data-pg]'); if (p) { U.off = Math.max(0, U.off + (+p.dataset.pg) * U.lim); users(); }
            const sb = e.target.closest('[data-bulk]'); if (sb) return bulk(sb.dataset.bulk);
            const uf = e.target.closest('[data-u-filter]'); if (uf) { U.filter = uf.dataset.uFilter; $('#u-filter').value = U.filter; U.off = 0; return users(); }
            const ib = e.target.closest('[data-ib-act]'); if (ib) { if (ib.dataset.ibAct === 'reply') return replyTo(IB.get(ib.closest('[data-ib]').dataset.ib)); ib.disabled = true; return inboxAct(ib.closest('[data-ib]'), ib.dataset.ibAct); }
        });
        $('#ib-kind').onchange = inbox; $('#ib-open').onchange = inbox;
        stats(); users(); waitlist(); members(); audit(); inbox(); inboxCount(); mailStatus().then(safety);
        $('#u-csv').innerHTML = `${I('download', 'sm')} CSV`; $('#u-csv').onclick = exportCsv;
        $('#u-all').onclick = () => { $$('#users .u-sel').forEach(c => { c.checked = true; SEL.add(c.closest('[data-uu]').dataset.uu); c.closest('.member').classList.add('sel'); }); bulkBar(); };
        setInterval(() => { if (!document.hidden) { members(); stats(); waitlist(); inbox(); inboxCount(); } }, 30000);
    }
    document.addEventListener('change', e => {
        const c = e.target.closest('.u-sel'); if (!c) return;
        const id = c.closest('[data-uu]').dataset.uu;
        if (c.checked) SEL.add(id); else SEL.delete(id);
        c.closest('.member').classList.toggle('sel', c.checked); bulkBar();
    });
    const run = () => boot().catch(e => K.toast(e.message, 6000));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
