# Socia backlog

The detail behind some tasks. What is left, and in what order, is on the direction board (see `CLAUDE.md`;
copy in `docs/BOARD.md`). Added 2026-11-29 from the product review.

## 1. Make the reel inside Socia

Today a reel takes about 15 minutes: Socia writes the package, then the clip is made in a video tool,
the text is added in an editor, and only then is it posted on Instagram. Goal: about 2 minutes, at ₹0.

- Pick a clip on the phone (or a free stock clip from the package's Pexels search words).
- Socia lays the on-screen text cards over it, in the page's style, inside the safe zone, with the
  timings from the package (cover card first, "Good morning!" last on morning posts).
- Export a ready 9:16 reel in the browser, with no upload. Recording the clip while it plays (MediaRecorder)
  dropped most pictures, so `src/reelVideo.ts` steps through it one picture at a time (WebCodecs) and
  `src/mp4.ts` packs the file. A trial page worked on the owner's phone (27 Dec 2026), so it is now in the
  package as "Make the reel" (`src/components/ReelMaker.tsx`), also for the film day's several shots.
  Text style, checked on 27 Dec 2026 against 405 reel covers since 2024 (each against the reels around it): no font
  wins (within 2026 serif, modern and soft sans all reach about the usual); covers with a greeting reached twice the
  usual more often (54 of 229, against 11 of 83; could still be chance); colour, side and boxes show no clear
  difference. So the rest follows design guides: large words, 3 to 1 contrast at the brightest spot (WCAG, NN/g),
  lines broken at pauses (Netflix), clear of Instagram's top 14%, no movement. The quote is as large as fits three lines, or four (`setQuote`). The colour of the words follows the
  picture (`src/ink.ts`): a light tint on a dark or busy one, a deep shade on a pale one, from its strongest colour.
- The audio is still added in Instagram (the package says what to search for).
- Done when: from a saved package, one tap gives a reel file that can be posted as it is.

## 2. Post from Socia (images and carousels first; updated 2026-12-05)

Why this order: posting through the API most likely reaches the same people as posting by hand,
but the API can't use Instagram's music library (only Meta-cleared royalty-free or original sounds).
Trending audio matters for reels, so reels keep going through Instagram's own scheduler for now.

- Phase A, images and carousels, built 27 Dec 2026: from a Ready post on Plan, "Make the photo" (or slides) puts the
  words on the photos (`src/components/PhotoPoster.tsx`, `src/photoWords.ts`), then "Post now" or "Post at 7:00".
  - Never automatic: only a tap makes a job. `netlify/functions/post.ts` handles a post for now;
    `post-at-seven.ts` runs 6:55 to 7:15 and sends only what was set. It does not go out if the plan's words or
    day changed after the tap, or if the post is already on Instagram.
  - Never twice (`netlify/lib/posting.ts`): it writes down that it is sending before it sends, then only ever
    retries the same Instagram draft. Without a clear answer it stops and says to look on Instagram.
  - Jobs are rows named `post:<id>` in `socia.secrets`. The photos wait in a private Storage folder
    (`socia-posting`, made by the server with the first photo) and are deleted after posting.
  - Needs the Meta permission `instagram_business_content_publish` and a new `IG_TOKEN`.
    `/api/health?comments=1` then says `posting: ok`.
  - The local app and the tests always use a pretend Instagram (`postingPretend.ts`), even with real keys.
  - Left out: collab invites (not needed now) and alt text.
  - Done when: a Ready image or carousel posts from Socia and shows as Posted on Plan.
- Meanwhile, reels: Socia's "Before you post" checklist says to schedule them in the Instagram app
  the night before (Create reel, Advanced settings, Schedule), keeping the music library, AI label
  and stickers.
- Phase B, reels, later: only with royalty-free sounds through Meta's Instagram Audio API, or music
  built into the video by the reel maker (item 1). Trial reels are supported by the API (late 2025).
- API limits to respect: Meta's pages say both 50 and 100 API posts per 24 hours (Socia asks which); JPEG only, 4:5 to 1.91:1,
  8 MB; reels up to 90 seconds.

## 3. A named weekly series (added 2026-12-05)

- One slot gets a series name, for example "Tiny joys Wednesday", so people come back on that day.
- Settings: pick the slot and the name; Create writes every post of that slot as part of the series,
  with the name on the cover card and in the caption's first lines.
- The review compares the series against the other slots after 4 posts.

## 4. Collab partners (added 2026-12-05, "not needed now")

- A short list of similar-sized pages to do Collab posts with, and a monthly reminder.

## 5. Remake test (added 2026-12-05, closed 2026-12-27)

- Result: over 412 reels since 2023, 16 remakes of winners reached 0.96 times the usual (new lines 0.98), with
  about 1.1 times the sends. 3 of 16 reached twice the usual or more, the same share as new lines.
- The one Trial reel (2 December) was not shown in the feed and got 146 views.
- Decided: one remake a week (Wednesday), posted as a normal reel; Sunday is a new line; Trial reel is optional.

## Later

- Google sign-in.
- Life Orbit, the JP Labs hub.
