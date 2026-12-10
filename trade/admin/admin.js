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
        admin_reset_code: 'Code reset', admin_clear_lock: 'Lockout cleared', admin_sign_out: 'Sessions ended', admin_note: 'Note edited', admin_search: 'Account search', site_access: 'Features changed', site_ban: 'Banned', site_unban: 'Unbanned', waitlist_join: 'Joined waitlist', waitlist_approved: 'Waitlist approved', waitlist_declined: 'Waitlist declined', inbox_handled: 'Inbox message handled'
    };
    const BAD = /failed|lockout|while_locked|ban|declined/;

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

    async function users() {
        const box = $('#users');
        let r;
        try { r = await call('site_admin_users', { p_query: U.q, p_filter: U.filter, p_offset: U.off, p_limit: U.lim }); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
        U.rows = new Map(r.users.map(u => [u.user_id, u]));
        $('#users-h').innerHTML = `${I('users', 'sm')} Accounts · ${r.total}`;
        box.innerHTML = r.users.map(u => {
            const off = u.blocked || [];
            const pills = [
                u.is_me ? '<span class="pill warn">You · owner</span>' : '',
                u.banned ? '<span class="pill bad">Banned</span>' : '',
                u.has_2fa ? `<span class="pill ok">${I('shield-check', 'sm')} 2-step</span>` : '<span class="pill">No 2-step</span>',
                u.trade ? `<span class="pill ${u.trade.status === 'active' ? 'ok' : 'warn'}">Trade ${u.trade.role === 'owner' ? 'owner' : u.trade.status === 'active' ? 'member' : 'paused'}</span>` : '',
                u.waitlist && u.waitlist.status === 'pending' ? '<span class="pill warn">Waitlist</span>' : '',
                ...off.map(f => `<span class="pill bad">${esc(FNAME[f] || f)} off</span>`)
            ].join(' ');
            return `<div class="member" data-uu="${esc(u.user_id)}">
                <div class="avatar">${esc(u.avatar || '👤')}</div>
                <div><b>${esc(nameOf(u))}</b> ${pills}
                    <div class="meta"><span>${esc(u.email || '')}</span>${u.username ? `<span>@${esc(u.username)}</span>` : ''}<span>Joined ${esc(when(u.created_at))}</span><span>Last sign-in ${esc(ago(u.last_sign_in_at))}</span>${u.note ? `<span>“${esc(u.note)}”</span>` : ''}</div></div>
                <div class="acts">${u.is_me ? '' : `<button class="btn sm" data-u-act="access">${I('sliders-horizontal', 'sm')} Access</button>
                    ${!u.trade && !off.includes('trade') && !u.banned ? `<button class="btn sm" data-u-act="trade">${I('user-plus', 'sm')} Give Trade</button>` : ''}
                    ${u.banned ? '<button class="btn sm" data-u-act="unban">Unban</button>' : '<button class="btn sm danger" data-u-act="ban">Ban</button>'}`}</div></div>`;
        }).join('') || '<p class="empty">No accounts match.</p>';
        const pages = Math.ceil(r.total / U.lim), pg = Math.floor(U.off / U.lim);
        $('#u-pager').innerHTML = pages > 1 ? `<button class="btn sm" data-pg="-1" ${pg === 0 ? 'disabled' : ''}>${I('chevron-left', 'sm')}</button><span class="small dim num">Page ${pg + 1} of ${pages}</span><button class="btn sm" data-pg="1" ${pg >= pages - 1 ? 'disabled' : ''}>${I('chevron-right', 'sm')}</button>` : '';
    }

    async function editAccess(u) {
        const off = new Set(u.blocked || []);
        const v = await K.modal({
            title: `Access for ${nameOf(u)}`,
            body: `<p class="small dim" style="margin-top:0">Switch off anything this account shouldn’t see. It takes effect at once: open Trade sessions end, and the database refuses that feature’s data.</p>
                <div class="acc-grid">${FEATURES.map(([k, label, ic]) => `<label class="acc"><span>${I(ic, 'sm')} ${label}</span><input type="checkbox" class="switch" data-f="${k}" ${off.has(k) ? '' : 'checked'}></label>`).join('')}</div>
                <label class="lbl" for="acc-note">Private note (optional)</label><input class="inp" id="acc-note" maxlength="200" value="${esc(u.note || '')}">`,
            actions: [{ label: 'Cancel' }, { label: 'Save', primary: true, value: b => ({ blocked: [...b.querySelectorAll('[data-f]')].filter(i => !i.checked).map(i => i.dataset.f), note: $('#acc-note', b).value }) }]
        });
        if (!v) return;
        try {
            const r = await call('site_admin_set_access', { p_user: u.user_id, p_blocked: v.blocked, p_note: v.note });
            if (!r.ok) return K.toast(r.error, 4000);
            K.toast(v.blocked.length ? `Turned off: ${v.blocked.map(f => FNAME[f]).join(', ')}` : 'Everything on'); users(); stats(); audit();
        } catch (e) { K.toast(e.message, 4000); }
    }

    async function userAct(id, act) {
        const u = U.rows.get(id); if (!u) return;
        try {
            if (act === 'access') return editAccess(u);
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
        invite: { t: 'You’re in — how to open Trade', when: m => m.kind === 'trade_access', body: () => `Hi,\n\nThanks for your interest in WebDesks Trade — you now have access.\n\nTo open it:\n1. Sign in to WebDesks at https://webdesks.app/login (create a free account with this email if you haven’t).\n2. Turn on two-step verification in your account’s Security center (required for Trade).\n3. Go to https://webdesks.app/trade and create your own access code.\n\nTrade is an information tool — please read the risk disclaimer: https://webdesks.app/disclaimer\n\nEnjoy,\nWebDesks` },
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
            const ib = e.target.closest('[data-ib-act]'); if (ib) { if (ib.dataset.ibAct === 'reply') return replyTo(IB.get(ib.closest('[data-ib]').dataset.ib)); ib.disabled = true; return inboxAct(ib.closest('[data-ib]'), ib.dataset.ibAct); }
        });
        $('#ib-kind').onchange = inbox; $('#ib-open').onchange = inbox;
        stats(); users(); waitlist(); members(); audit(); inbox(); inboxCount(); mailStatus();
        setInterval(() => { if (!document.hidden) { members(); stats(); waitlist(); inbox(); inboxCount(); } }, 30000);
    }
    const run = () => boot().catch(e => K.toast(e.message, 6000));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
