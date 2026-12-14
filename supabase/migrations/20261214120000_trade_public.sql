-- ═══════════════════════════════════════════════════════════════
-- WebDesks Trade opens to the public.
--
--   • Anyone (no account) can open the terminal's basic panels: live price,
--     chart, window clock, the model's odds, contracts, order book, depth,
--     tape, signals and window history. Those need no database at all.
--   • Signed-in WebDesks accounts get everything else (best position, ticket,
--     journal, alerts, labs, recap email…), saved to their account through the
--     functions below. No access code, no trade_members row and no two-step
--     step-up are needed any more.
--   • The owner's admin area (/trade/admin/) is unchanged: it still needs the
--     owner's unlocked session (two-step + access code).
--   • The site-wide mode for 'trade' (Admin → Safety) is now the public switch:
--       everyone → open to the public (default)
--       invite   → guests keep the basic panels; member tools only for
--                  accounts marked as invited
--       off      → Trade is paused for everyone but the owner
--   • Per-person blocks and bans still apply to signed-in accounts.
--
-- Safe to run twice.
-- ═══════════════════════════════════════════════════════════════

-- Open it now: drop any invite-only / off mode set while it was private.
delete from public.site_features where feature = 'trade';

-- ── Saved data, keyed by account (no membership needed) ──────
create table if not exists public.trade_user_data (
    user_id     uuid primary key references auth.users (id) on delete cascade,
    data        jsonb not null default '{}'::jsonb,
    updated_at  timestamptz not null default now(),
    constraint trade_user_data_object check (jsonb_typeof(data) = 'object'),
    constraint trade_user_data_size check (pg_column_size(data) <= 1048576)
);
alter table public.trade_user_data enable row level security;
-- No policies and no grants: only the functions below get in.
revoke all on public.trade_user_data from public, anon, authenticated;

-- Carry over what existing members saved under the old, code-gated store.
insert into public.trade_user_data (user_id, data, updated_at)
    select d.user_id, d.data, d.updated_at from public.trade_data d
    on conflict (user_id) do nothing;

-- ── Status: callable by anyone (guests too) ──────────────────
-- → { mode, signed_in, member_tools, blocked, owner }
create or replace function public.trade_open_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    md text := coalesce((select f.mode from public.site_features f where f.feature = 'trade'), 'everyone');
    own boolean := false;
    blk boolean := false;
begin
    if uid is not null then
        own := exists (select 1 from public.trade_members t where t.user_id = uid and t.role = 'owner');
        blk := not own and public.site__blocked_user(uid, 'trade');
    end if;
    return jsonb_build_object(
        'mode', md,
        'signed_in', uid is not null,
        'owner', own,
        'blocked', blk,
        -- Paused for everyone but the owner when the switch is off.
        'paused', md = 'off' and not own,
        'member_tools', uid is not null and not blk
    );
end;
$$;

-- Internal: the caller, allowed to use the member tools.
create or replace function public.trade__open_user()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
    if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
    if public.site__blocked_user(uid, 'trade') then raise exception 'Trade isn’t available on your account.' using errcode = '42501'; end if;
    return uid;
end;
$$;

create or replace function public.trade_my_data()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.trade__open_user();
begin
    return coalesce((select data from public.trade_user_data where user_id = uid), '{}'::jsonb);
end;
$$;

create or replace function public.trade_my_data_put(p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.trade__open_user();
begin
    if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'bad data' using errcode = '22023'; end if;
    insert into public.trade_user_data (user_id, data, updated_at) values (uid, p_data, now())
        on conflict (user_id) do update set data = excluded.data, updated_at = now();
end;
$$;

-- ── Email yourself the day's recap (5 a day), account only ───
create or replace function public.trade_open_mail_prepare()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.trade__open_user(); t text;
begin
    if (select count(*) from public.site_mail_log where actor = uid and kind = 'recap' and at > now() - interval '1 day') >= 5 then
        return jsonb_build_object('ok', false, 'error', 'You’ve emailed yourself 5 recaps today — that’s the daily limit.');
    end if;
    select email into t from auth.users where id = uid;
    if t is null then return jsonb_build_object('ok', false, 'error', 'Your account has no email address.'); end if;
    return jsonb_build_object('ok', true, 'to', t);
end;
$$;

create or replace function public.trade_open_mail_done(p_subject text, p_ok boolean, p_error text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.trade__open_user(); t text;
begin
    select email into t from auth.users where id = uid;
    insert into public.site_mail_log (kind, to_email, subject, ok, error, actor)
    values ('recap', coalesce(t, '?'), left(coalesce(p_subject, ''), 200), coalesce(p_ok, false), case when p_ok then null else left(coalesce(p_error, 'failed'), 300) end, uid);
    return jsonb_build_object('ok', true);
end;
$$;

-- ── Grants ───────────────────────────────────────────────────
revoke all on function public.trade__open_user() from public, anon, authenticated;
revoke all on function public.trade_open_status() from public;
revoke all on function public.trade_my_data() from public, anon;
revoke all on function public.trade_my_data_put(jsonb) from public, anon;
revoke all on function public.trade_open_mail_prepare() from public, anon;
revoke all on function public.trade_open_mail_done(text, boolean, text) from public, anon;
grant execute on function public.trade_open_status() to anon, authenticated;
grant execute on function public.trade_my_data(), public.trade_my_data_put(jsonb),
    public.trade_open_mail_prepare(), public.trade_open_mail_done(text, boolean, text) to authenticated;
