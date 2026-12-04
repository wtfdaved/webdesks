-- WebDesks Vault: end-to-end encrypted storage for Circle (/circle/, the
-- life CRM and journal) and Cut (/cut/, the video editor's project files).
--
-- The server only ever stores ciphertext. Each member's browser derives a
-- key-encryption key from their vault password with Argon2id, unwraps a
-- random 256-bit data key, and encrypts every record with AES-256-GCM before
-- it is sent (see secure/vault.js).
--
--   public.vaults       one row per member: salts + wrapped data keys
--                       (password and recovery code). Useless without them.
--   public.vault_items  encrypted records: "v1.<iv>.<ciphertext>" plus only
--                       what sync needs (app, updated_ms, deleted).
--
-- Row-level security: a signed-in member reaches only their own rows, and a
-- member who has turned on two-step verification (TOTP) must also have
-- passed it in this session (JWT aal = aal2) — a stolen password alone
-- can't even download the ciphertext. Safe to run twice.

-- ── Two-step check used by the policies ───────────────────────
-- True when the current session is aal2, or when the member has no verified
-- second factor. SECURITY DEFINER so it can read auth.mfa_factors.
create or replace function public.vault_mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
        or not exists (
            select 1 from auth.mfa_factors f
            where f.user_id = (select auth.uid()) and f.status = 'verified'
        );
$$;
revoke all on function public.vault_mfa_ok() from public, anon;
grant execute on function public.vault_mfa_ok() to authenticated;

-- ── Vault headers ──────────────────────────────────────────────
create table if not exists public.vaults (
    user_id     uuid primary key references auth.users (id) on delete cascade,
    header      jsonb not null,
    updated_ms  bigint not null default 0,
    updated_at  timestamptz not null default now(),
    constraint vaults_header_shape check (jsonb_typeof(header) = 'object' and header ? 'pw' and header ? 'rc' and header ? 'kid'),
    constraint vaults_header_size check (pg_column_size(header) <= 16384)
);

alter table public.vaults enable row level security;

drop policy if exists "Vaults: own" on public.vaults;
create policy "Vaults: own" on public.vaults
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "Vaults: two-step when on" on public.vaults;
create policy "Vaults: two-step when on" on public.vaults
    as restrictive for all to authenticated
    using ((select public.vault_mfa_ok()))
    with check ((select public.vault_mfa_ok()));

drop trigger if exists vaults_touch on public.vaults;
create trigger vaults_touch before update on public.vaults
    for each row execute function public.touch_updated_at();

revoke all on public.vaults from anon;
grant select, insert, update, delete on public.vaults to authenticated;

-- ── Encrypted records ─────────────────────────────────────────
create table if not exists public.vault_items (
    id          uuid primary key,
    user_id     uuid not null references auth.users (id) on delete cascade,
    app         text not null,
    blob        text,
    updated_ms  bigint not null default 0,
    deleted     boolean not null default false,
    updated_at  timestamptz not null default now(),
    constraint vault_items_app check (app in ('circle', 'cut')),
    -- Only ciphertext in the expected envelope; tombstones carry none.
    constraint vault_items_blob check (
        (deleted and blob is null)
        or (not deleted and blob is not null and blob ~ '^v1\.[A-Za-z0-9+/=]{16}\.[A-Za-z0-9+/=]+$' and char_length(blob) <= 6000000)
    )
);

create index if not exists vault_items_sync_idx on public.vault_items (user_id, updated_ms);

alter table public.vault_items enable row level security;

drop policy if exists "Vault items: own" on public.vault_items;
create policy "Vault items: own" on public.vault_items
    for all to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "Vault items: two-step when on" on public.vault_items;
create policy "Vault items: two-step when on" on public.vault_items
    as restrictive for all to authenticated
    using ((select public.vault_mfa_ok()))
    with check ((select public.vault_mfa_ok()));

drop trigger if exists vault_items_touch on public.vault_items;
create trigger vault_items_touch before update on public.vault_items
    for each row execute function public.touch_updated_at();

revoke all on public.vault_items from anon;
grant select, insert, update, delete on public.vault_items to authenticated;
