# Socia backlog

The detail behind some tasks. What is left, and in what order, is on the direction board (see `CLAUDE.md`;
copy in `docs/BOARD.md`). Added 2026-11-29 from the product review.

## 1. Make the reel inside Socia

Today a reel takes about 15 minutes: Socia writes the package, then the clip is made in a video tool,
the text is added in an editor, and only then is it posted on Instagram. Goal: about 2 minutes, at ₹0.

- Pick a clip on the phone (or a free stock clip from the package's Pexels search words).
- Socia lays the on-screen text cards over it, in the page's style, inside the safe zone, with the
  timings from the package (cover card first, "Good morning!" last on morning posts).
- Export a ready 9:16 reel in the browser (canvas + MediaRecorder), with no watermark and no upload.
- The audio is still added in Instagram (the package says what to search for).
- Done when: from a saved package, one tap gives a reel file that can be posted as it is.

## 2. Post from Socia (images and carousels first; updated 2026-12-05)

Why this order: posting through the API most likely reaches the same people as posting by hand,
but the API can't use Instagram's music library (only Meta-cleared royalty-free or original sounds).
Trending audio matters for reels, so reels keep going through Instagram's own scheduler for now.

- Phase A, images and carousels: one tap in Socia ("Post now" or "Post at 7:00"), never automatic.
  - Needs the Meta permission `instagram_business_content_publish` and a new `IG_TOKEN`.
  - The image files need a public address while Instagram fetches them: store them briefly in
    Supabase Storage (free tier) and delete them after posting.
  - Caption, hashtags and the collab invite (if any) come from the package; the day is marked Posted
    straight away, with the Instagram link.
  - Done when: a Ready image or carousel posts from Socia and shows as Posted on Plan.
- Meanwhile, reels: Socia's "Before you post" checklist says to schedule them in the Instagram app
  the night before (Create reel, Advanced settings, Schedule), keeping the music library, AI label
  and stickers.
- Phase B, reels, later: only with royalty-free sounds through Meta's Instagram Audio API, or music
  built into the video by the reel maker (item 1). Trial reels are supported by the API (late 2025).
- API limits to respect: about 100 API posts per 24 hours; reels up to 90 seconds.

## 3. A named weekly series (added 2026-12-05)

- One slot gets a series name, for example "Tiny joys Wednesday", so people come back on that day.
- Settings: pick the slot and the name; Create writes every post of that slot as part of the series,
  with the name on the cover card and in the caption's first lines.
- The review compares the series against the other slots after 4 posts.

## 4. Collab partners (added 2026-12-05, "not needed now")

- A short list of similar-sized pages to do Collab posts with, and a monthly reminder.

## 5. Remake test (added 2026-12-05)

- Why: the standout reel ("If it's out of your control, let it be out of your mind too.", remake-bank #1)
  got 3.3× usual views with usual per-view rates, posted normally (not as a Trial reel). The proven
  line most likely brought the extra reach.
- Two remakes a week for two weeks, posted normally; Plan my week picks the remake lines.
- Make the Trial reel step in "Before you post" optional instead of a rule.
- Compare remake views with fresh posts in the next 2-week review.

## Later

- Google sign-in.
- Life Orbit, the JP Labs hub.
