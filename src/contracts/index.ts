import { z } from 'zod';

/* ---------- Socia: Create ---------- */

export const PostFormat = z.enum(['reel', 'image', 'carousel', 'story']);
export type PostFormat = z.infer<typeof PostFormat>;

/** What the device sends to /api/create. The voice rules travel with the request,
 *  because they live in the device's Settings, not on the server. */
export const CreateRequest = z.object({
  format: PostFormat,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weekday: z.string(),
  time: z.string(),
  theme: z.string(),
  greeting: z.string(),
  hashtags: z.array(z.string()).length(5),
  idea: z.string().max(500).optional(),
  remakeOf: z.string().max(300).optional(),
  ask: z.string(),
  voice: z.string().max(12000),
  captionTemplate: z.string().max(4000),
  signOff: z.array(z.string()),
  avoid: z.array(z.string()),
  recentFirstLines: z.array(z.string()).max(30),
  /** The subject this post's visual is built around (rotates; the house look stays the same). */
  scene: z.string().max(200).optional(),
  /** What recent posts showed, so the visual doesn't repeat them. */
  recentLooks: z.array(z.string().max(200)).max(20).optional(),
  /** Written for the reader to send to this person ("your best friend"). */
  sendTo: z.string().max(80).optional(),
  /** What the first line is: a positive life thought (any day) or a wish for the reader's day. */
  lineType: z.enum(['thought', 'wish']).optional(),
  /** The caption test: "lead" puts a short lead line first and the quote on line 2. */
  captionOpen: z.enum(['quote', 'lead']).optional(),
  /** Now and then a two-line moment instead of an explanation. */
  captionStyle: z.enum(['standard', 'micro-story']).optional(),
  /** The light and colour for this post (rotates; the rest of the house look stays). */
  lightMood: z.string().max(120).optional(),
  /** The greeting on the cover card of a morning post. */
  coverGreeting: z.string().max(40).optional(),
  /** Festival posts add one short line in Hindi. */
  hindiLine: z.boolean().optional(),
  /** Plain sentences from Numbers about what has beaten the usual lately. */
  insights: z.array(z.string().max(200)).max(6).optional(),
  promptTemplate: z.string().max(3000),
  negativePrompt: z.string().max(1000),
  /** Words people search; one belongs in the caption body. */
  searchWords: z.array(z.string()).max(20).optional(),
  /** What this post says (rotates through ~20 life messages so the page doesn't repeat itself). */
  angle: z.string().max(200).optional(),
  /** An everyday thing for the caption body, rotating (creative.ts DETAILS). */
  detail: z.string().max(160).optional(),
  /** The hook formula hooks[0] must use (a FORMULAS name), rotating so first lines differ in shape. */
  formula: z.string().max(60).optional(),
  /** Words recent captions used a lot: not in this post. */
  restWords: z.array(z.string().max(40)).max(20).optional(),
  /** "My quote": the creator's own line, used word for word as hook 1, the cover and the caption's first line. */
  quote: z.string().max(300).optional(),
  /** Who said it, when it is someone else's quote (shown under it). */
  quoteBy: z.string().max(80).optional(),
  /** The film day (Friday): the reel is filmed on the creator's phone, so the package carries a shot list. */
  filmIt: z.boolean().optional(),
});
export type CreateRequest = z.infer<typeof CreateRequest>;

export const ReelPackage = z.object({
  kind: z.literal('reel'),
  hooks: z.array(z.object({ line: z.string(), why: z.string(), formula: z.string().optional() })).min(1).max(3),
  cards: z.array(z.object({ from: z.number(), to: z.number(), text: z.string() })).min(1).max(8),
  /** The cover greeting ("Good morning!"), its own text layer under the hook; "" for none. Set in the app. */
  greeting: z.string().max(60).optional(),
  shotPlan: z.object({
    lengthSec: z.number(),
    clips: z.array(z.object({ id: z.string(), look: z.string() })).min(1).max(4),
    audio: z.string(),
  }),
  prompts: z.array(z.object({ clip: z.string(), prompt: z.string() })).min(1).max(4),
  negativePrompt: z.string(),
  pexels: z.array(z.string()).min(1).max(6),
  /** On the film day: the shots to film on the phone, one per line, in order. */
  phoneShots: z.array(z.string()).max(6).optional(),
  caption: z.string(),
  storyNote: z.string(),
});
export type ReelPackage = z.infer<typeof ReelPackage>;

export const StoryPackage = z.object({
  kind: z.literal('story'),
  frames: z
    .array(
      z.object({
        type: z.enum(['reshare', 'poll', 'addyours', 'question', 'plain']),
        image: z.string(),
        sticker: z.string().optional(),
        wording: z.string().optional(),
        placement: z.string(),
        prompt: z.string().optional(),
      }),
    )
    .min(1)
    .max(5),
});
export type StoryPackage = z.infer<typeof StoryPackage>;

const Hook = z.object({ line: z.string(), why: z.string(), formula: z.string().optional() });

/** One 4:5 photo with your line on it (the every-other-Thursday post). */
export const ImagePackage = z.object({
  kind: z.literal('image'),
  hooks: z.array(Hook).min(1).max(3),
  imageType: z.string(),
  textOnImage: z.string(),
  placement: z.string(),
  prompt: z.string(),
  negativePrompt: z.string(),
  pexels: z.array(z.string()).min(1).max(6),
  caption: z.string(),
});
export type ImagePackage = z.infer<typeof ImagePackage>;

/** 5 to 7 slides at 4:5: a cover that earns the swipe, one idea per slide, the ask on the last. */
export const CarouselPackage = z.object({
  kind: z.literal('carousel'),
  hooks: z.array(Hook).min(1).max(3),
  slides: z
    .array(z.object({ n: z.number(), imageType: z.string(), text: z.string(), prompt: z.string() }))
    .min(5)
    .max(7),
  negativePrompt: z.string(),
  pexels: z.array(z.string()).max(6).default([]),
  caption: z.string(),
});
export type CarouselPackage = z.infer<typeof CarouselPackage>;

export const CreateResponse = z.discriminatedUnion('kind', [ReelPackage, ImagePackage, CarouselPackage, StoryPackage]);
export type CreateResponse = z.infer<typeof CreateResponse>;

/* ---------- Socia: Claude's part of the check before posting ---------- */

export const ReviewRequest = z.object({
  request: CreateRequest,
  pkg: CreateResponse,
  caption: z.string().max(5000),
});
export type ReviewRequest = z.infer<typeof ReviewRequest>;

export const ReviewFix = z.object({
  /** Where it is: caption, hook 1, card 2, slide 3, text on image, prompt, sticker. */
  where: z.string().max(60),
  problem: z.string().max(400),
  /** The exact text to change, as it is in the package or caption. */
  find: z.string().min(1).max(600),
  replace: z.string().max(800),
});
export type ReviewFix = z.infer<typeof ReviewFix>;

export const ReviewResult = z.object({
  verdict: z.enum(['ready', 'small fixes', 'needs work']),
  summary: z.string().max(600),
  good: z.array(z.string().max(200)).max(3).default([]),
  fixes: z.array(ReviewFix).max(6).default([]),
});
export type ReviewResult = z.infer<typeof ReviewResult>;

/* ---------- Socia: review a post as it is on Instagram ---------- */

export const PostedReviewRequest = z.object({
  /** The day's brief: the voice, rules and theme the review judges by. */
  request: CreateRequest,
  /** The Instagram post: the server reads its caption, picture and numbers from Instagram itself. */
  mediaId: z.string().regex(/^\d+$/),
  /** This page's usual, for comparison: median views, and shares per 100 views. */
  usual: z.object({ views: z.number().nullable(), sharesPer100: z.number().nullable() }).optional(),
});
export type PostedReviewRequest = z.infer<typeof PostedReviewRequest>;

export const PostedReview = z.object({
  summary: z.string().max(700),
  worked: z.array(z.string().max(240)).max(4).default([]),
  /** What to do differently in the next posts. */
  nextTime: z.array(z.string().max(240)).max(4).default([]),
  /** Caption fixes worth making on Instagram now (Edit on the post), each an exact find and replace. */
  captionFixes: z.array(ReviewFix).max(3).default([]),
});
export type PostedReview = z.infer<typeof PostedReview>;

/** What the server sends back: the review and the caption it read from Instagram. */
export const PostedReviewResult = PostedReview.extend({ caption: z.string(), checkedAt: z.string() });
export type PostedReviewResult = z.infer<typeof PostedReviewResult>;

/* ---------- Socia: free clips for a reel, found on Pixabay ---------- */

export const FoundClip = z.object({
  id: z.number(),
  /** The clip's own page on Pixabay, and who made it. */
  page: z.string(),
  by: z.string(),
  seconds: z.number(),
  /** Taller than wide. A wide one loses its sides in a reel. */
  upright: z.boolean(),
  /** Its tags say it was made with AI. Pixabay's search does not say so itself, so false means "not known". */
  ai: z.boolean(),
  picture: z.string(),
  /** A small, light copy to look at. */
  preview: z.string(),
  /** The copy that goes in the reel: the lightest one that is still sharp. */
  file: z.string(),
  bytes: z.number(),
});
export type FoundClip = z.infer<typeof FoundClip>;

export const FoundClips = z.object({ clips: z.array(FoundClip) });
export type FoundClips = z.infer<typeof FoundClips>;

/* ---------- Socia: free photos for a carousel or a single picture, found on Pixabay ---------- */

export const FoundPhoto = z.object({
  id: z.number(),
  /** The photo's own page on Pixabay, and who made it. */
  page: z.string(),
  by: z.string(),
  /** Known to be made with AI. False means "not known". */
  ai: z.boolean(),
  /** Its tags name a person or a brand, so Socia does not pick it by itself. */
  people: z.boolean(),
  /** A small copy to look at, and the one that goes in the post. */
  picture: z.string(),
  file: z.string(),
});
export type FoundPhoto = z.infer<typeof FoundPhoto>;

export const FoundPhotos = z.object({ photos: z.array(FoundPhoto) });
export type FoundPhotos = z.infer<typeof FoundPhotos>;
