-- Socia notifications: one row per device that has turned notifications on.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
--
-- The app saves its own device's subscription (row-level security: your rows only).
-- The server (secret key) reads them to send the 6:15am, Sunday and evening reminders,
-- and removes a subscription when the browser says it has expired.

create table if not exists socia.push_subscriptions (
  endpoint     text primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  keys         jsonb not null,           -- { p256dh, auth } from the browser
  device       text,                     -- a short label, e.g. "Android · Brave"
  created_at   timestamptz not null default now(),
  last_ok_at   timestamptz
);

alter table socia.push_subscriptions enable row level security;

drop policy if exists "own subscriptions" on socia.push_subscriptions;
create policy "own subscriptions" on socia.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on socia.push_subscriptions to authenticated;
grant all on socia.push_subscriptions to service_role;
