import { z } from 'zod';

/* ---------- Socia: Create ---------- */

export const PostFormat = z.enum(['reel', 'story']);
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
  /** Plain sentences from Numbers about what has beaten the usual lately. */
  insights: z.array(z.string().max(200)).max(6).optional(),
  promptTemplate: z.string().max(3000),
  negativePrompt: z.string().max(1000),
});
export type CreateRequest = z.infer<typeof CreateRequest>;

export const ReelPackage = z.object({
  kind: z.literal('reel'),
  hooks: z.array(z.object({ line: z.string(), why: z.string(), formula: z.string().optional() })).min(1).max(3),
  cards: z.array(z.object({ from: z.number(), to: z.number(), text: z.string() })).min(1).max(8),
  shotPlan: z.object({
    lengthSec: z.number(),
    clips: z.array(z.object({ id: z.string(), look: z.string() })).min(1).max(4),
    audio: z.string(),
  }),
  prompts: z.array(z.object({ clip: z.string(), prompt: z.string() })).min(1).max(4),
  negativePrompt: z.string(),
  pexels: z.array(z.string()).min(1).max(6),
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

export const CreateResponse = z.discriminatedUnion('kind', [ReelPackage, StoryPackage]);
export type CreateResponse = z.infer<typeof CreateResponse>;

/* ---------- Socia <-> Life Orbit (used from phase 4) ---------- */

export const SociaSummary = z.object({
  today: z
    .object({ format: PostFormat, firstLine: z.string(), status: z.enum(['empty', 'idea', 'ready', 'posted']) })
    .nullable(),
  next: z.object({ date: z.string(), time: z.string(), theme: z.string() }).nullable(),
  last7VsUsual: z.number().nullable(),
  followers: z.number().nullable(),
  alert: z.string().nullable(),
});
export type SociaSummary = z.infer<typeof SociaSummary>;

export const PostIdea = z.object({
  text: z.string().min(1).max(500),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  format: PostFormat.optional(),
});
export type PostIdea = z.infer<typeof PostIdea>;
