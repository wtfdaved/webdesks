-- WebDesks Fitness (fitness.webdesks.app and webdesks.app/fitness/).
--
-- One row per user holding their whole fitness log as JSON:
--   { "profile": { ..., "t": <epoch ms> },
--     "items":   { "<id>": { "kind": "workout|meal|task|weight|sleep|water|steps|body", ..., "t": <epoch ms>, "del"?: true } } }
-- Every item carries `t`, so two devices merge per item (newest wins) and
-- deletions travel as tombstones. `version` gives optimistic concurrency, the
-- same way public.desks does.
--
-- The browser writes with the public anon key; row-level security only lets a
-- signed-in user reach their own row. Accounts are the normal WebDesks
-- accounts (auth.users), so deleting an account removes this row too.
-- Safe to run twice.

create table if not exists public.fitness_data (
    user_id     uuid primary key references auth.users (id) on delete cascade,
    data        jsonb not null default '{"items": {}}'::jsonb,
    version     bigint not null default 1,
    updated_at  timestamptz not null default now(),
    constraint fitness_data_is_object check (jsonb_typeof(data) = 'object'),
    -- About 5 MB, the same ceiling as a Desk.
    constraint fitness_data_size check (pg_column_size(data) <= 5242880)
);

alter table public.fitness_data enable row level security;

drop policy if exists "Fitness: read own" on public.fitness_data;
create policy "Fitness: read own" on public.fitness_data
    for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Fitness: insert own" on public.fitness_data;
create policy "Fitness: insert own" on public.fitness_data
    for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Fitness: update own" on public.fitness_data;
create policy "Fitness: update own" on public.fitness_data
    for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Fitness: delete own" on public.fitness_data;
create policy "Fitness: delete own" on public.fitness_data
    for delete to authenticated using ((select auth.uid()) = user_id);

drop trigger if exists fitness_data_touch on public.fitness_data;
create trigger fitness_data_touch before update on public.fitness_data
    for each row execute function public.touch_updated_at();

revoke all on public.fitness_data from anon;
grant select, insert, update, delete on public.fitness_data to authenticated;
