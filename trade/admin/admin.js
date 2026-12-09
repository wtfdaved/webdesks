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
        admin_reset_code: 'Code reset', admin_clear_lock: 'Lockout cleared', admin_sign_out: 'Sessions ended', admin_note: 'Note edited', admin_search: 'Account search'
    };
    const BAD = /failed|lockout|while_locked/;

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
        members(); audit();
        setInterval(() => { if (!document.hidden) members(); }, 30000);
    }
    const run = () => boot().catch(e => K.toast(e.message, 6000));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
