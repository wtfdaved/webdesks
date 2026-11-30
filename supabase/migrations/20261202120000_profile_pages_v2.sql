-- Profile pages v2 (v0.39): featured / scheduled / icon links, countdown
-- widget, more embeds (SoundCloud, Apple Music, Vimeo), search-engine
-- opt-out, and private insights (page views and link clicks).
-- Run after 20261201120000_profile_pages.sql. Safe to run twice.

-- ── Validation (replaces the v0.38 rules; everything old stays valid) ───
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
    day_re text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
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
        "align": ["center","left"],
        "motion": ["on","off"]
    }'::jsonb;
begin
    if jsonb_typeof(p) <> 'object' then raise exception 'page must be an object' using errcode = '23514'; end if;
    if jsonb_typeof(t) <> 'object' then raise exception 'theme must be an object' using errcode = '23514'; end if;

    for k, v in select key, value #>> '{}' from jsonb_each(t) loop
        if k in ('bg', 'card', 'text', 'accent', 'accent2') then
            if v !~ '^#[0-9a-fA-F]{6}$' then raise exception 'theme.% must be a #rrggbb colour', k using errcode = '23514'; end if;
        elsif allowed ? k then
            if not (allowed -> k) ? v then raise exception 'theme.% has an unknown value', k using errcode = '23514'; end if;
        else
            raise exception 'unknown theme setting %', k using errcode = '23514';
        end if;
    end loop;

    if p ? 'avatar_url' and p ->> 'avatar_url' <> '' and p ->> 'avatar_url' !~ img then raise exception 'avatar_url must be your own upload' using errcode = '23514'; end if;
    if p ? 'header_url' and p ->> 'header_url' <> '' and p ->> 'header_url' !~ img then raise exception 'header_url must be your own upload' using errcode = '23514'; end if;
    if p ? 'noindex' and jsonb_typeof(p -> 'noindex') <> 'boolean' then raise exception 'noindex must be true or false' using errcode = '23514'; end if;

    if char_length(coalesce(p ->> 'tagline', '')) > 80 or char_length(coalesce(p ->> 'bio', '')) > 500
       or char_length(coalesce(p ->> 'mood', '')) > 40 or char_length(coalesce(p ->> 'mood_emoji', '')) > 8
       or char_length(coalesce(p ->> 'location', '')) > 40 or char_length(coalesce(p ->> 'pronouns', '')) > 20 then
        raise exception 'a profile text field is too long' using errcode = '23514';
    end if;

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
            if (item ? 'featured' and jsonb_typeof(item -> 'featured') <> 'boolean')
               or (item ? 'style' and item ->> 'style' not in ('button', 'icon'))
               or (item ? 'from' and coalesce(item ->> 'from', '') !~ day_re)
               or (item ? 'until' and coalesce(item ->> 'until', '') !~ day_re) then
                raise exception 'invalid link options' using errcode = '23514';
            end if;
            begin
                perform (item ->> 'from')::date, (item ->> 'until')::date;
            exception when others then
                raise exception 'link show dates must be real dates' using errcode = '23514';
            end;
        end loop;
    end if;

    if p ? 'widgets' then
        if jsonb_typeof(p -> 'widgets') <> 'array' or jsonb_array_length(p -> 'widgets') > 12 then raise exception 'up to 12 widgets' using errcode = '23514'; end if;
        for item in select value from jsonb_array_elements(p -> 'widgets') loop
            if jsonb_typeof(item) <> 'object'
               or coalesce(item ->> 'id', '') !~ '^[a-z0-9-]{1,24}$'
               or coalesce(item ->> 'type', '') not in ('links', 'about', 'fitness', 'focus', 'badges', 'sounds', 'embed', 'top8', 'note', 'countdown')
               or char_length(coalesce(item ->> 'title', '')) > 40
               or char_length(coalesce(item ->> 'text', '')) > 600 then
                raise exception 'invalid widget' using errcode = '23514';
            end if;
            if item ->> 'type' = 'embed' and not (
                   (item ->> 'provider' = 'spotify' and item ->> 'kind' in ('track', 'album', 'playlist', 'episode', 'show', 'artist') and coalesce(item ->> 'eid', '') ~ '^[A-Za-z0-9]{22}$')
                or (item ->> 'provider' = 'youtube' and coalesce(item ->> 'kind', 'video') = 'video' and coalesce(item ->> 'eid', '') ~ '^[A-Za-z0-9_-]{11}$')
                or (item ->> 'provider' = 'soundcloud' and item ->> 'kind' in ('track', 'set') and coalesce(item ->> 'eid', '') ~ '^[a-z0-9_-]{1,60}/(sets/)?[a-z0-9_-]{1,120}$')
                or (item ->> 'provider' = 'applemusic' and item ->> 'kind' in ('album', 'playlist') and coalesce(item ->> 'eid', '') ~ '^[a-z]{2}/(album|playlist)/[a-z0-9-]{1,100}/([0-9]{1,15}|pl\.[A-Za-z0-9-]{8,60})$')
                or (item ->> 'provider' = 'vimeo' and coalesce(item ->> 'kind', 'video') = 'video' and coalesce(item ->> 'eid', '') ~ '^[0-9]{6,12}$')) then
                raise exception 'embeds must be a Spotify, YouTube, SoundCloud, Apple Music or Vimeo link' using errcode = '23514';
            end if;
            if item ->> 'type' = 'countdown' and coalesce(item ->> 'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]{1,3})?)?Z$' then
                raise exception 'a countdown needs a date and time' using errcode = '23514';
            end if;
            if item ->> 'type' = 'countdown' then
                begin
                    perform (item ->> 'date')::timestamptz;
                exception when others then
                    raise exception 'a countdown needs a real date and time' using errcode = '23514';
                end;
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

-- ── Insights: daily views and link clicks, readable only by the owner ───
-- link_id '' is a page view; any other value is a click on that link.
-- No visitor identifiers, IPs or user agents are stored. Kept 90 days.
create table if not exists public.profile_stats_daily (
    profile_id  uuid not null references public.profiles (id) on delete cascade,
    day         date not null default current_date,
    link_id     text not null default '' check (link_id = '' or link_id ~ '^[a-z0-9-]{1,24}$'),
    views       integer not null default 0,
    clicks      integer not null default 0,
    primary key (profile_id, day, link_id)
);

alter table public.profile_stats_daily enable row level security;

drop policy if exists "Profile stats: read own" on public.profile_stats_daily;
create policy "Profile stats: read own" on public.profile_stats_daily
    for select to authenticated using ((select auth.uid()) = profile_id);

revoke all on public.profile_stats_daily from anon, authenticated;
grant select on public.profile_stats_daily to authenticated;

-- A page was viewed (called by the server that renders /u/<name>).
create or replace function public.log_profile_view(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare pid uuid;
begin
    select id into pid from public.profiles where username = lower(p_username) and is_public;
    if pid is null then return; end if;
    insert into public.profile_stats_daily as s (profile_id, day, link_id, views)
    values (pid, current_date, '', 1)
    on conflict (profile_id, day, link_id) do update set views = least(s.views + 1, 2000000000);
    delete from public.profile_stats_daily where profile_id = pid and day < current_date - 90;
end;
$$;

-- A link was clicked: counts it and returns where to send the visitor.
-- Only answers for public pages, existing links and links inside their
-- show-from / show-until dates, so it can't be used as an open redirect.
create or replace function public.profile_link_target(p_username text, p_link text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    pid uuid;
    lnk jsonb;
begin
    if p_link !~ '^[a-z0-9-]{1,24}$' then return null; end if;
    select id, (select l from jsonb_array_elements(page -> 'links') l where l ->> 'id' = p_link limit 1)
      into pid, lnk
      from public.profiles where username = lower(p_username) and is_public;
    if pid is null or lnk is null then return null; end if;
    if (lnk ? 'from' and (lnk ->> 'from')::date > current_date) or (lnk ? 'until' and (lnk ->> 'until')::date < current_date) then return null; end if;
    insert into public.profile_stats_daily as s (profile_id, day, link_id, clicks)
    values (pid, current_date, p_link, 1)
    on conflict (profile_id, day, link_id) do update set clicks = least(s.clicks + 1, 2000000000);
    return lnk ->> 'url';
end;
$$;

revoke all on function public.log_profile_view(text) from public;
revoke all on function public.profile_link_target(text, text) from public;
grant execute on function public.log_profile_view(text) to anon, authenticated;
grant execute on function public.profile_link_target(text, text) to anon, authenticated;

-- ── Public read: flag that click tracking is available ──────────────────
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
        'insights', true,
        'updated_at', p.public_updated_at,
        'member_since', p.created_at
    )
    from public.profiles p
    where p.username = lower(p_username) and p.is_public
    limit 1;
$$;

revoke all on function public.get_public_desk(text) from public;
grant execute on function public.get_public_desk(text) to anon, authenticated;
