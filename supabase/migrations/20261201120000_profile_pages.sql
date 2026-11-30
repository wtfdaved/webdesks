-- Profile pages (v0.38): customizable, link-in-bio style /u/<username>.
-- Safe to run twice.
--
-- Members design their page from a fixed menu of options — colours, fonts,
-- patterns, header and avatar styles, links and widgets — stored in
-- profiles.page. There is deliberately no free-form HTML or CSS: every value
-- is validated here (the browser writes this row directly with the anon key,
-- so the database is the line that matters) and again when the page renders.
--
-- page = {
--   v, theme: { preset, bg, card, text, accent, accent2, font, pattern, header, header_size,
--               avatar_shape, avatar_frame, buttons, cards, align },
--   avatar_url, header_url,              -- only files in the member's own profile-media folder
--   tagline, bio, mood, mood_emoji, location, pronouns,
--   links:   [{ id, title, url, emoji }]                  -- http(s) or mailto only, ≤ 24
--   widgets: [{ id, type, title, text, provider, kind, eid, users }]   -- ≤ 12
-- }

alter table public.profiles add column if not exists page jsonb not null default '{}'::jsonb;

do $$ begin
    alter table public.profiles add constraint profiles_page_object
        check (jsonb_typeof(page) = 'object' and pg_column_size(page) <= 32768);
exception when duplicate_object then null; end $$;

-- ── Validation ──────────────────────────────────────────────────────────
create or replace function public.profile_page_check(p jsonb, uid uuid)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
    t jsonb := coalesce(p -> 'theme', '{}'::jsonb);
    k text;
    v text;
    item jsonb;
    u jsonb;
    img text := '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/' || uid::text || '/[A-Za-z0-9._-]{1,80}$';
    link_re text := '^(https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:]<>"''`\\]*)?|mailto:[^[:space:]<>"''`\\@/]+@[A-Za-z0-9.-]+)$';
    allowed jsonb := '{
        "preset": ["custom","sunset","myspace","y2k","midnight","matcha","terminal","ocean","paper","bubblegum"],
        "font": ["inter","barlow","comic","pixel","serif","mono","script","hand"],
        "pattern": ["none","dots","grid","stars","checker","stripes","hearts","glitter","waves"],
        "header": ["sunset","gradient","solid","image","none"],
        "header_size": ["sm","md","lg"],
        "avatar_shape": ["circle","rounded","square","hexagon","star","blob"],
        "avatar_frame": ["none","ring","glow","polaroid","double"],
        "buttons": ["pill","rounded","square","outline","retro","glass"],
        "cards": ["solid","glass","outline","retro"],
        "align": ["center","left"]
    }'::jsonb;
begin
    if jsonb_typeof(p) <> 'object' then raise exception 'page must be an object' using errcode = '23514'; end if;
    if jsonb_typeof(t) <> 'object' then raise exception 'theme must be an object' using errcode = '23514'; end if;

    -- Theme: colours are #rrggbb; everything else comes from a fixed list.
    for k, v in select key, value #>> '{}' from jsonb_each(t) loop
        if k in ('bg', 'card', 'text', 'accent', 'accent2') then
            if v !~ '^#[0-9a-fA-F]{6}$' then raise exception 'theme.% must be a #rrggbb colour', k using errcode = '23514'; end if;
        elsif allowed ? k then
            if not (allowed -> k) ? v then raise exception 'theme.% has an unknown value', k using errcode = '23514'; end if;
        else
            raise exception 'unknown theme setting %', k using errcode = '23514';
        end if;
    end loop;

    -- Images: only the member's own uploads.
    if p ? 'avatar_url' and p ->> 'avatar_url' <> '' and p ->> 'avatar_url' !~ img then raise exception 'avatar_url must be your own upload' using errcode = '23514'; end if;
    if p ? 'header_url' and p ->> 'header_url' <> '' and p ->> 'header_url' !~ img then raise exception 'header_url must be your own upload' using errcode = '23514'; end if;

    -- Text fields.
    if char_length(coalesce(p ->> 'tagline', '')) > 80 or char_length(coalesce(p ->> 'bio', '')) > 500
       or char_length(coalesce(p ->> 'mood', '')) > 40 or char_length(coalesce(p ->> 'mood_emoji', '')) > 8
       or char_length(coalesce(p ->> 'location', '')) > 40 or char_length(coalesce(p ->> 'pronouns', '')) > 20 then
        raise exception 'a profile text field is too long' using errcode = '23514';
    end if;

    -- Links.
    if p ? 'links' then
        if jsonb_typeof(p -> 'links') <> 'array' or jsonb_array_length(p -> 'links') > 24 then raise exception 'up to 24 links' using errcode = '23514'; end if;
        for item in select value from jsonb_array_elements(p -> 'links') loop
            if jsonb_typeof(item) <> 'object'
               or coalesce(item ->> 'id', '') !~ '^[a-z0-9-]{1,24}$'
               or char_length(coalesce(item ->> 'title', '')) not between 1 and 60
               or char_length(coalesce(item ->> 'url', '')) > 500
               or coalesce(item ->> 'url', '') !~ link_re
               or char_length(coalesce(item ->> 'emoji', '')) > 8 then
                raise exception 'invalid link (use a title and an http(s):// or mailto: address)' using errcode = '23514';
            end if;
        end loop;
    end if;

    -- Widgets.
    if p ? 'widgets' then
        if jsonb_typeof(p -> 'widgets') <> 'array' or jsonb_array_length(p -> 'widgets') > 12 then raise exception 'up to 12 widgets' using errcode = '23514'; end if;
        for item in select value from jsonb_array_elements(p -> 'widgets') loop
            if jsonb_typeof(item) <> 'object'
               or coalesce(item ->> 'id', '') !~ '^[a-z0-9-]{1,24}$'
               or coalesce(item ->> 'type', '') not in ('links', 'about', 'fitness', 'focus', 'badges', 'sounds', 'embed', 'top8', 'note')
               or char_length(coalesce(item ->> 'title', '')) > 40
               or char_length(coalesce(item ->> 'text', '')) > 600 then
                raise exception 'invalid widget' using errcode = '23514';
            end if;
            if item ->> 'type' = 'embed' and not (
                   (item ->> 'provider' = 'spotify' and item ->> 'kind' in ('track', 'album', 'playlist', 'episode', 'show', 'artist') and coalesce(item ->> 'eid', '') ~ '^[A-Za-z0-9]{22}$')
                or (item ->> 'provider' = 'youtube' and coalesce(item ->> 'kind', 'video') = 'video' and coalesce(item ->> 'eid', '') ~ '^[A-Za-z0-9_-]{11}$')) then
                raise exception 'embeds must be a Spotify or YouTube link' using errcode = '23514';
            end if;
            if item ? 'users' then
                if jsonb_typeof(item -> 'users') <> 'array' or jsonb_array_length(item -> 'users') > 8 then raise exception 'Top 8 holds up to 8 people' using errcode = '23514'; end if;
                for u in select value from jsonb_array_elements(item -> 'users') loop
                    if (u #>> '{}') !~ '^[a-z0-9_]{3,24}$' then raise exception 'Top 8 entries must be WebDesks usernames' using errcode = '23514'; end if;
                end loop;
            end if;
        end loop;
    end if;
end;
$$;

create or replace function public.profiles_validate_page()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if tg_op = 'INSERT' or new.page is distinct from old.page then
        perform public.profile_page_check(new.page, new.id);
    end if;
    return new;
end;
$$;

drop trigger if exists profiles_validate_page on public.profiles;
create trigger profiles_validate_page before insert or update on public.profiles
    for each row execute function public.profiles_validate_page();

-- ── Public read: include the page design ────────────────────────────────
create or replace function public.get_public_desk(p_username text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select jsonb_build_object(
        'username', p.username,
        'display_name', p.display_name,
        'avatar_emoji', p.avatar_emoji,
        'stats', p.public_stats,
        'page', p.page,
        'updated_at', p.public_updated_at,
        'member_since', p.created_at
    )
    from public.profiles p
    where p.username = lower(p_username) and p.is_public
    limit 1;
$$;

revoke all on function public.get_public_desk(text) from public;
grant execute on function public.get_public_desk(text) to anon, authenticated;

-- ── Uploads: avatar and header images ───────────────────────────────────
-- Public-read bucket; 2 MB; raster images only (no SVG — it can carry script).
-- Members can only write, replace or delete files in their own folder
-- (<user id>/...). There is no listing of other people's folders.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-media', 'profile-media', true, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

drop policy if exists "Profile media: read own folder" on storage.objects;
create policy "Profile media: read own folder" on storage.objects
    for select to authenticated using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Profile media: upload to own folder" on storage.objects;
create policy "Profile media: upload to own folder" on storage.objects
    for insert to authenticated with check (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Profile media: update own files" on storage.objects;
create policy "Profile media: update own files" on storage.objects
    for update to authenticated using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Profile media: delete own files" on storage.objects;
create policy "Profile media: delete own files" on storage.objects
    for delete to authenticated using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
