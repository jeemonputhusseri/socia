-- Socia 0004: watch time and follows per post (run once in the Supabase SQL editor).
-- Safe to run again. Until it is run, the pull simply leaves these numbers out.
alter table socia.ig_media add column if not exists avg_watch_ms integer;    -- reels: average watch time, milliseconds
alter table socia.ig_media add column if not exists follows integer;         -- people who followed from this post
alter table socia.ig_media add column if not exists profile_visits integer;  -- profile visits from this post
