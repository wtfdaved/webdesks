-- ═══════════════════════════════════════════════════════════════
-- Site inbox: contact-form messages and Trade access requests from
-- people who are not signed in. Written only through site_inbox_submit
-- (called by /api/inbox), read only by the Trade owner from the admin
-- area. No direct table access for anyone.
-- ═══════════════════════════════════════════════════════════════

create table if not exists public.site_inbox (
    id          bigint generated always as identity primary key,
    kind        text not null check (kind in ('contact', 'trade_access')),
    email       text not null check (char_length(email) between 5 and 254),
    name        text check (char_length(name) <= 100),
    subject     text check (char_length(subject) <= 140),
    message     text check (char_length(message) <= 4000),
    user_id     uuid references auth.users (id) on delete set null,
    ip_hash     text check (char_length(ip_hash) <= 64),
    emailed     boolean not null default false,
    handled     boolean not null default false,
    created_at  timestamptz not null default now(),
    handled_at  timestamptz
);
create index if not exists site_inbox_created on public.site_inbox (created_at desc);
create index if not exists site_inbox_email on public.site_inbox (lower(email), kind, created_at desc);
alter table public.site_inbox enable row level security;
revoke all on public.site_inbox from public, anon, authenticated;

-- Submit a message. Callable by anyone (the site's edge function calls it),
-- so it validates everything and rate-limits: per sender IP hash, per email,
-- and a global daily ceiling that caps abuse even if the function is bypassed.
create or replace function public.site_inbox_submit(p_kind text, p_email text, p_name text default null, p_subject text default null, p_message text default null, p_ip_hash text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    e text := lower(btrim(coalesce(p_email, '')));
    k text := coalesce(p_kind, '');
    n text := nullif(left(btrim(regexp_replace(coalesce(p_name, ''), '[\r\n\t]+', ' ', 'g')), 100), '');
    s text := nullif(left(btrim(regexp_replace(coalesce(p_subject, ''), '[\r\n\t]+', ' ', 'g')), 140), '');
    msg text := nullif(left(btrim(coalesce(p_message, '')), 4000), '');
    ip text := nullif(left(coalesce(p_ip_hash, ''), 64), '');
    new_id bigint;
begin
    if k not in ('contact', 'trade_access') then return jsonb_build_object('ok', false, 'error', 'bad request'); end if;
    if char_length(e) > 254 or e !~ '^[a-z0-9._%+''-]+@[a-z0-9.-]+\.[a-z]{2,24}$' then return jsonb_build_object('ok', false, 'error', 'Please enter a valid email address.'); end if;
    if k = 'contact' and (msg is null or char_length(msg) < 5) then return jsonb_build_object('ok', false, 'error', 'Please write a message.'); end if;
    if (select count(*) from public.site_inbox where created_at > now() - interval '1 day') >= 500 then
        return jsonb_build_object('ok', false, 'error', 'We’re receiving a lot of messages right now — please email hello@webdesks.app.');
    end if;
    if ip is not null and (select count(*) from public.site_inbox where ip_hash = ip and created_at > now() - interval '1 hour') >= 5 then
        return jsonb_build_object('ok', false, 'error', 'Too many messages from this connection — please try again later.');
    end if;
    if k = 'trade_access' and exists (select 1 from public.site_inbox where lower(email) = e and kind = 'trade_access' and created_at > now() - interval '7 days') then
        return jsonb_build_object('ok', true, 'duplicate', true);   -- already asked recently: say thanks, store nothing
    end if;
    if (select count(*) from public.site_inbox where lower(email) = e and created_at > now() - interval '1 day') >= 5 then
        return jsonb_build_object('ok', false, 'error', 'Too many messages from this address today.');
    end if;
    insert into public.site_inbox (kind, email, name, subject, message, user_id, ip_hash)
    values (k, e, n, s, msg, auth.uid(), ip) returning id into new_id;
    return jsonb_build_object('ok', true, 'id', new_id);
end;
$$;

-- The edge function records whether the notification email went out.
-- Only flips false → true, only within 10 minutes of submission.
create or replace function public.site_inbox_mark_emailed(p_id bigint)
returns void language sql security definer set search_path = '' as $$
    update public.site_inbox set emailed = true where id = p_id and not emailed and created_at > now() - interval '10 minutes';
$$;

-- Owner: list messages (newest first). Shows whether the email belongs to a
-- WebDesks account and that account's Trade status, so access can be granted.
create or replace function public.site_admin_inbox(p_token text, p_kind text default 'all', p_open_only boolean default false, p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return coalesce((select jsonb_agg(row_to_json(x) order by x.created_at desc) from (
        select i.id, i.kind, i.email, i.name, i.subject, i.message, i.emailed, i.handled, i.created_at,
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

create or replace function public.site_admin_inbox_handle(p_token text, p_id bigint, p_handled boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    update public.site_inbox set handled = p_handled, handled_at = case when p_handled then now() end where id = p_id;
    if not found then return jsonb_build_object('ok', false, 'error', 'Not found.'); end if;
    perform public.trade__log(m.user_id, 'inbox_handled', jsonb_build_object('id', p_id, 'handled', p_handled));
    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.site_admin_inbox_count(p_token text)
returns integer language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return (select count(*) from public.site_inbox where not handled);
end;
$$;

revoke all on function public.site_inbox_submit(text, text, text, text, text, text) from public;
revoke all on function public.site_inbox_mark_emailed(bigint) from public;
revoke all on function public.site_admin_inbox(text, text, boolean, integer) from public, anon;
revoke all on function public.site_admin_inbox_handle(text, bigint, boolean) from public, anon;
revoke all on function public.site_admin_inbox_count(text) from public, anon;
grant execute on function public.site_inbox_submit(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.site_inbox_mark_emailed(bigint) to anon, authenticated;
grant execute on function public.site_admin_inbox(text, text, boolean, integer) to authenticated;
grant execute on function public.site_admin_inbox_handle(text, bigint, boolean) to authenticated;
grant execute on function public.site_admin_inbox_count(text) to authenticated;
