-- Socia 0006: ideas, to-dos and skipped comments, one row each, so two devices never overwrite
-- each other's. Run once in Supabase: SQL Editor > New query > paste this file > Run.
-- Safe to run again. It only adds: the old copy inside socia.settings is not touched.

create table if not exists socia.items (
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id                 text not null,              -- "idea:…", "todo:…" or "skip:…"
  kind               text not null,              -- idea, todo or skip
  data               jsonb not null,             -- the item exactly as the app stores it
  updated_at         timestamptz not null,       -- when it was last edited, on the device
  deleted_at         timestamptz,
  server_updated_at  timestamptz not null default now(),  -- when the server last took a change
  primary key (user_id, id)
);
create index if not exists items_pull on socia.items (user_id, server_updated_at);

drop trigger if exists items_touch on socia.items;
create trigger items_touch before insert or update on socia.items for each row execute function socia.touch();

alter table socia.items enable row level security;
drop policy if exists "own items" on socia.items;
create policy "own items" on socia.items for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Push a batch of items; a row only replaces the stored one when it is newer (as push_posts does).
create or replace function socia.push_items(rows jsonb) returns integer
language sql security invoker set search_path = '' as $$
  with input as (
    select r->>'id' as id, r->>'kind' as kind, r->'data' as data, (r->>'updated_at')::timestamptz as updated_at,
           nullif(r->>'deleted_at', '')::timestamptz as deleted_at
    from jsonb_array_elements(rows) as r
  ), changed as (
    insert into socia.items (user_id, id, kind, data, updated_at, deleted_at)
    select auth.uid(), id, kind, data, updated_at, deleted_at from input
    on conflict (user_id, id) do update
      set data = excluded.data, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
      where socia.items.updated_at < excluded.updated_at
    returning 1
  )
  select count(*)::integer from changed;
$$;

grant select, insert, update, delete on socia.items to authenticated;
grant execute on function socia.push_items(jsonb) to authenticated;
grant all on socia.items to service_role;

-- Let the app see the new table and function at once.
notify pgrst, 'reload schema';
