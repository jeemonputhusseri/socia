-- Socia 0005: story numbers (run once in the Supabase SQL editor). Safe to run again.
-- Stories are stored in ig_media with product_type 'STORY'. Until this runs, the pull saves
-- their views, reach and shares and leaves these out.
alter table socia.ig_media add column if not exists replies        integer;  -- story replies
alter table socia.ig_media add column if not exists taps_forward   integer;  -- tapped to the next story
alter table socia.ig_media add column if not exists taps_back      integer;  -- tapped back to see it again
alter table socia.ig_media add column if not exists exits          integer;  -- left stories here
alter table socia.ig_media add column if not exists swipes_forward integer;  -- swiped to the next account
