-- Socia sync: your posts and settings in Supabase, so the phone and the laptop share them.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
--
-- Each row belongs to the signed-in user and row-level security lets only that user read or
-- write it. The app keeps working offline from its own copy; these tables are where devices meet.
-- Conflicts are settled per post: the newest edit (by updated_at) wins.

create table if not exists socia.posts (
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id                 text not null,
  data               jsonb not null,             -- the post exactly as the app stores it
  updated_at         timestamptz not null,       -- when it was last edited, on the device
  deleted_at         timestamptz,
  server_updated_at  timestamptz not null default now(),  -- when the server last took a change
  primary key (user_id, id)
);
create index if not exists posts_pull on socia.posts (user_id, server_updated_at);

create table if not exists socia.settings (
  user_id            uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data               jsonb not null,
  updated_at         timestamptz not null,
  server_updated_at  timestamptz not null default now()
);

-- Stamp every change with the server's clock, so "what changed since my last pull" is reliable
-- even when a device's own clock is off.
create or replace function socia.touch() returns trigger language plpgsql as $$
begin
  new.server_updated_at := now();
  return new;
end $$;

drop trigger if exists posts_touch on socia.posts;
create trigger posts_touch before insert or update on socia.posts for each row execute function socia.touch();
drop trigger if exists settings_touch on socia.settings;
create trigger settings_touch before insert or update on socia.settings for each row execute function socia.touch();

alter table socia.posts    enable row level security;
alter table socia.settings enable row level security;

drop policy if exists "own posts" on socia.posts;
create policy "own posts" on socia.posts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own settings" on socia.settings;
create policy "own settings" on socia.settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Push a batch of posts; a row only replaces the stored one when it is newer. Runs as the caller,
-- so row-level security still applies.
create or replace function socia.push_posts(rows jsonb) returns integer
language sql security invoker set search_path = '' as $$
  with input as (
    select r->>'id' as id, r->'data' as data, (r->>'updated_at')::timestamptz as updated_at,
           nullif(r->>'deleted_at', '')::timestamptz as deleted_at
    from jsonb_array_elements(rows) as r
  ), changed as (
    insert into socia.posts (user_id, id, data, updated_at, deleted_at)
    select auth.uid(), id, data, updated_at, deleted_at from input
    on conflict (user_id, id) do update
      set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
      where socia.posts.updated_at < excluded.updated_at
    returning 1
  )
  select count(*)::integer from changed;
$$;

create or replace function socia.push_settings(data jsonb, updated_at timestamptz) returns boolean
language sql security invoker set search_path = '' as $$
  with changed as (
    insert into socia.settings (user_id, data, updated_at)
    values (auth.uid(), push_settings.data, push_settings.updated_at)
    on conflict (user_id) do update
      set data = excluded.data, updated_at = excluded.updated_at
      where socia.settings.updated_at < excluded.updated_at
    returning 1
  )
  select exists (select 1 from changed);
$$;

-- Signed-in users reach only their own rows (policies above). The anon role gets nothing.
grant usage on schema socia to authenticated;
grant select, insert, update, delete on socia.posts, socia.settings to authenticated;
grant execute on function socia.push_posts(jsonb), socia.push_settings(jsonb, timestamptz) to authenticated;
grant all on socia.posts, socia.settings to service_role;
