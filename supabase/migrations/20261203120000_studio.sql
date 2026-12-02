-- WebDesks Studio (webdesks.app/studio/): cloud save for designs.
--
-- Each design's full JSON lives in the private `studio` storage bucket at
-- <user id>/<design id>.json (plus <user id>/brand.json for the brand kit).
-- public.studio_designs is a small index so the home screen can list a
-- member's designs (title, size, thumbnail) without downloading them.
-- Newest copy wins (`updated_ms`, epoch ms set by the browser); deletions
-- are kept as `deleted = true` so other devices drop their copy too.
--
-- The browser writes with the public anon key; row-level security and the
-- storage policies only let a signed-in member reach their own rows and
-- their own folder. Accounts are the normal WebDesks accounts (auth.users),
-- so deleting an account removes the rows. Safe to run twice.

create table if not exists public.studio_designs (
    id          uuid primary key,
    user_id     uuid not null references auth.users (id) on delete cascade,
    title       text not null default 'Untitled design',
    kind        text not null default 'design',
    width       integer not null default 1080,
    height      integer not null default 1080,
    pages       integer not null default 1,
    bytes       integer not null default 0,
    thumb       text,
    updated_ms  bigint not null default 0,
    deleted     boolean not null default false,
    updated_at  timestamptz not null default now(),
    constraint studio_designs_title_len check (char_length(title) <= 200),
    constraint studio_designs_kind check (kind in ('design', 'video')),
    constraint studio_designs_size check (width between 1 and 20000 and height between 1 and 20000),
    -- Thumbnails are small JPEG data URLs.
    constraint studio_designs_thumb check (thumb is null or (char_length(thumb) <= 120000 and thumb like 'data:image/%'))
);

create index if not exists studio_designs_user_idx on public.studio_designs (user_id, updated_ms desc);

alter table public.studio_designs enable row level security;

drop policy if exists "Studio: read own" on public.studio_designs;
create policy "Studio: read own" on public.studio_designs
    for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Studio: insert own" on public.studio_designs;
create policy "Studio: insert own" on public.studio_designs
    for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Studio: update own" on public.studio_designs;
create policy "Studio: update own" on public.studio_designs
    for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Studio: delete own" on public.studio_designs;
create policy "Studio: delete own" on public.studio_designs
    for delete to authenticated using ((select auth.uid()) = user_id);

drop trigger if exists studio_designs_touch on public.studio_designs;
create trigger studio_designs_touch before update on public.studio_designs
    for each row execute function public.touch_updated_at();

revoke all on public.studio_designs from anon;
grant select, insert, update, delete on public.studio_designs to authenticated;

-- Private bucket: design JSON (images inside are data URLs), up to 50 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio', 'studio', false, 52428800, array['application/json'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Studio files: read own folder" on storage.objects;
create policy "Studio files: read own folder" on storage.objects
    for select to authenticated using (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Studio files: upload to own folder" on storage.objects;
create policy "Studio files: upload to own folder" on storage.objects
    for insert to authenticated with check (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Studio files: update own files" on storage.objects;
create policy "Studio files: update own files" on storage.objects
    for update to authenticated using (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Studio files: delete own files" on storage.objects;
create policy "Studio files: delete own files" on storage.objects
    for delete to authenticated using (bucket_id = 'studio' and (storage.foldername(name))[1] = (select auth.uid())::text);
