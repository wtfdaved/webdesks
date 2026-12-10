-- ═══════════════════════════════════════════════════════════════
-- Real users and fine-grained access.
--   • Email verification (a code sent by the site; the database only accepts
--     a result signed with a secret shared with the edge — never the browser).
--   • Real-user signals and a score for every account.
--   • Per-person allow/block for every app and main-app tool, plus a site-wide
--     mode per feature: everyone · invite-only · off.
--   • Deleting accounts (typed confirmation + access-code step-up), with a record.
--   • Bulk actions, account details, CSV export, email-domain blocking at sign-up.
-- Everything is reachable only through SECURITY DEFINER functions; the owner
-- functions require the unlocked Trade owner session at two-step level.
-- ═══════════════════════════════════════════════════════════════

-- ── Keys: apps and tools ─────────────────────────────────────
create or replace function public.site__valid_keys(p text[])
returns boolean language sql immutable set search_path = '' as $$
    select coalesce(bool_and(k ~ '^(trade|circle|cut|studio|fitness)$' or k ~ '^tool:[a-z0-9-]{2,40}$'), true) from unnest(coalesce(p, '{}')) k;
$$;
alter table public.site_access add column if not exists granted text[] not null default '{}';
alter table public.site_access drop constraint if exists site_access_features;
alter table public.site_access drop constraint if exists site_access_keys;
alter table public.site_access add constraint site_access_keys check (public.site__valid_keys(blocked) and public.site__valid_keys(granted) and cardinality(blocked) <= 80 and cardinality(granted) <= 80);

create table if not exists public.site_features (
    feature     text primary key check (public.site__valid_keys(array[feature])),
    mode        text not null default 'everyone' check (mode in ('everyone', 'invite', 'off')),
    updated_by  uuid references auth.users (id) on delete set null,
    updated_at  timestamptz not null default now()
);
create table if not exists public.site_settings (
    key         text primary key check (key ~ '^[a-z_]{2,40}$'),
    value       jsonb not null,
    updated_by  uuid references auth.users (id) on delete set null,
    updated_at  timestamptz not null default now()
);
insert into public.site_settings (key, value) values ('verify', '{"mode": "nudge", "grace_days": 7}') on conflict (key) do nothing;

create table if not exists public.site_verify (
    user_id       uuid primary key references auth.users (id) on delete cascade,
    email         text,
    verified_at   timestamptz,
    last_sent_at  timestamptz,
    sends_day     date,
    sends         integer not null default 0,
    attempts      integer not null default 0
);
create table if not exists public.site_secrets (
    name   text primary key,
    value  bytea not null,
    set_at timestamptz not null default now()
);
create table if not exists public.site_email_domains (
    domain    text primary key check (domain ~ '^[a-z0-9.-]{3,253}$'),
    kind      text not null check (kind in ('disposable', 'blocked')),
    added_by  uuid references auth.users (id) on delete set null,
    added_at  timestamptz not null default now()
);
create table if not exists public.site_deleted_users (
    id          bigint generated always as identity primary key,
    user_id     uuid not null,
    email       text,
    joined_at   timestamptz,
    deleted_at  timestamptz not null default now(),
    deleted_by  uuid references auth.users (id) on delete set null,
    reason      text check (char_length(reason) <= 200)
);
alter table public.trade_sessions add column if not exists stepup_until timestamptz;

alter table public.site_features enable row level security;
alter table public.site_settings enable row level security;
alter table public.site_verify enable row level security;
alter table public.site_secrets enable row level security;
alter table public.site_email_domains enable row level security;
alter table public.site_deleted_users enable row level security;
revoke all on public.site_features, public.site_settings, public.site_verify, public.site_secrets, public.site_email_domains, public.site_deleted_users from public, anon, authenticated;

-- Common throwaway-email services (the owner can add or remove any).
insert into public.site_email_domains (domain, kind) select d, 'disposable' from unnest(array[
 '10minutemail.com','10minutemail.net','20minutemail.com','33mail.com','anonaddy.me','burnermail.io','byom.de','dispostable.com','discard.email','discardmail.com',
 'dropmail.me','emailondeck.com','emailfake.com','emailtemporanea.com','fakeinbox.com','fakemail.net','fakemailgenerator.com','getairmail.com','getnada.com','guerrillamail.biz',
 'guerrillamail.com','guerrillamail.de','guerrillamail.info','guerrillamail.net','guerrillamail.org','guerrillamailblock.com','grr.la','harakirimail.com','inboxkitten.com','incognitomail.org',
 'jetable.org','mail-temp.com','mail.tm','mailcatch.com','maildrop.cc','mailinator.com','mailinator.net','mailinator2.com','mailnesia.com','mailnull.com',
 'mailpoof.com','mailsac.com','mailtemp.net','meltmail.com','mintemail.com','moakt.com','mohmal.com','mytemp.email','mytrashmail.com','nada.email',
 'one-time.email','owlymail.com','sharklasers.com','spam4.me','spamgourmet.com','spambox.us','spamex.com','spamfree24.org','temp-mail.io','temp-mail.org',
 'tempail.com','tempmail.com','tempmail.dev','tempmail.net','tempmail.plus','tempmailo.com','tempinbox.com','tempr.email','throwawaymail.com','trash-mail.com',
 'trashmail.com','trashmail.de','trashmail.net','trbvm.com','yopmail.com','yopmail.fr','yopmail.net','cool.fr.nf','jetable.fr.nf','nospam.ze.tc',
 'courriel.fr.nf','moncourrier.fr.nf','monemail.fr.nf','monmail.fr.nf','mailforspam.com','spamdecoy.net','tmail.ws','tmpmail.net','tmpmail.org','luxusmail.org',
 'wegwerfmail.de','wegwerfmail.net','einrot.com','teleworm.us','armyspy.com','cuvox.de','dayrep.com','fleckens.hu','gustr.com','jourrapide.com',
 'rhyta.com','superrito.com','emltmp.com','vintomaper.com','tempmailaddress.com','minuteinbox.com','emailnax.com','spamthisplease.com','inboxbear.com','10mail.org'
]) d on conflict (domain) do nothing;

-- ── Verification ─────────────────────────────────────────────
-- Verified = a successful code check for the account's current email address.
create or replace function public.site__verified(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.site_verify v join auth.users u on u.id = v.user_id
                   where v.user_id = p_user and v.verified_at is not null and lower(v.email) = lower(u.email));
$$;
-- When verification is required and the grace period has passed, unverified
-- accounts lose member features (trade, circle, cut, studio, fitness, tools).
create or replace function public.site__verify_deadline(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
    select greatest(u.created_at, coalesce((s.value ->> 'since')::timestamptz, u.created_at)) + make_interval(days => coalesce((s.value ->> 'grace_days')::int, 7))
      from auth.users u left join public.site_settings s on s.key = 'verify' where u.id = p_user;
$$;
create or replace function public.site__verify_due(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select coalesce((select s.value ->> 'mode' from public.site_settings s where s.key = 'verify'), 'nudge') = 'required'
       and not public.site__verified(p_user)
       and coalesce(public.site__verify_deadline(p_user) < now(), false);
$$;

-- ── Effective access ─────────────────────────────────────────
-- Blocked when: banned · turned off for this person · feature off for everyone ·
-- invite-only and not granted · verification required and overdue.
-- The Trade owner is never blocked. '_ban' asks only "is the account banned".
create or replace function public.site__blocked_user(p_user uuid, p_feature text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare a public.site_access; md text;
begin
    if p_user is null then return false; end if;
    select * into a from public.site_access where user_id = p_user;
    if coalesce(a.banned, false) then return true; end if;
    if p_feature = '_ban' then return false; end if;
    if exists (select 1 from public.trade_members t where t.user_id = p_user and t.role = 'owner') then return false; end if;
    if p_feature = any (coalesce(a.blocked, '{}')) then return true; end if;
    select f.mode into md from public.site_features f where f.feature = p_feature;
    if md = 'off' then return true; end if;
    if md = 'invite' and not (p_feature = any (coalesce(a.granted, '{}'))) then return true; end if;
    if public.site__verify_due(p_user) then return true; end if;
    return false;
end;
$$;

-- What the signed-in person may use, for the site to hide / explain.
create or replace function public.site_access_mine()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    u uuid := auth.uid(); a public.site_access; keys text[]; vs jsonb; ver boolean;
begin
    if u is null then return jsonb_build_object('blocked', '[]'::jsonb, 'banned', false); end if;
    select * into a from public.site_access where user_id = u;
    keys := array(select distinct k from unnest(array['trade', 'circle', 'cut', 'studio', 'fitness']::text[] || coalesce(a.blocked, '{}') || coalesce(array(select feature from public.site_features where mode <> 'everyone'), '{}')) k);
    select value into vs from public.site_settings where key = 'verify';
    ver := public.site__verified(u);
    return jsonb_build_object(
        'blocked', coalesce((select jsonb_agg(k) from unnest(keys) k where public.site__blocked_user(u, k)), '[]'::jsonb),
        'banned', coalesce(a.banned, false),
        'verify', jsonb_build_object('mode', coalesce(vs ->> 'mode', 'nudge'), 'verified', ver, 'overdue', public.site__verify_due(u),
            'due_at', public.site__verify_deadline(u)));
end;
$$;

-- Called by /api/account/verify (with the person's own session) before emailing a
-- code: at most one a minute and five a day; a new code resets the attempts.
create or replace function public.site_verify_send_ok()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); v public.site_verify; e text;
begin
    if u is null then return jsonb_build_object('ok', false, 'error', 'Sign in first.'); end if;
    select email into e from auth.users where id = u;
    if e is null then return jsonb_build_object('ok', false, 'error', 'Your account has no email address.'); end if;
    if public.site__verified(u) then return jsonb_build_object('ok', false, 'verified', true, 'error', 'Already verified.'); end if;
    insert into public.site_verify (user_id) values (u) on conflict (user_id) do nothing;
    select * into v from public.site_verify where user_id = u for update;
    if v.last_sent_at > now() - interval '60 seconds' then return jsonb_build_object('ok', false, 'error', 'Please wait a minute before asking for another code.'); end if;
    if v.sends_day = current_date and v.sends >= 5 then return jsonb_build_object('ok', false, 'error', 'That’s 5 codes today — try again tomorrow.'); end if;
    update public.site_verify set last_sent_at = now(), attempts = 0,
        sends = case when sends_day = current_date then sends + 1 else 1 end, sends_day = current_date where user_id = u;
    return jsonb_build_object('ok', true, 'email', lower(e));
end;
$$;
-- One guess at the current code (5 per code).
create or replace function public.site_verify_attempt()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); n integer;
begin
    if u is null then return jsonb_build_object('ok', false); end if;
    update public.site_verify set attempts = attempts + 1 where user_id = u and last_sent_at > now() - interval '15 minutes' returning attempts into n;
    if n is null then return jsonb_build_object('ok', false, 'error', 'That code has expired — send a new one.'); end if;
    if n > 5 then return jsonb_build_object('ok', false, 'error', 'Too many wrong codes — send a new one.'); end if;
    return jsonb_build_object('ok', true);
end;
$$;
-- Mark verified. p_proof = HMAC-SHA256(secret, 'mark|uid|email|ts'): only the edge
-- (which holds the secret and has just checked the emailed code) can make it.
create or replace function public.site_verify_mark(p_ts bigint, p_proof text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); e text; k bytea; want text;
begin
    if u is null then return jsonb_build_object('ok', false); end if;
    select value into k from public.site_secrets where name = 'verify';
    if k is null then return jsonb_build_object('ok', false, 'error', 'Verification isn’t set up yet.'); end if;
    if p_ts is null or abs(extract(epoch from now()) - p_ts) > 120 then return jsonb_build_object('ok', false, 'error', 'Expired — try again.'); end if;
    select lower(email) into e from auth.users where id = u;
    want := encode(extensions.hmac(convert_to('mark|' || u::text || '|' || e || '|' || p_ts::text, 'UTF8'), k, 'sha256'), 'hex');
    if p_proof is null or p_proof <> want then return jsonb_build_object('ok', false, 'error', 'Not accepted.'); end if;
    insert into public.site_verify (user_id, email, verified_at) values (u, e, now())
        on conflict (user_id) do update set email = excluded.email, verified_at = now(), attempts = 0;
    return jsonb_build_object('ok', true);
end;
$$;

-- ── Step-up: re-enter the access code for destructive actions ──
create or replace function public.site__stepup_ok(p_token text)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.trade_sessions s where s.token_hash = public.trade__hash(p_token) and s.stepup_until > now());
$$;
create or replace function public.site_admin_stepup(p_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true); fails integer;
begin
    select count(*) into fails from public.trade_audit where user_id = m.user_id and event = 'stepup_failed' and at > now() - interval '15 minutes';
    if fails >= 5 then
        delete from public.trade_sessions where user_id = m.user_id;
        return jsonb_build_object('ok', false, 'locked', true, 'error', 'Too many wrong codes — the session was locked.');
    end if;
    if p_code is null or char_length(p_code) > 128 or m.code_hash is null or extensions.crypt(p_code, m.code_hash) <> m.code_hash then
        perform public.trade__log(m.user_id, 'stepup_failed', '{}'::jsonb);
        return jsonb_build_object('ok', false, 'error', 'Wrong access code.');
    end if;
    update public.trade_sessions set stepup_until = now() + interval '5 minutes' where token_hash = public.trade__hash(p_token);
    perform public.trade__log(m.user_id, 'stepup', '{}'::jsonb);
    return jsonb_build_object('ok', true, 'until', now() + interval '5 minutes');
end;
$$;

-- ── Owner: verification pairing & settings ───────────────────
create or replace function public.site_admin_verify_pair(p_token text, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    if p_key is null or p_key !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false); end if;
    insert into public.site_secrets (name, value) values ('verify', decode(p_key, 'hex'))
        on conflict (name) do update set value = excluded.value, set_at = now();
    perform public.trade__log(m.user_id, 'verify_paired', '{}'::jsonb);
    return jsonb_build_object('ok', true);
end;
$$;
create or replace function public.site_admin_trust(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    return jsonb_build_object(
        'verify', coalesce((select value from public.site_settings where key = 'verify'), '{}'::jsonb),
        'paired_fp', (select left(encode(extensions.digest(value, 'sha256'), 'hex'), 12) from public.site_secrets where name = 'verify'),
        'features', coalesce((select jsonb_object_agg(feature, mode) from public.site_features), '{}'::jsonb),
        'domains', coalesce((select jsonb_agg(jsonb_build_object('domain', domain, 'kind', kind) order by kind desc, domain) from public.site_email_domains), '[]'::jsonb),
        'deleted', coalesce((select jsonb_agg(row_to_json(x) order by x.deleted_at desc) from (select email, joined_at, deleted_at, reason from public.site_deleted_users order by deleted_at desc limit 50) x), '[]'::jsonb),
        'stepup', public.site__stepup_ok(p_token),
        'counts', jsonb_build_object(
            'verified', (select count(*) from auth.users u where u.deleted_at is null and public.site__verified(u.id)),
            'users', (select count(*) from auth.users u where u.deleted_at is null)));
end;
$$;
create or replace function public.site_admin_set_verify(p_token text, p_mode text, p_grace integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    if p_mode not in ('off', 'nudge', 'required') or p_grace is null or p_grace < 0 or p_grace > 90 then return jsonb_build_object('ok', false, 'error', 'bad request'); end if;
    -- Switching to "required" starts everyone's grace period today (kept if already required).
    insert into public.site_settings (key, value, updated_by) values ('verify', jsonb_build_object('mode', p_mode, 'grace_days', p_grace,
            'since', case when p_mode = 'required' then coalesce((select case when value ->> 'mode' = 'required' then value ->> 'since' end from public.site_settings where key = 'verify'), now()::text) end), m.user_id)
        on conflict (key) do update set value = excluded.value, updated_by = m.user_id, updated_at = now();
    perform public.trade__log(m.user_id, 'verify_policy', jsonb_build_object('mode', p_mode, 'grace_days', p_grace));
    return jsonb_build_object('ok', true);
end;
$$;
create or replace function public.site_admin_set_feature(p_token text, p_feature text, p_mode text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true);
begin
    if not public.site__valid_keys(array[p_feature]) or p_mode not in ('everyone', 'invite', 'off') then return jsonb_build_object('ok', false, 'error', 'bad request'); end if;
    if p_mode = 'everyone' then delete from public.site_features where feature = p_feature;
    else insert into public.site_features (feature, mode, updated_by) values (p_feature, p_mode, m.user_id)
        on conflict (feature) do update set mode = excluded.mode, updated_by = m.user_id, updated_at = now(); end if;
    if p_feature = 'trade' and p_mode = 'off' then delete from public.trade_sessions s using public.trade_members t where t.user_id = s.user_id and t.role <> 'owner'; end if;
    perform public.trade__log(m.user_id, 'feature_mode', jsonb_build_object('feature', p_feature, 'mode', p_mode));
    return jsonb_build_object('ok', true);
end;
$$;
create or replace function public.site_admin_domain(p_token text, p_domain text, p_add boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true); d text := lower(btrim(coalesce(p_domain, '')));
begin
    d := regexp_replace(d, '^.*@', '');
    if d !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' or char_length(d) > 253 then return jsonb_build_object('ok', false, 'error', 'Enter a domain like example.com'); end if;
    if p_add then insert into public.site_email_domains (domain, kind, added_by) values (d, 'blocked', m.user_id) on conflict (domain) do nothing;
    else delete from public.site_email_domains where domain = d; end if;
    perform public.trade__log(m.user_id, 'email_domain', jsonb_build_object('domain', d, 'add', p_add));
    return jsonb_build_object('ok', true);
end;
$$;

-- ── Owner: access for one person (apps + tools) ──────────────
create or replace function public.site_admin_set_access_v2(p_token text, p_user uuid, p_blocked text[], p_granted text[], p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    b text[] := coalesce((select array_agg(distinct x order by x) from unnest(coalesce(p_blocked, '{}')) x), '{}');
    g text[] := coalesce((select array_agg(distinct x order by x) from unnest(coalesce(p_granted, '{}')) x), '{}');
begin
    if p_user = m.user_id then return jsonb_build_object('ok', false, 'error', 'You can’t restrict your own account.'); end if;
    if not exists (select 1 from auth.users where id = p_user and deleted_at is null) then return jsonb_build_object('ok', false, 'error', 'No such account.'); end if;
    if not public.site__valid_keys(b) or not public.site__valid_keys(g) or cardinality(b) > 80 or cardinality(g) > 80 then return jsonb_build_object('ok', false, 'error', 'Unknown feature.'); end if;
    insert into public.site_access (user_id, blocked, granted, note, updated_by, updated_at)
        values (p_user, b, g, nullif(left(btrim(coalesce(p_note, '')), 200), ''), m.user_id, now())
        on conflict (user_id) do update set blocked = excluded.blocked, granted = excluded.granted, note = excluded.note, updated_by = m.user_id, updated_at = now();
    if public.site__blocked_user(p_user, 'trade') then delete from public.trade_sessions where user_id = p_user; end if;
    perform public.trade__log(p_user, 'site_access', jsonb_build_object('blocked', b, 'granted', g));
    return jsonb_build_object('ok', true);
end;
$$;
-- Bulk: add/remove blocks for up to 200 people at once.
create or replace function public.site_admin_bulk_access(p_token text, p_users uuid[], p_block text[], p_unblock text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true); u uuid; n integer := 0;
begin
    if cardinality(coalesce(p_users, '{}')) > 200 or not public.site__valid_keys(p_block) or not public.site__valid_keys(p_unblock) then return jsonb_build_object('ok', false, 'error', 'bad request'); end if;
    foreach u in array coalesce(p_users, '{}') loop
        continue when u = m.user_id or not exists (select 1 from auth.users where id = u and deleted_at is null);
        insert into public.site_access (user_id, blocked, updated_by) values (u, '{}', m.user_id) on conflict (user_id) do nothing;
        update public.site_access set
            blocked = coalesce((select array_agg(distinct x order by x) from unnest(blocked || coalesce(p_block, '{}')) x where not (x = any (coalesce(p_unblock, '{}')))), '{}'),
            updated_by = m.user_id, updated_at = now()
        where user_id = u;
        if public.site__blocked_user(u, 'trade') then delete from public.trade_sessions where user_id = u; end if;
        n := n + 1;
    end loop;
    perform public.trade__log(m.user_id, 'bulk_access', jsonb_build_object('count', n, 'block', p_block, 'unblock', p_unblock));
    return jsonb_build_object('ok', true, 'updated', n);
end;
$$;

-- ── Owner: delete accounts ───────────────────────────────────
-- Needs the step-up (access code within 5 minutes) and a typed confirmation:
-- the person's email for one account, or "DELETE <n>" for several (max 50).
-- Never the owner. Each deletion is recorded; the account's data goes with it.
create or replace function public.site_admin_delete_users(p_token text, p_users uuid[], p_confirm text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    n integer := cardinality(coalesce(p_users, '{}'));
    u record; done integer := 0; skipped jsonb := '[]'::jsonb;
begin
    if not public.site__stepup_ok(p_token) then return jsonb_build_object('ok', false, 'stepup', true, 'error', 'Enter your access code to confirm.'); end if;
    if n = 0 or n > 50 then return jsonb_build_object('ok', false, 'error', 'Choose between 1 and 50 accounts.'); end if;
    if n = 1 then
        if lower(btrim(coalesce(p_confirm, ''))) <> (select lower(email) from auth.users where id = p_users[1]) then
            return jsonb_build_object('ok', false, 'error', 'Type the account’s email exactly to confirm.');
        end if;
    elsif btrim(coalesce(p_confirm, '')) <> 'DELETE ' || n then
        return jsonb_build_object('ok', false, 'error', 'Type DELETE ' || n || ' to confirm.');
    end if;
    for u in select id, email, created_at from auth.users where id = any (p_users) and deleted_at is null loop
        if u.id = m.user_id or exists (select 1 from public.trade_members t where t.user_id = u.id and t.role = 'owner') then
            skipped := skipped || to_jsonb(u.email); continue;
        end if;
        insert into public.site_deleted_users (user_id, email, joined_at, deleted_by, reason) values (u.id, u.email, u.created_at, m.user_id, nullif(left(btrim(coalesce(p_reason, '')), 200), ''));
        delete from auth.users where id = u.id;
        perform public.trade__log(null, 'user_deleted', jsonb_build_object('email', u.email));
        done := done + 1;
    end loop;
    return jsonb_build_object('ok', true, 'deleted', done, 'skipped', skipped);
end;
$$;

-- ── Owner: account list with real-user signals ───────────────
-- p_filter: all | trade | waitlist | restricted | banned | no2fa | suspicious | unverified | verified | disposable
create or replace function public.site_admin_users(p_token text, p_query text default '', p_filter text default 'all', p_offset integer default 0, p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    q text := lower(trim(coalesce(p_query, '')));
    lim integer := least(greatest(coalesce(p_limit, 50), 1), 5000);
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
               coalesce(a.blocked, '{}') as blocked, coalesce(a.granted, '{}') as granted, coalesce(a.banned, false) as banned, a.note,
               public.site__verified(u.id) as verified,
               exists (select 1 from public.site_email_domains d where split_part(lower(u.email), '@', 2) = d.domain or split_part(lower(u.email), '@', 2) like '%.' || d.domain) as disposable,
               (u.created_at < now() - interval '2 days' and (u.last_sign_in_at is null or u.last_sign_in_at < u.created_at + interval '5 minutes')) as never_back,
               (exists (select 1 from public.desks k where k.user_id = u.id) or exists (select 1 from public.fitness_data f2 where f2.user_id = u.id)
                 or exists (select 1 from public.vaults v where v.user_id = u.id) or p.username is not null) as has_data,
               (split_part(lower(u.email), '@', 1) ~ '[0-9]{5,}' or (char_length(split_part(u.email, '@', 1)) >= 18 and split_part(u.email, '@', 1) !~ '[._-]')
                 or split_part(lower(u.email), '@', 1) ~ '^[bcdfghjklmnpqrstvwxz0-9]{8,}$') as random_email
          from auth.users u
          left join public.profiles p on p.id = u.id
          left join public.trade_members t on t.user_id = u.id
          left join public.trade_waitlist w on w.user_id = u.id
          left join public.site_access a on a.user_id = u.id
         where u.deleted_at is null
           and (q = '' or position(q in lower(coalesce(u.email, ''))) > 0 or position(q in lower(coalesce(p.username, ''))) > 0 or position(q in lower(coalesce(p.display_name, ''))) > 0)
    ), scored as (
        select b.*, greatest(0, least(100, 50 + case when verified then 40 else 0 end + case when has_2fa then 15 else 0 end + case when has_data then 10 else 0 end
              + case when not never_back then 10 else 0 end - case when disposable then 60 else 0 end - case when random_email then 15 else 0 end
              - case when never_back then 15 else 0 end - case when has_data then 0 else 10 end)) as score
          from base b
    ), f as (
        select * from scored s
         where case coalesce(p_filter, 'all')
                 when 'trade' then s.t_role is not null
                 when 'waitlist' then s.w_status = 'pending'
                 when 'restricted' then cardinality(s.blocked) > 0
                 when 'banned' then s.banned
                 when 'no2fa' then not s.has_2fa
                 when 'suspicious' then (s.score < 35 or s.disposable) and s.t_role is distinct from 'owner'
                 when 'unverified' then not s.verified
                 when 'verified' then s.verified
                 when 'disposable' then s.disposable
                 else true end
    )
    select jsonb_build_object(
        'total', (select count(*) from f),
        'suspicious', (select count(*) from scored where (score < 35 or disposable) and t_role is distinct from 'owner'),
        'users', coalesce((select jsonb_agg(jsonb_build_object(
            'user_id', b.id, 'email', b.email, 'username', b.username, 'display_name', b.display_name, 'avatar', b.avatar_emoji,
            'created_at', b.created_at, 'last_sign_in_at', b.last_sign_in_at, 'has_2fa', b.has_2fa,
            'trade', case when b.t_role is null then null else jsonb_build_object('role', b.t_role, 'status', b.t_status, 'code_set', b.t_code, 'last_unlock_at', b.last_unlock_at) end,
            'waitlist', case when b.w_status is null then null else jsonb_build_object('status', b.w_status, 'reason', b.w_reason, 'since', b.w_at) end,
            'blocked', to_jsonb(b.blocked), 'granted', to_jsonb(b.granted), 'banned', b.banned, 'note', b.note, 'is_me', b.id = m.user_id,
            'verified', b.verified, 'score', b.score,
            'flags', to_jsonb(array_remove(array[case when b.disposable then 'disposable' end, case when b.never_back then 'never_back' end,
                     case when not b.has_data then 'no_data' end, case when b.random_email then 'random_email' end, case when not b.verified then 'unverified' end], null))
        ) order by b.created_at desc) from (select * from f order by created_at desc offset off limit lim) b), '[]'::jsonb)
    ) into res;
    return res;
end;
$$;

-- ── Owner: one account in detail ─────────────────────────────
create or replace function public.site_admin_user_detail(p_token text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.trade_members := public.trade__require(p_token, true); e text;
begin
    select email into e from auth.users where id = p_user and deleted_at is null;
    if e is null then return jsonb_build_object('ok', false, 'error', 'No such account.'); end if;
    return jsonb_build_object('ok', true,
        'verify', (select jsonb_build_object('verified_at', v.verified_at, 'last_sent_at', v.last_sent_at, 'sends_today', case when v.sends_day = current_date then v.sends else 0 end) from public.site_verify v where v.user_id = p_user),
        'data', jsonb_build_object(
            'desk_kb', (select round(octet_length(k.data::text) / 1024.0, 1) from public.desks k where k.user_id = p_user),
            'desk_updated', (select k.updated_at from public.desks k where k.user_id = p_user),
            'fitness', exists (select 1 from public.fitness_data f where f.user_id = p_user),
            'vault', exists (select 1 from public.vaults v where v.user_id = p_user),
            'trade_data', exists (select 1 from public.trade_data d where d.user_id = p_user)),
        'inbox', coalesce((select jsonb_agg(jsonb_build_object('kind', i.kind, 'subject', i.subject, 'at', i.created_at) order by i.created_at desc) from (select * from public.site_inbox where lower(email) = lower(e) order by created_at desc limit 10) i), '[]'::jsonb),
        'mail', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'ok', l.ok, 'at', l.at) order by l.at desc) from (select * from public.site_mail_log where lower(to_email) = lower(e) order by at desc limit 10) l), '[]'::jsonb),
        'events', coalesce((select jsonb_agg(jsonb_build_object('event', a.event, 'at', a.at, 'detail', a.detail) order by a.at desc) from (select * from public.trade_audit where user_id = p_user order by at desc limit 25) a), '[]'::jsonb));
end;
$$;

-- ── Sign-up protection (Supabase Auth → Hooks → "Before user created") ──
-- Refuses throwaway and blocked email domains before the account exists.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d text := split_part(lower(coalesce(event -> 'user' ->> 'email', '')), '@', 2);
begin
    if d <> '' and exists (select 1 from public.site_email_domains x where d = x.domain or d like '%.' || x.domain) then
        return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', 'Please sign up with a permanent email address — temporary inboxes aren’t accepted.'));
    end if;
    return '{}'::jsonb;
end;
$$;


-- ── "Please verify" emails from Admin (kind 'nudge') ─────────
alter table public.site_mail_log drop constraint if exists site_mail_log_kind_check;
alter table public.site_mail_log add constraint site_mail_log_kind_check check (kind in ('notify', 'ack', 'reply', 'welcome', 'recap', 'test', 'nudge'));
create or replace function public.site_admin_mail_prepare(p_token text, p_kind text, p_inbox bigint default null, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    m public.trade_members := public.trade__require(p_token, true);
    t text; nm text;
begin
    if p_kind not in ('test', 'reply', 'welcome', 'nudge') then return jsonb_build_object('ok', false, 'error', 'bad request'); end if;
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
    if p_kind not in ('test', 'reply', 'welcome', 'nudge') then return jsonb_build_object('ok', false); end if;
    insert into public.site_mail_log (kind, to_email, subject, ok, error, inbox_id, actor)
    values (p_kind, left(p_to, 254), left(p_subject, 200), coalesce(p_ok, false), case when p_ok then null else left(coalesce(p_error, 'failed'), 300) end, p_inbox, m.user_id);
    if p_ok and p_inbox is not null then
        update public.site_inbox set replied_at = now(), reply_count = reply_count + 1, handled = true, handled_at = coalesce(handled_at, now()) where id = p_inbox;
    end if;
    perform public.trade__log(m.user_id, 'mail_' || p_kind, jsonb_build_object('to', left(p_to, 254), 'ok', p_ok));
    return jsonb_build_object('ok', true);
end;
$$;
-- ── Grants ───────────────────────────────────────────────────
revoke all on function public.site__valid_keys(text[]) from public;
revoke all on function public.site__verified(uuid) from public, anon, authenticated;
revoke all on function public.site__verify_due(uuid) from public, anon, authenticated;
revoke all on function public.site__verify_deadline(uuid) from public, anon, authenticated;
revoke all on function public.site__blocked_user(uuid, text) from public, anon, authenticated;
revoke all on function public.site__stepup_ok(text) from public, anon, authenticated;
revoke all on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
do $$ begin
    if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
        execute 'grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin';
    end if;
end $$;
grant execute on function public.site__valid_keys(text[]) to anon, authenticated;
grant execute on function public.site_access_mine() to authenticated;
grant execute on function public.site_verify_send_ok() to authenticated;
grant execute on function public.site_verify_attempt() to authenticated;
grant execute on function public.site_verify_mark(bigint, text) to authenticated;
revoke all on function public.site_access_mine() from public, anon;
revoke all on function public.site_verify_send_ok() from public, anon;
revoke all on function public.site_verify_attempt() from public, anon;
revoke all on function public.site_verify_mark(bigint, text) from public, anon;
do $$ declare f text; begin
    foreach f in array array['site_admin_stepup(text,text)', 'site_admin_verify_pair(text,text)', 'site_admin_trust(text)', 'site_admin_set_verify(text,text,integer)',
        'site_admin_set_feature(text,text,text)', 'site_admin_domain(text,text,boolean)', 'site_admin_set_access_v2(text,uuid,text[],text[],text)',
        'site_admin_bulk_access(text,uuid[],text[],text[])', 'site_admin_delete_users(text,uuid[],text,text)', 'site_admin_users(text,text,text,integer,integer)',
        'site_admin_user_detail(text,uuid)'] loop
        execute format('revoke all on function public.%s from public, anon', f);
        execute format('grant execute on function public.%s to authenticated', f);
    end loop;
end $$;
