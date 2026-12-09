-- WebDesks Trade (/trade/) — a private BTC 15-minute trading terminal.
--
-- Access needs FOUR things, all checked here in the database:
--   1. a WebDesks account (Supabase Auth session),
--   2. two-step verification passed in this session (JWT aal = aal2),
--   3. a row in trade_members (added by the owner from /trade/admin/),
--   4. the member's own access code, set the first time they enter.
--
-- The tables have row-level security switched on and NO policies, and the
-- browser roles have no table privileges: nothing can be read or written
-- directly. Every action goes through the SECURITY DEFINER functions below,
-- which check the caller each time.
--
--   trade_members   who may enter, their role, a bcrypt hash of their code,
--                   failed attempts and lockout.
--   trade_sessions  unlocked sessions. Only a SHA-256 of each 256-bit token
--                   is stored; tokens expire after 8 hours and after 30
--                   minutes without activity.
--   trade_audit     every unlock, failure, lockout and admin change.
--   trade_data      each member's journal, alerts and settings — readable
--                   only with an unlocked session token.
--
-- Owner bootstrap: the first time, only the OLDEST WebDesks account (the
-- site owner's) can claim the terminal, and only after two-step
-- verification. If that isn't you, run in the SQL editor:
--   select public.trade_make_owner('<your account email>');
-- Forgotten owner code (SQL editor):
--   update public.trade_members set code_hash = null, failed_count = 0, locked_until = null where role = 'owner';
--
-- Safe to run twice.

create extension if not exists pgcrypto with schema extensions;

-- ── Tables ────────────────────────────────────────────────────
create table if not exists public.trade_members (
    user_id         uuid primary key references auth.users (id) on delete cascade,
    role            text not null default 'member' check (role in ('owner', 'member')),
    status          text not null default 'active' check (status in ('active', 'suspended')),
    code_hash       text,
    code_set_at     timestamptz,
    failed_count    integer not null default 0,
    lockouts        integer not null default 0,
    locked_until    timestamptz,
    last_unlock_at  timestamptz,
    note            text check (char_length(note) <= 200),
    added_by        uuid references auth.users (id) on delete set null,
    added_at        timestamptz not null default now()
);
-- Exactly one owner.
create unique index if not exists trade_members_one_owner on public.trade_members (role) where role = 'owner';

create table if not exists public.trade_sessions (
    token_hash    bytea primary key,
    user_id       uuid not null references public.trade_members (user_id) on delete cascade,
    created_at    timestamptz not null default now(),
    last_seen_at  timestamptz not null default now(),
    expires_at    timestamptz not null,
    agent         text check (char_length(agent) <= 160)
);
create index if not exists trade_sessions_user_idx on public.trade_sessions (user_id);

create table if not exists public.trade_audit (
    id        bigserial primary key,
    at        timestamptz not null default now(),
    user_id   uuid references auth.users (id) on delete set null,
    actor_id  uuid references auth.users (id) on delete set null,
    event     text not null,
    detail    jsonb not null default '{}'::jsonb
);
create index if not exists trade_audit_at_idx on public.trade_audit (at desc);

create table if not exists public.trade_data (
    user_id     uuid primary key references public.trade_members (user_id) on delete cascade,
    data        jsonb not null default '{}'::jsonb,
    updated_at  timestamptz not null default now(),
    constraint trade_data_object check (jsonb_typeof(data) = 'object'),
    constraint trade_data_size check (pg_column_size(data) <= 1048576)
);

alter table public.trade_members  enable row level security;
alter table public.trade_sessions enable row level security;
alter table public.trade_audit    enable row level security;
alter table public.trade_data     enable row level security;
-- No policies on purpose, and no grants: only the functions below get in.
revoke all on public.trade_members, public.trade_sessions, public.trade_audit, public.trade_data from public, anon, authenticated;
revoke all on sequence public.trade_audit_id_seq from public, anon, authenticated;

-- ── Internal helpers (not callable from the browser) ─────────
create or replace function public.trade__aal_ok()
returns boolean language sql stable set search_path = '' as $$
    select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

create or replace function public.trade__log(p_user uuid, p_event text, p_detail jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
    insert into public.trade_audit (user_id, actor_id, event, detail) values (p_user, auth.uid(), p_event, coalesce(p_detail, '{}'::jsonb));
    -- Keep the log bounded.
    delete from public.trade_audit where at < now() - interval '180 days';
$$;

create or replace function public.trade__hash(p_token text)
returns bytea language sql immutable set search_path = '' as $$
    select extensions.digest(convert_to(coalesce(p_token, ''), 'UTF8'), 'sha256');
$$;

-- The member behind a live session token, refreshing its idle timer.
-- p_uid null = don't bind to the caller (used by the server-side cookie check).
create or replace function public.trade__session(p_token text, p_uid uuid)
returns public.trade_members language plpgsql security definer set search_path = '' as $$
declare
    s public.trade_sessions;
    m public.trade_members;
begin
    if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
    select * into s from public.trade_sessions where token_hash = public.trade__hash(p_token);
    if not found then return null; end if;
    if s.expires_at < now() or s.last_seen_at < now() - interval '30 minutes' or (p_uid is not null and s.user_id <> p_uid) then
        if s.expires_at < now() or s.last_seen_at < now() - interval '30 minutes' then
            delete from public.trade_sessions where token_hash = s.token_hash;
        end if;
        return null;
    end if;
    select * into m from public.trade_members where user_id = s.user_id;
    if not found or m.status <> 'active' or m.code_hash is null then return null; end if;
    if s.last_seen_at < now() - interval '30 seconds' then
        update public.trade_sessions set last_seen_at = now() where token_hash = s.token_hash;
    end if;
    return m;
end;
$$;

-- Caller must be signed in, past two-step, and hold a live session token.
create or replace function public.trade__require(p_token text, p_owner boolean default false)
returns public.trade_members language plpgsql security definer set search_path = '' as $$
declare m public.trade_members;
begin
    if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
    if not public.trade__aal_ok() then raise exception 'two-step verification required' using errcode = '28000'; end if;
    m := public.trade__session(p_token, auth.uid());
    if m.user_id is null then raise exception 'locked' using errcode = '28000'; end if;
    if p_owner and m.role <> 'owner' then raise exception 'owner only' using errcode = '42501'; end if;
    return m;
end;
$$;

create or replace function public.trade__new_session(p_uid uuid, p_agent text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    tok text := encode(extensions.gen_random_bytes(32), 'hex');
    exp timestamptz := now() + interval '8 hours';
begin
    delete from public.trade_sessions where expires_at < now() or last_seen_at < now() - interval '30 minutes';
    -- At most 5 unlocked sessions per member: drop the oldest.
    delete from public.trade_sessions where token_hash in (
        select token_hash from public.trade_sessions where user_id = p_uid order by created_at desc offset 4);
    insert into public.trade_sessions (token_hash, user_id, expires_at, agent)
        values (public.trade__hash(tok), p_uid, exp, left(coalesce(p_agent, ''), 160));
    update public.trade_members set last_unlock_at = now(), failed_count = 0, locked_until = null where user_id = p_uid;
    return jsonb_build_object('ok', true, 'token', tok, 'expires_at', exp);
end;
$$;

-- Access-code rules: 8–128 characters, not one repeated character, not a
-- simple run like 12345678 / abcdefgh, not a well-known weak code.
create or replace function public.trade__code_problem(p_code text)
returns text language plpgsql immutable set search_path = '' as $$
declare
    c text := coalesce(p_code, '');
    lc text := lower(c);
begin
    if char_length(c) < 8 then return 'Use at least 8 characters.'; end if;
    if char_length(c) > 128 then return 'Use 128 characters or fewer.'; end if;
    if c ~ '^(.)\1*$' then return 'Don’t repeat one character.'; end if;
    if position(lc in '01234567890123456789') > 0 or position(lc in '98765432109876543210') > 0
       or position(lc in 'abcdefghijklmnopqrstuvwxyz') > 0 or position(lc in 'qwertyuiopasdfghjklzxcvbnm') > 0 then
        return 'That’s a simple sequence — pick something harder to guess.';
    end if;
    if lc in ('password', 'password1', 'passw0rd', 'iloveyou', 'bitcoin1', 'bitcoin123', 'webdesks', 'trading1', 'letmein1', '11223344', '12341234', '00000001')
       then return 'That code is too common.'; end if;
    return null;
end;
$$;

-- ── Status for the lock screen ───────────────────────────────
-- Tells the caller only about themself.
create or replace function public.trade_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    m public.trade_members;
    has_owner boolean;
    oldest uuid;
begin
    if uid is null then return jsonb_build_object('signed_in', false); end if;
    select * into m from public.trade_members where user_id = uid;
    select exists (select 1 from public.trade_members where role = 'owner') into has_owner;
    if not has_owner then
        select id into oldest from auth.users where deleted_at is null order by created_at asc, id asc limit 1;
    end if;
    return jsonb_build_object(
        'signed_in', true,
        'aal_ok', public.trade__aal_ok(),
        'member', m.user_id is not null,
        'role', m.role,
        'status', m.status,
        'code_set', m.code_hash is not null,
        'locked_until', case when m.locked_until > now() then m.locked_until end,
        'can_claim', (not has_owner and oldest = uid)
    );
end;
$$;

-- ── Owner bootstrap ──────────────────────────────────────────
create or replace function public.trade_claim_owner()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    oldest uuid;
begin
    if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
    if not public.trade__aal_ok() then raise exception 'two-step verification required' using errcode = '28000'; end if;
    -- Serialise concurrent claims.
    perform pg_advisory_xact_lock(hashtext('webdesks.trade.owner'));
    if exists (select 1 from public.trade_members where role = 'owner') then
        raise exception 'the terminal already has an owner' using errcode = '42501';
    end if;
    select id into oldest from auth.users where deleted_at is null order by created_at asc, id asc limit 1;
    if oldest is distinct from uid then raise exception 'only the site owner can claim the terminal' using errcode = '42501'; end if;
    insert into public.trade_members (user_id, role, added_by) values (uid, 'owner', uid)
        on conflict (user_id) do update set role = 'owner', status = 'active';
    perform public.trade__log(uid, 'owner_claimed');
    return jsonb_build_object('ok', true);
end;
$$;

-- SQL-editor only (no grant to browser roles): make an account the owner.
create or replace function public.trade_make_owner(p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
    select id into uid from auth.users where lower(email) = lower(trim(p_email)) and deleted_at is null;
    if uid is null then raise exception 'no account with that email'; end if;
    update public.trade_members set role = 'member' where role = 'owner' and user_id <> uid;
    insert into public.trade_members (user_id, role, added_by) values (uid, 'owner', uid)
        on conflict (user_id) do update set role = 'owner', status = 'active';
    perform public.trade__log(uid, 'owner_set_by_sql');
    return 'ok';
end;
$$;

-- ── Access code: set (first time), unlock, change ────────────
create or replace function public.trade_set_code(p_code text, p_agent text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    m public.trade_members;
    problem text;
begin
    if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
    if not public.trade__aal_ok() then raise exception 'two-step verification required' using errcode = '28000'; end if;
    select * into m from public.trade_members where user_id = uid for update;
    if not found or m.status <> 'active' then raise exception 'no access' using errcode = '42501'; end if;
    if m.code_hash is not null then raise exception 'an access code is already set' using errcode = '42501'; end if;
    problem := public.trade__code_problem(p_code);
    if problem is not null then return jsonb_build_object('ok', false, 'error', problem); end if;
    update public.trade_members
       set code_hash = extensions.crypt(p_code, extensions.gen_salt('bf', 12)), code_set_at = now(), failed_count = 0, locked_until = null, lockouts = 0
     where user_id = uid;
    perform public.trade__log(uid, 'code_set');
    return public.trade__new_session(uid, p_agent);
end;
$$;

create or replace function public.trade_unlock(p_code text, p_agent text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    m public.trade_members;
    wait interval;
begin
    if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
    if not public.trade__aal_ok() then raise exception 'two-step verification required' using errcode = '28000'; end if;
    select * into m from public.trade_members where user_id = uid for update;
    if not found or m.status <> 'active' then raise exception 'no access' using errcode = '42501'; end if;
    if m.code_hash is null then return jsonb_build_object('ok', false, 'error', 'Set your access code first.', 'needs_code', true); end if;
    if m.locked_until > now() then
        perform public.trade__log(uid, 'unlock_while_locked');
        return jsonb_build_object('ok', false, 'error', 'Too many wrong codes. Try again later.', 'locked_until', m.locked_until);
    end if;
    if p_code is not null and char_length(p_code) <= 128 and extensions.crypt(p_code, m.code_hash) = m.code_hash then
        perform public.trade__log(uid, 'unlock', jsonb_build_object('agent', left(coalesce(p_agent, ''), 160)));
        return public.trade__new_session(uid, p_agent);
    end if;
    -- Wrong code: 5 tries, then a lockout of 15 min that doubles each time (max 24 h).
    m.failed_count := m.failed_count + 1;
    if m.failed_count >= 5 then
        wait := least(interval '15 minutes' * power(2, m.lockouts), interval '24 hours');
        update public.trade_members set failed_count = 0, lockouts = lockouts + 1, locked_until = now() + wait where user_id = uid;
        delete from public.trade_sessions where user_id = uid;
        perform public.trade__log(uid, 'lockout', jsonb_build_object('minutes', extract(epoch from wait) / 60));
        return jsonb_build_object('ok', false, 'error', 'Too many wrong codes. Locked for ' || (extract(epoch from wait) / 60)::int || ' minutes.', 'locked_until', now() + wait);
    end if;
    update public.trade_members set failed_count = m.failed_count where user_id = uid;
    perform public.trade__log(uid, 'unlock_failed', jsonb_build_object('attempt', m.failed_count));
    return jsonb_build_object('ok', false, 'error', 'Wrong access code.', 'tries_left', 5 - m.failed_count);
end;
$$;

create or replace function public.trade_change_code(p_token text, p_current text, p_new text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token);
    problem text;
begin
    if p_current is null or char_length(p_current) > 128 or extensions.crypt(p_current, m.code_hash) <> m.code_hash then
        perform public.trade__log(m.user_id, 'change_code_failed');
        return jsonb_build_object('ok', false, 'error', 'Your current code is wrong.');
    end if;
    problem := public.trade__code_problem(p_new);
    if problem is not null then return jsonb_build_object('ok', false, 'error', problem); end if;
    update public.trade_members set code_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 12)), code_set_at = now() where user_id = m.user_id;
    -- Sign out every other unlocked session.
    delete from public.trade_sessions where user_id = m.user_id and token_hash <> public.trade__hash(p_token);
    perform public.trade__log(m.user_id, 'code_changed');
    return jsonb_build_object('ok', true);
end;
$$;

-- ── Session checks ───────────────────────────────────────────
create or replace function public.trade_check(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members;
begin
    if auth.uid() is null or not public.trade__aal_ok() then return jsonb_build_object('ok', false); end if;
    m := public.trade__session(p_token, auth.uid());
    if m.user_id is null then return jsonb_build_object('ok', false); end if;
    return jsonb_build_object('ok', true, 'role', m.role,
        'expires_at', (select expires_at from public.trade_sessions where token_hash = public.trade__hash(p_token)));
end;
$$;

-- Used by the Cloudflare function that guards /trade/app/ and /trade/admin/.
-- Takes only the 256-bit token (from an HttpOnly cookie), so it is callable
-- without a user session; it reveals nothing but ok + role.
create or replace function public.trade_cookie_check(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members;
begin
    m := public.trade__session(p_token, null);
    if m.user_id is null then return jsonb_build_object('ok', false); end if;
    return jsonb_build_object('ok', true, 'role', m.role);
end;
$$;

create or replace function public.trade_lock(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
    if p_token is null then return; end if;
    delete from public.trade_sessions where token_hash = public.trade__hash(p_token);
end;
$$;

-- ── Member data (journal, alerts, settings) ──────────────────
create or replace function public.trade_get_data(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token);
begin
    return coalesce((select data from public.trade_data where user_id = m.user_id), '{}'::jsonb);
end;
$$;

create or replace function public.trade_put_data(p_token text, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token);
begin
    if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'bad data' using errcode = '22023'; end if;
    insert into public.trade_data (user_id, data, updated_at) values (m.user_id, p_data, now())
        on conflict (user_id) do update set data = excluded.data, updated_at = now();
end;
$$;

-- ── Admin (owner only, with an unlocked session) ─────────────
create or replace function public.trade_admin_members(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'user_id', t.user_id, 'role', t.role, 'status', t.status,
            'email', u.email, 'username', p.username, 'display_name', p.display_name, 'avatar', p.avatar_emoji,
            'has_2fa', exists (select 1 from auth.mfa_factors f where f.user_id = t.user_id and f.status = 'verified'),
            'code_set', t.code_hash is not null, 'code_set_at', t.code_set_at,
            'failed_count', t.failed_count, 'locked_until', case when t.locked_until > now() then t.locked_until end,
            'last_unlock_at', t.last_unlock_at, 'added_at', t.added_at, 'note', t.note,
            'sessions', (select count(*) from public.trade_sessions s where s.user_id = t.user_id and s.expires_at > now() and s.last_seen_at > now() - interval '30 minutes'),
            'last_sign_in_at', u.last_sign_in_at
        ) order by (t.role = 'owner') desc, t.added_at)
        from public.trade_members t
        join auth.users u on u.id = t.user_id
        left join public.profiles p on p.id = t.user_id
    ), '[]'::jsonb);
end;
$$;

-- Find a WebDesks account by its exact username or exact email (no partial
-- matching, so the member list can't be scraped).
create or replace function public.trade_admin_find(p_token text, p_query text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    q text := lower(trim(coalesce(p_query, '')));
begin
    q := regexp_replace(q, '^@', '');
    if char_length(q) < 3 or char_length(q) > 254 then return '[]'::jsonb; end if;
    perform public.trade__log(null, 'admin_search');
    return coalesce((
        select jsonb_agg(jsonb_build_object('user_id', u.id, 'email', u.email, 'username', p.username, 'display_name', p.display_name, 'avatar', p.avatar_emoji,
            'member', exists (select 1 from public.trade_members t where t.user_id = u.id),
            'has_2fa', exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
            'created_at', u.created_at))
        from auth.users u left join public.profiles p on p.id = u.id
        where u.deleted_at is null and (lower(u.email) = q or p.username = q)
        limit 5
    ), '[]'::jsonb);
end;
$$;

create or replace function public.trade_admin_add(p_token text, p_user uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    if not exists (select 1 from auth.users where id = p_user and deleted_at is null) then
        return jsonb_build_object('ok', false, 'error', 'No such WebDesks account.');
    end if;
    if exists (select 1 from public.trade_members where user_id = p_user) then
        return jsonb_build_object('ok', false, 'error', 'Already has access.');
    end if;
    insert into public.trade_members (user_id, role, added_by, note) values (p_user, 'member', m.user_id, nullif(left(trim(coalesce(p_note, '')), 200), ''));
    perform public.trade__log(p_user, 'member_added');
    return jsonb_build_object('ok', true);
end;
$$;

-- p_action: suspend | activate | remove | reset_code | clear_lock | sign_out | note
create or replace function public.trade_admin_update(p_token text, p_user uuid, p_action text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    t public.trade_members;
begin
    select * into t from public.trade_members where user_id = p_user for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'Not a member.'); end if;
    if t.role = 'owner' and p_action in ('suspend', 'remove', 'reset_code') then
        return jsonb_build_object('ok', false, 'error', 'The owner can’t be suspended, removed or reset here.');
    end if;
    case p_action
        when 'suspend' then
            update public.trade_members set status = 'suspended' where user_id = p_user;
            delete from public.trade_sessions where user_id = p_user;
        when 'activate' then
            update public.trade_members set status = 'active' where user_id = p_user;
        when 'remove' then
            delete from public.trade_members where user_id = p_user;
        when 'reset_code' then
            update public.trade_members set code_hash = null, code_set_at = null, failed_count = 0, locked_until = null, lockouts = 0 where user_id = p_user;
            delete from public.trade_sessions where user_id = p_user;
        when 'clear_lock' then
            update public.trade_members set failed_count = 0, locked_until = null where user_id = p_user;
        when 'sign_out' then
            if p_user = m.user_id then
                delete from public.trade_sessions where user_id = p_user and token_hash <> public.trade__hash(p_token);
            else
                delete from public.trade_sessions where user_id = p_user;
            end if;
        when 'note' then
            update public.trade_members set note = nullif(left(trim(coalesce(p_note, '')), 200), '') where user_id = p_user;
        else
            return jsonb_build_object('ok', false, 'error', 'Unknown action.');
    end case;
    perform public.trade__log(p_user, 'admin_' || p_action);
    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.trade_admin_audit(p_token text, p_limit integer default 200)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return coalesce((
        select jsonb_agg(row_to_json(x)::jsonb order by x.at desc) from (
            select a.at, a.event, a.detail,
                   coalesce(pu.username, uu.email) as who,
                   coalesce(pa.username, ua.email) as by
              from public.trade_audit a
              left join auth.users uu on uu.id = a.user_id left join public.profiles pu on pu.id = a.user_id
              left join auth.users ua on ua.id = a.actor_id left join public.profiles pa on pa.id = a.actor_id
             order by a.at desc limit least(greatest(coalesce(p_limit, 200), 1), 500)
        ) x
    ), '[]'::jsonb);
end;
$$;

-- ── Privileges ────────────────────────────────────────────────
-- Internal helpers and the SQL-only owner function: nobody from the browser.
revoke all on function public.trade__aal_ok() from public, anon, authenticated;
revoke all on function public.trade__log(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.trade__hash(text) from public, anon, authenticated;
revoke all on function public.trade__session(text, uuid) from public, anon, authenticated;
revoke all on function public.trade__require(text, boolean) from public, anon, authenticated;
revoke all on function public.trade__new_session(uuid, text) from public, anon, authenticated;
revoke all on function public.trade__code_problem(text) from public, anon, authenticated;
revoke all on function public.trade_make_owner(text) from public, anon, authenticated;

-- Signed-in members only.
revoke all on function public.trade_status() from public, anon;
revoke all on function public.trade_claim_owner() from public, anon;
revoke all on function public.trade_set_code(text, text) from public, anon;
revoke all on function public.trade_unlock(text, text) from public, anon;
revoke all on function public.trade_change_code(text, text, text) from public, anon;
revoke all on function public.trade_check(text) from public, anon;
revoke all on function public.trade_lock(text) from public, anon;
revoke all on function public.trade_get_data(text) from public, anon;
revoke all on function public.trade_put_data(text, jsonb) from public, anon;
revoke all on function public.trade_admin_members(text) from public, anon;
revoke all on function public.trade_admin_find(text, text) from public, anon;
revoke all on function public.trade_admin_add(text, uuid, text) from public, anon;
revoke all on function public.trade_admin_update(text, uuid, text, text) from public, anon;
revoke all on function public.trade_admin_audit(text, integer) from public, anon;
grant execute on function public.trade_status(), public.trade_claim_owner(), public.trade_set_code(text, text),
    public.trade_unlock(text, text), public.trade_change_code(text, text, text), public.trade_check(text),
    public.trade_lock(text), public.trade_get_data(text), public.trade_put_data(text, jsonb),
    public.trade_admin_members(text), public.trade_admin_find(text, text), public.trade_admin_add(text, uuid, text),
    public.trade_admin_update(text, uuid, text, text), public.trade_admin_audit(text, integer) to authenticated;

-- The edge cookie check and lock work with the token alone.
revoke all on function public.trade_cookie_check(text) from public;
grant execute on function public.trade_cookie_check(text) to anon, authenticated;
grant execute on function public.trade_lock(text) to anon;
