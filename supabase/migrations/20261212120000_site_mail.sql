-- ═══════════════════════════════════════════════════════════════
-- Email from the site: delivery results, confirmations to senders,
-- replies / welcome emails from the admin Inbox, and members emailing
-- themselves their daily recap. Every send is logged (owner-only).
-- ═══════════════════════════════════════════════════════════════

alter table public.site_inbox
    add column if not exists acked boolean not null default false,
    add column if not exists mail_error text check (char_length(mail_error) <= 300),
    add column if not exists replied_at timestamptz,
    add column if not exists reply_count integer not null default 0;

create table if not exists public.site_mail_log (
    id        bigint generated always as identity primary key,
    at        timestamptz not null default now(),
    kind      text not null check (kind in ('notify', 'ack', 'reply', 'welcome', 'recap', 'test')),
    to_email  text not null check (char_length(to_email) <= 254),
    subject   text check (char_length(subject) <= 200),
    ok        boolean not null,
    error     text check (char_length(error) <= 300),
    inbox_id  bigint references public.site_inbox (id) on delete set null,
    actor     uuid references auth.users (id) on delete set null
);
create index if not exists site_mail_log_at on public.site_mail_log (at desc);
create index if not exists site_mail_log_actor on public.site_mail_log (actor, kind, at desc);
alter table public.site_mail_log enable row level security;
revoke all on public.site_mail_log from public, anon, authenticated;

-- ── Edge function (anon key) ─────────────────────────────────
-- Result of the "new message" email to hello@. Only for messages created in
-- the last 10 minutes, so it can't be used to rewrite history.
create or replace function public.site_inbox_notify_result(p_id bigint, p_ok boolean, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
    update public.site_inbox set emailed = coalesce(p_ok, false), mail_error = case when p_ok then null else left(coalesce(p_error, 'failed'), 300) end
    where id = p_id and created_at > now() - interval '10 minutes';
    if found then
        insert into public.site_mail_log (kind, to_email, subject, ok, error, inbox_id)
        values ('notify', 'hello@webdesks.app', 'New inbox message', coalesce(p_ok, false), case when p_ok then null else left(coalesce(p_error, 'failed'), 300) end, p_id);
    end if;
end;
$$;

-- May we send the sender a confirmation? Once per address per 24 hours, at most
-- 200 a day in total, only for a fresh message. Claims it (acked = true).
create or replace function public.site_inbox_ack_claim(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.site_inbox;
begin
    select * into r from public.site_inbox where id = p_id and created_at > now() - interval '10 minutes' and not acked for update;
    if r.id is null then return jsonb_build_object('ok', false); end if;
    if exists (select 1 from public.site_inbox where lower(email) = lower(r.email) and acked and created_at > now() - interval '24 hours') then return jsonb_build_object('ok', false, 'reason', 'recent'); end if;
    if (select count(*) from public.site_mail_log where kind = 'ack' and at > now() - interval '1 day') >= 200 then return jsonb_build_object('ok', false, 'reason', 'cap'); end if;
    update public.site_inbox set acked = true where id = r.id;
    return jsonb_build_object('ok', true, 'email', r.email, 'kind', r.kind, 'name', r.name);
end;
$$;

create or replace function public.site_inbox_ack_result(p_id bigint, p_ok boolean, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare e text;
begin
    select email into e from public.site_inbox where id = p_id and acked and created_at > now() - interval '10 minutes';
    if e is null then return; end if;
    if exists (select 1 from public.site_mail_log where kind = 'ack' and inbox_id = p_id) then return; end if;
    insert into public.site_mail_log (kind, to_email, subject, ok, error, inbox_id)
    values ('ack', e, 'Confirmation', coalesce(p_ok, false), case when p_ok then null else left(coalesce(p_error, 'failed'), 300) end, p_id);
end;
$$;

-- ── Owner (admin Inbox) ──────────────────────────────────────
-- Who an email goes to: the hello@ inbox (test), an inbox message's sender, or an
-- account (welcome after approving the waitlist). At most 60 sends an hour.
create or replace function public.site_admin_mail_prepare(p_token text, p_kind text, p_inbox bigint default null, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    t text; nm text;
begin
    if p_kind not in ('test', 'reply', 'welcome') then return jsonb_build_object('ok', false, 'error', 'bad request'); end if;
    if (select count(*) from public.site_mail_log where actor = m.user_id and at > now() - interval '1 hour') >= 60 then
        return jsonb_build_object('ok', false, 'error', 'That’s a lot of email in an hour — try again a bit later.');
    end if;
    if p_kind = 'test' then t := 'hello@webdesks.app';
    elsif p_inbox is not null then select email, name into t, nm from public.site_inbox where id = p_inbox;
    elsif p_user is not null then
        select u.email, coalesce(p.display_name, u.email) into t, nm from auth.users u left join public.profiles p on p.id = u.id where u.id = p_user and u.deleted_at is null;
    end if;
    if t is null then return jsonb_build_object('ok', false, 'error', 'No email address for that.'); end if;
    return jsonb_build_object('ok', true, 'to', t, 'name', nm);
end;
$$;

create or replace function public.site_admin_mail_done(p_token text, p_kind text, p_to text, p_subject text, p_ok boolean, p_error text default null, p_inbox bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    if p_kind not in ('test', 'reply', 'welcome') then return jsonb_build_object('ok', false); end if;
    insert into public.site_mail_log (kind, to_email, subject, ok, error, inbox_id, actor)
    values (p_kind, left(p_to, 254), left(p_subject, 200), coalesce(p_ok, false), case when p_ok then null else left(coalesce(p_error, 'failed'), 300) end, p_inbox, m.user_id);
    if p_ok and p_inbox is not null then
        update public.site_inbox set replied_at = now(), reply_count = reply_count + 1, handled = true, handled_at = coalesce(handled_at, now()) where id = p_inbox;
    end if;
    perform public.trade__log(m.user_id, 'mail_' || p_kind, jsonb_build_object('to', left(p_to, 254), 'ok', p_ok));
    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.site_admin_mail_log(p_token text, p_limit integer default 30)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return jsonb_build_object(
        'log', coalesce((select jsonb_agg(row_to_json(x) order by x.at desc) from (
            select id, at, kind, to_email, subject, ok, error from public.site_mail_log order by at desc limit greatest(1, least(coalesce(p_limit, 30), 100))) x), '[]'::jsonb),
        'sent_24h', (select count(*) from public.site_mail_log where ok and at > now() - interval '1 day'),
        'failed_24h', (select count(*) from public.site_mail_log where not ok and at > now() - interval '1 day'),
        'last_ok', (select max(at) from public.site_mail_log where ok));
end;
$$;

-- Inbox list now also shows confirmation / reply / delivery status.
create or replace function public.site_admin_inbox(p_token text, p_kind text default 'all', p_open_only boolean default false, p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return coalesce((select jsonb_agg(row_to_json(x) order by x.created_at desc) from (
        select i.id, i.kind, i.email, i.name, i.subject, i.message, i.emailed, i.handled, i.created_at,
               i.acked, i.mail_error, i.replied_at, i.reply_count,
               u.id as account_id,
               (select tm.status from public.trade_members tm where tm.user_id = u.id) as trade_status,
               (select w.status from public.trade_waitlist w where w.user_id = u.id) as waitlist_status
        from public.site_inbox i
        left join auth.users u on lower(u.email) = lower(i.email) and u.deleted_at is null
        where (p_kind = 'all' or i.kind = p_kind) and (not p_open_only or not i.handled)
        order by i.created_at desc
        limit greatest(1, least(coalesce(p_limit, 100), 300))
    ) x), '[]'::jsonb);
end;
$$;

-- ── Members: email yourself the day's recap (5 a day) ─────────
create or replace function public.trade_mail_self_prepare(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token); t text;
begin
    if (select count(*) from public.site_mail_log where actor = m.user_id and kind = 'recap' and at > now() - interval '1 day') >= 5 then
        return jsonb_build_object('ok', false, 'error', 'You’ve emailed yourself 5 recaps today — that’s the daily limit.');
    end if;
    select email into t from auth.users where id = m.user_id;
    if t is null then return jsonb_build_object('ok', false, 'error', 'Your account has no email address.'); end if;
    return jsonb_build_object('ok', true, 'to', t);
end;
$$;

create or replace function public.trade_mail_self_done(p_token text, p_subject text, p_ok boolean, p_error text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token); t text;
begin
    select email into t from auth.users where id = m.user_id;
    insert into public.site_mail_log (kind, to_email, subject, ok, error, actor)
    values ('recap', coalesce(t, '?'), left(p_subject, 200), coalesce(p_ok, false), case when p_ok then null else left(coalesce(p_error, 'failed'), 300) end, m.user_id);
    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.site_inbox_notify_result(bigint, boolean, text) from public;
revoke all on function public.site_inbox_ack_claim(bigint) from public;
revoke all on function public.site_inbox_ack_result(bigint, boolean, text) from public;
revoke all on function public.site_admin_mail_prepare(text, text, bigint, uuid) from public, anon;
revoke all on function public.site_admin_mail_done(text, text, text, text, boolean, text, bigint) from public, anon;
revoke all on function public.site_admin_mail_log(text, integer) from public, anon;
revoke all on function public.trade_mail_self_prepare(text) from public, anon;
revoke all on function public.trade_mail_self_done(text, text, boolean, text) from public, anon;
grant execute on function public.site_inbox_notify_result(bigint, boolean, text) to anon, authenticated;
grant execute on function public.site_inbox_ack_claim(bigint) to anon, authenticated;
grant execute on function public.site_inbox_ack_result(bigint, boolean, text) to anon, authenticated;
grant execute on function public.site_admin_mail_prepare(text, text, bigint, uuid) to authenticated;
grant execute on function public.site_admin_mail_done(text, text, text, text, boolean, text, bigint) to authenticated;
grant execute on function public.site_admin_mail_log(text, integer) to authenticated;
grant execute on function public.trade_mail_self_prepare(text) to authenticated;
grant execute on function public.trade_mail_self_done(text, text, boolean, text) to authenticated;
