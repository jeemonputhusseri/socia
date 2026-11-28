-- Socia's tables in the shared JP Labs Supabase project.
-- Run once in Supabase: SQL Editor > New query > paste this file > Run.
--
-- Everything lives in its own "socia" schema (Life Orbit will get its own later).
-- Only the server (the secret key, role service_role) can read or write these tables:
-- row-level security is on and there are no policies yet, so the public
-- publishable/anon key sees nothing. Policies for signed-in users come with login.

create schema if not exists socia;

-- One row per Instagram post, refreshed by the morning pull.
create table if not exists socia.ig_media (
  id            text primary key,          -- Instagram media id
  posted_at     timestamptz not null,
  media_type    text,                      -- VIDEO, IMAGE, CAROUSEL_ALBUM
  product_type  text,                      -- REELS, FEED
  permalink     text,
  caption       text,
  first_line    text,                      -- used to match the post to its Socia package
  views         integer,
  reach         integer,
  likes         integer,
  comments      integer,
  shares        integer,
  saves         integer,
  insights_at   timestamptz,               -- when the numbers above were fetched
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists ig_media_posted_at on socia.ig_media (posted_at desc);

-- One row per day for the whole account.
create table if not exists socia.ig_account_daily (
  day         date primary key,           -- IST date
  followers   integer,
  reach       integer,
  views       integer,
  updated_at  timestamptz not null default now()
);

-- Server-only secrets that the server itself renews (the Instagram token, every month).
create table if not exists socia.secrets (
  name        text primary key,
  value       text not null,
  expires_at  timestamptz,
  updated_at  timestamptz not null default now()
);

-- A line per pull, so Settings can show "last pull" and any error.
create table if not exists socia.pull_runs (
  id           bigint generated always as identity primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  ok           boolean,
  media_count  integer,
  error        text
);

alter table socia.ig_media         enable row level security;
alter table socia.ig_account_daily enable row level security;
alter table socia.secrets          enable row level security;
alter table socia.pull_runs        enable row level security;

-- The server's role gets full access; nobody else gets any.
grant usage on schema socia to service_role;
grant all on all tables in schema socia to service_role;
grant all on all sequences in schema socia to service_role;
alter default privileges in schema socia grant all on tables to service_role;
alter default privileges in schema socia grant all on sequences to service_role;
