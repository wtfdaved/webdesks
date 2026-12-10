-- WebDesks site admin: manage every account, turn features off per person,
-- ban accounts, and a waitlist for WebDesks Trade.
--
-- Who is the admin? The Trade owner (trade_members.role = 'owner'), and every
-- admin call needs the owner's UNLOCKED Trade session token: signed in,
-- two-step verification passed (aal2) and the owner's access code entered.
-- Run after 20261209120000_trade_terminal.sql. Safe to run twice.
--
--   site_access     per-account restrictions: features turned off and a ban flag.
--                   Enforced in the database: restrictive row-level security on
--                   each feature's tables (Circle & Cut vault items, Studio,
--                   Fitness) and in the Trade session check, so a turned-off
--                   feature can't be read or written even with the API.
--   trade_waitlist  requests for Trade access, approved or declined by the owner.
--
-- Features: trade, circle, cut, studio, fitness.

-- ── Tables ────────────────────────────────────────────────────
create table if not exists public.site_access (
    user_id     uuid primary key references auth.users (id) on delete cascade,
    blocked     text[] not null default '{}',
    banned      boolean not null default false,
    note        text check (char_length(note) <= 200),
    updated_by  uuid references auth.users (id) on delete set null,
    updated_at  timestamptz not null default now(),
    constraint site_access_features check (blocked <@ array['trade', 'circle', 'cut', 'studio', 'fitness']::text[])
);

create table if not exists public.trade_waitlist (
    user_id     uuid primary key references auth.users (id) on delete cascade,
    reason      text check (char_length(reason) <= 300),
    status      text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
    created_at  timestamptz not null default now(),
    decided_at  timestamptz,
    decided_by  uuid references auth.users (id) on delete set null
);
create index if not exists trade_waitlist_status_idx on public.trade_waitlist (status, created_at);

alter table public.site_access    enable row level security;
alter table public.trade_waitlist enable row level security;
-- No policies and no grants: only the functions below get in.
revoke all on public.site_access, public.trade_waitlist from public, anon, authenticated;

-- ── Enforcement helpers ──────────────────────────────────────
-- Is a feature turned off for this account (or the account banned)?
create or replace function public.site__blocked_user(p_user uuid, p_feature text)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.site_access a where a.user_id = p_user and (a.banned or p_feature = any (a.blocked)));
$$;
-- The same for the caller; used inside row-level security policies.
create or replace function public.site_blocked(p_feature text)
returns boolean language sql stable security definer set search_path = '' as $$
    select public.site__blocked_user((select auth.uid()), p_feature);
$$;

-- Restrictive policies are ANDed with the existing ones: a turned-off feature
-- loses read and write, whatever else the policies allow.
do $$ begin
    if to_regclass('public.vault_items') is not null then
        execute 'drop policy if exists "Site access: feature on" on public.vault_items';
        execute 'create policy "Site access: feature on" on public.vault_items as restrictive for all to authenticated
                 using (not (select public.site_blocked(app))) with check (not (select public.site_blocked(app)))';
    end if;
    if to_regclass('public.vaults') is not null then
        -- The vault header is shared by Circle and Cut: only a ban closes it.
        execute 'drop policy if exists "Site access: not banned" on public.vaults';
        execute 'create policy "Site access: not banned" on public.vaults as restrictive for all to authenticated
                 using (not (select public.site_blocked(''_ban''))) with check (not (select public.site_blocked(''_ban'')))';
    end if;
    if to_regclass('public.studio_designs') is not null then
        execute 'drop policy if exists "Site access: feature on" on public.studio_designs';
        execute 'create policy "Site access: feature on" on public.studio_designs as restrictive for all to authenticated
                 using (not (select public.site_blocked(''studio''))) with check (not (select public.site_blocked(''studio'')))';
    end if;
    if to_regclass('public.fitness_data') is not null then
        execute 'drop policy if exists "Site access: feature on" on public.fitness_data';
        execute 'create policy "Site access: feature on" on public.fitness_data as restrictive for all to authenticated
                 using (not (select public.site_blocked(''fitness''))) with check (not (select public.site_blocked(''fitness'')))';
    end if;
    if to_regclass('storage.objects') is not null then
        execute 'drop policy if exists "Site access: studio files" on storage.objects';
        execute 'create policy "Site access: studio files" on storage.objects as restrictive for all to authenticated
                 using (bucket_id <> ''studio'' or not (select public.site_blocked(''studio'')))
                 with check (bucket_id <> ''studio'' or not (select public.site_blocked(''studio'')))';
    end if;
end $$;

-- ── Trade: a blocked or banned account has no live session ───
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
    -- The owner can't be locked out by a stray restriction.
    if m.role <> 'owner' and public.site__blocked_user(m.user_id, 'trade') then return null; end if;
    if s.last_seen_at < now() - interval '30 seconds' then
        update public.trade_sessions set last_seen_at = now() where token_hash = s.token_hash;
    end if;
    return m;
end;
$$;

-- Lock-screen status, now with the restriction and the waitlist.
create or replace function public.trade_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    m public.trade_members;
    w public.trade_waitlist;
    has_owner boolean;
    oldest uuid;
begin
    if uid is null then return jsonb_build_object('signed_in', false); end if;
    select * into m from public.trade_members where user_id = uid;
    select * into w from public.trade_waitlist where user_id = uid;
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
        'can_claim', (not has_owner and oldest = uid),
        'blocked', coalesce(m.role, '') <> 'owner' and public.site__blocked_user(uid, 'trade'),
        'waitlist', case when w.user_id is null then null else jsonb_build_object('status', w.status, 'since', w.created_at) end
    );
end;
$$;

-- ── Waitlist (any signed-in account) ─────────────────────────
create or replace function public.trade_waitlist_join(p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    w public.trade_waitlist;
begin
    if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
    if exists (select 1 from public.trade_members where user_id = uid) then return jsonb_build_object('ok', false, 'error', 'You already have access.'); end if;
    if public.site__blocked_user(uid, 'trade') then return jsonb_build_object('ok', false, 'error', 'Trade isn’t available on your account.'); end if;
    select * into w from public.trade_waitlist where user_id = uid for update;
    if found and w.status = 'declined' and w.decided_at > now() - interval '30 days' then
        return jsonb_build_object('ok', false, 'error', 'Your request was declined. You can ask again 30 days after.');
    end if;
    insert into public.trade_waitlist (user_id, reason, status, created_at)
        values (uid, nullif(left(trim(coalesce(p_reason, '')), 300), ''), 'pending', now())
        on conflict (user_id) do update set reason = excluded.reason, status = 'pending',
            created_at = case when public.trade_waitlist.status = 'pending' then public.trade_waitlist.created_at else now() end,
            decided_at = null, decided_by = null;
    perform public.trade__log(uid, 'waitlist_join');
    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.trade_waitlist_leave()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
    delete from public.trade_waitlist where user_id = auth.uid() and status = 'pending';
    return jsonb_build_object('ok', true);
end;
$$;

-- What's turned off for me (so pages can explain instead of failing).
create or replace function public.site_access_mine()
returns jsonb language sql stable security definer set search_path = '' as $$
    select jsonb_build_object('blocked', coalesce(a.blocked, '{}'), 'banned', coalesce(a.banned, false))
      from (select 1) x left join public.site_access a on a.user_id = auth.uid();
$$;

-- ── Admin (Trade owner, unlocked session) ────────────────────
-- p_filter: all | trade | waitlist | restricted | banned | no2fa
create or replace function public.site_admin_users(p_token text, p_query text default '', p_filter text default 'all', p_offset integer default 0, p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    q text := lower(trim(coalesce(p_query, '')));
    lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
    off integer := greatest(coalesce(p_offset, 0), 0);
    res jsonb;
begin
    q := regexp_replace(q, '^@', '');
    with base as (
        select u.id, u.email, u.created_at, u.last_sign_in_at,
               p.username, p.display_name, p.avatar_emoji,
               exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified') as has_2fa,
               t.role as t_role, t.status as t_status, t.code_hash is not null as t_code, t.last_unlock_at,
               w.status as w_status, w.reason as w_reason, w.created_at as w_at,
               coalesce(a.blocked, '{}') as blocked, coalesce(a.banned, false) as banned, a.note
          from auth.users u
          left join public.profiles p on p.id = u.id
          left join public.trade_members t on t.user_id = u.id
          left join public.trade_waitlist w on w.user_id = u.id
          left join public.site_access a on a.user_id = u.id
         where u.deleted_at is null
           and (q = '' or position(q in lower(coalesce(u.email, ''))) > 0 or position(q in lower(coalesce(p.username, ''))) > 0 or position(q in lower(coalesce(p.display_name, ''))) > 0)
           and case coalesce(p_filter, 'all')
                 when 'trade' then t.user_id is not null
                 when 'waitlist' then w.status = 'pending'
                 when 'restricted' then cardinality(coalesce(a.blocked, '{}')) > 0
                 when 'banned' then coalesce(a.banned, false)
                 when 'no2fa' then not exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified')
                 else true end
    )
    select jsonb_build_object(
        'total', (select count(*) from base),
        'users', coalesce((select jsonb_agg(jsonb_build_object(
            'user_id', b.id, 'email', b.email, 'username', b.username, 'display_name', b.display_name, 'avatar', b.avatar_emoji,
            'created_at', b.created_at, 'last_sign_in_at', b.last_sign_in_at, 'has_2fa', b.has_2fa,
            'trade', case when b.t_role is null then null else jsonb_build_object('role', b.t_role, 'status', b.t_status, 'code_set', b.t_code, 'last_unlock_at', b.last_unlock_at) end,
            'waitlist', case when b.w_status is null then null else jsonb_build_object('status', b.w_status, 'reason', b.w_reason, 'since', b.w_at) end,
            'blocked', to_jsonb(b.blocked), 'banned', b.banned, 'note', b.note, 'is_me', b.id = m.user_id
        ) order by b.created_at desc) from (select * from base order by created_at desc offset off limit lim) b), '[]'::jsonb)
    ) into res;
    return res;
end;
$$;

create or replace function public.site_admin_stats(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return jsonb_build_object(
        'users', (select count(*) from auth.users where deleted_at is null),
        'new_7d', (select count(*) from auth.users where deleted_at is null and created_at > now() - interval '7 days'),
        'active_7d', (select count(*) from auth.users where deleted_at is null and last_sign_in_at > now() - interval '7 days'),
        'with_2fa', (select count(distinct f.user_id) from auth.mfa_factors f where f.status = 'verified'),
        'trade_members', (select count(*) from public.trade_members),
        'waitlist', (select count(*) from public.trade_waitlist where status = 'pending'),
        'restricted', (select count(*) from public.site_access where cardinality(blocked) > 0),
        'banned', (select count(*) from public.site_access where banned)
    );
end;
$$;

-- Turn features off (or back on) for one account.
create or replace function public.site_admin_set_access(p_token text, p_user uuid, p_blocked text[], p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    b text[] := coalesce((select array_agg(distinct x order by x) from unnest(coalesce(p_blocked, '{}')) x), '{}');
begin
    if p_user = m.user_id then return jsonb_build_object('ok', false, 'error', 'You can’t restrict your own account.'); end if;
    if not exists (select 1 from auth.users where id = p_user and deleted_at is null) then return jsonb_build_object('ok', false, 'error', 'No such account.'); end if;
    if not (b <@ array['trade', 'circle', 'cut', 'studio', 'fitness']::text[]) then return jsonb_build_object('ok', false, 'error', 'Unknown feature.'); end if;
    insert into public.site_access (user_id, blocked, note, updated_by, updated_at)
        values (p_user, b, nullif(left(trim(coalesce(p_note, '')), 200), ''), m.user_id, now())
        on conflict (user_id) do update set blocked = excluded.blocked, note = coalesce(excluded.note, public.site_access.note), updated_by = m.user_id, updated_at = now();
    -- Turning Trade off ends their open terminal sessions at once.
    if 'trade' = any (b) then delete from public.trade_sessions where user_id = p_user; end if;
    perform public.trade__log(p_user, 'site_access', jsonb_build_object('off', array_to_string(b, ', ')));
    return jsonb_build_object('ok', true, 'blocked', to_jsonb(b));
end;
$$;

-- Ban / unban an account from the whole site. Ends their sessions; the ban
-- flag is enforced by every feature's policies, and Supabase Auth is told too
-- (banned_until) so they can't sign in again.
create or replace function public.site_admin_ban(p_token text, p_user uuid, p_ban boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    auth_ok boolean := true;
begin
    if p_user = m.user_id then return jsonb_build_object('ok', false, 'error', 'You can’t ban your own account.'); end if;
    if not exists (select 1 from auth.users where id = p_user and deleted_at is null) then return jsonb_build_object('ok', false, 'error', 'No such account.'); end if;
    insert into public.site_access (user_id, banned, updated_by, updated_at) values (p_user, coalesce(p_ban, false), m.user_id, now())
        on conflict (user_id) do update set banned = coalesce(p_ban, false), updated_by = m.user_id, updated_at = now();
    delete from public.trade_sessions where user_id = p_user;
    -- Each step on its own, so one missing piece can't undo the others.
    begin
        execute 'update auth.users set banned_until = $2 where id = $1' using p_user, case when p_ban then now() + interval '100 years' else null end;
    exception when others then auth_ok := false;
    end;
    if p_ban then
        begin execute 'delete from auth.sessions where user_id = $1' using p_user; exception when others then null; end;
        begin execute 'delete from auth.refresh_tokens where user_id = $1::text' using p_user; exception when others then null; end;
    end if;
    perform public.trade__log(p_user, case when p_ban then 'site_ban' else 'site_unban' end, jsonb_build_object('auth', auth_ok));
    return jsonb_build_object('ok', true, 'auth', auth_ok);
end;
$$;

create or replace function public.site_admin_waitlist(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'user_id', w.user_id, 'email', u.email, 'username', p.username, 'display_name', p.display_name, 'avatar', p.avatar_emoji,
            'reason', w.reason, 'status', w.status, 'since', w.created_at, 'decided_at', w.decided_at,
            'has_2fa', exists (select 1 from auth.mfa_factors f where f.user_id = w.user_id and f.status = 'verified'),
            'joined', u.created_at
        ) order by (w.status = 'pending') desc, w.created_at)
        from public.trade_waitlist w join auth.users u on u.id = w.user_id left join public.profiles p on p.id = w.user_id
        where w.status = 'pending' or w.decided_at > now() - interval '30 days'
    ), '[]'::jsonb);
end;
$$;

create or replace function public.site_admin_waitlist_decide(p_token text, p_user uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    w public.trade_waitlist;
begin
    select * into w from public.trade_waitlist where user_id = p_user for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'Not on the waitlist.'); end if;
    if p_approve then
        if public.site__blocked_user(p_user, 'trade') then return jsonb_build_object('ok', false, 'error', 'Trade is turned off for this account — turn it on first.'); end if;
        insert into public.trade_members (user_id, role, added_by, note) values (p_user, 'member', m.user_id, 'From the waitlist')
            on conflict (user_id) do nothing;
    end if;
    update public.trade_waitlist set status = case when p_approve then 'approved' else 'declined' end, decided_at = now(), decided_by = m.user_id where user_id = p_user;
    perform public.trade__log(p_user, case when p_approve then 'waitlist_approved' else 'waitlist_declined' end);
    return jsonb_build_object('ok', true);
end;
$$;

-- Granting Trade access must respect a Trade restriction.
create or replace function public.trade_admin_add(p_token text, p_user uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    if not exists (select 1 from auth.users where id = p_user and deleted_at is null) then
        return jsonb_build_object('ok', false, 'error', 'No such WebDesks account.');
    end if;
    if public.site__blocked_user(p_user, 'trade') then return jsonb_build_object('ok', false, 'error', 'Trade is turned off for this account — turn it on first.'); end if;
    if exists (select 1 from public.trade_members where user_id = p_user) then
        return jsonb_build_object('ok', false, 'error', 'Already has access.');
    end if;
    insert into public.trade_members (user_id, role, added_by, note) values (p_user, 'member', m.user_id, nullif(left(trim(coalesce(p_note, '')), 200), ''));
    update public.trade_waitlist set status = 'approved', decided_at = now(), decided_by = m.user_id where user_id = p_user and status = 'pending';
    perform public.trade__log(p_user, 'member_added');
    return jsonb_build_object('ok', true);
end;
$$;

-- ── Privileges ────────────────────────────────────────────────
revoke all on function public.site__blocked_user(uuid, text) from public, anon, authenticated;
revoke all on function public.site_blocked(text) from public, anon;
grant execute on function public.site_blocked(text) to authenticated;
revoke all on function public.trade_waitlist_join(text), public.trade_waitlist_leave(), public.site_access_mine(),
    public.site_admin_users(text, text, text, integer, integer), public.site_admin_stats(text),
    public.site_admin_set_access(text, uuid, text[], text), public.site_admin_ban(text, uuid, boolean),
    public.site_admin_waitlist(text), public.site_admin_waitlist_decide(text, uuid, boolean) from public, anon;
grant execute on function public.trade_waitlist_join(text), public.trade_waitlist_leave(), public.site_access_mine(),
    public.site_admin_users(text, text, text, integer, integer), public.site_admin_stats(text),
    public.site_admin_set_access(text, uuid, text[], text), public.site_admin_ban(text, uuid, boolean),
    public.site_admin_waitlist(text), public.site_admin_waitlist_decide(text, uuid, boolean) to authenticated;
