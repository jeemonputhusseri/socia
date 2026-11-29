# Socia backlog

Pending work, in order. Added 2026-11-29 from the product review.

## 1. Make the reel inside Socia

Today a reel takes about 15 minutes: Socia writes the package, then the clip is made in a video tool,
the text is added in an editor, and only then is it posted on Instagram. Goal: about 2 minutes, at ₹0.

- Pick a clip on the phone (or a free stock clip from the package's Pexels search words).
- Socia lays the on-screen text cards over it, in the page's style, inside the safe zone, with the
  timings from the package (cover card first, "Good morning!" last on morning posts).
- Export a ready 9:16 reel in the browser (canvas + MediaRecorder), with no watermark and no upload.
- The audio is still added in Instagram (the package says what to search for).
- Done when: from a saved package, one tap gives a reel file that can be posted as it is.

## 2. Post from Socia

- Needs the Meta permission `instagram_business_content_publish` and a new `IG_TOKEN`.
- The video needs a public address while Instagram fetches it: store it briefly in Supabase Storage
  (free tier) and delete it after posting.
- Publish only on your tap ("Post now" or "Post at 7:00"); never automatically.
- When it posts, the day is marked Posted straight away, with the Instagram link.
- Caption, hashtags and cover come from the package; Trial reel for remakes, if the API allows it.
- Done when: a Ready reel posts from Socia and shows as Posted on Plan.

## Later

- Google sign-in.
- Life Orbit, the JP Labs hub.
