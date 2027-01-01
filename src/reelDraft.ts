import { z } from 'zod';
import { INKS, SHADOW_KEYS, type Ink } from './ink';
import type { Item } from './items';
import { NameSpot } from './nameSpot';

/**
 * A reel as a draft that can still be changed: Claude writes one on the laptop, the owner opens it on the
 * phone, and the phone makes the video (draftVideo.ts). It is small, because it only names its clips: each
 * device fetches them itself. It syncs like an idea does (items.ts, kind "reel"). Everything here is pure.
 */

/** The letters to choose from. All are open fonts from Google Fonts (SIL Open Font License). */
export const LETTERS = {
  serif: { label: 'Merriweather', font: '400 {}px Merriweather, Georgia, serif' },
  italic: { label: 'Instrument Serif', font: 'italic 400 {}px "Instrument Serif", Georgia, serif' },
  bold: { label: 'Merriweather Bold', font: '700 {}px Merriweather, Georgia, serif' },
  modern: { label: 'Poppins', font: '600 {}px Poppins, Arial, sans-serif' },
  soft: { label: 'Quicksand', font: '700 {}px Quicksand, "Trebuchet MS", sans-serif' },
  script: { label: 'Dancing Script', font: '700 {}px "Dancing Script", cursive' },
} as const;
export type Letters = keyof typeof LETTERS;
export const LETTER_KEYS = Object.keys(LETTERS) as [Letters, ...Letters[]];

const num = (from: number, to: number) => z.number().min(from).max(to);
/** Kept short: it is a name in lists and links, never a path. */
const Id = z.string().regex(/^[\w-]{1,80}$/);

export const DraftClip = z.discriminatedUnion('from', [
  z.object({
    from: z.literal('pixabay'),
    id: z.number().int(),
    /** The clip's own page, and who made it. */
    page: z.string().max(300).startsWith('https://pixabay.com/'),
    by: z.string().max(100).default(''),
    ai: z.boolean().default(false),
    file: z.string().max(300).startsWith('https://cdn.pixabay.com/'),
    bytes: z.number().int().positive(),
  }),
  /** From the owner's own phone. Only that phone has it. */
  z.object({ from: z.literal('phone'), id: Id, name: z.string().max(200).default('') }),
]);
export type DraftClip = z.infer<typeof DraftClip>;

/** How a line can come in. */
export const MOVES = {
  rise: 'Rise softly',
  fade: 'Fade in',
  grow: 'Grow',
  words: 'Word by word',
  typed: 'Typed out',
  none: 'At once',
} as const;
export type Move = keyof typeof MOVES;
export const MOVE_KEYS = Object.keys(MOVES) as [Move, ...Move[]];

export const SIZE = { least: 36, most: 340 };
export const DraftLine = z.object({
  text: z.string().max(200),
  letters: z.enum(LETTER_KEYS),
  size: num(SIZE.least, SIZE.most),
  /** Seconds into its part when it comes in. */
  at: num(0, 60).default(0),
  /** A draft from before there was a choice rises, as it did then. */
  move: z.enum(MOVE_KEYS).default('rise'),
});
export type DraftLine = z.infer<typeof DraftLine>;

/** The page's name on every part. A draft from before this has the page's usual one: soft, under the words. */
export const MARK_SIZE = { least: 24, most: 64 };
export const DraftMark = z.object({
  place: z.enum(['off', 'under', 'low']).default('under'),
  size: num(MARK_SIZE.least, MARK_SIZE.most).default(40),
  /** 0.6 is the owner's choice for reels (28 Dec 2026). */
  strength: num(0.2, 1).default(0.6),
  /** Any other place, turned any way. It wins over `place`, except when that is off. Apart from it, so an older Socia still opens the draft. */
  spot: NameSpot.nullable().optional(),
});
export type DraftMark = z.infer<typeof DraftMark>;

export const PART = { shortest: 0.8, longest: 15 };
export const DraftPart = z.object({
  id: Id,
  clip: DraftClip.nullable(),
  /** Where in the clip it starts, and how long the part is on screen. */
  start: num(0, 3600).default(0),
  seconds: num(PART.shortest, PART.longest),
  /** 0.5 is half speed. */
  speed: num(0.25, 2).default(1),
  lines: z.array(DraftLine).max(8),
  /** The middle of the words, as a part of the height. */
  place: num(0.1, 0.9).default(0.36),
  /** How much the picture is toned down behind the words. */
  shade: num(0, 0.8).default(0),
  /** The shadow behind its words. Missing is none, as in drafts from before there was a choice. */
  shadow: z.enum(SHADOW_KEYS).optional(),
  /** Its own page name, used while the reel sets it part by part. */
  mark: DraftMark.optional(),
});
export type DraftPart = z.infer<typeof DraftPart>;

export const MOST_PARTS = 12;
export const ReelDraft = z.object({
  id: Id,
  title: z.string().min(1).max(100),
  parts: z.array(DraftPart).min(1).max(MOST_PARTS),
  ink: z.enum(Object.keys(INKS) as [Ink, ...Ink[]]).default('plain-light'),
  /** Seconds in which one part melts into the next; 0 for a plain cut. */
  melt: num(0, 1).default(0.4),
  mark: DraftMark.default({ place: 'under', size: 40, strength: 0.6 }),
  /** The name is set for each part on its own. A part that has none yet takes the reel's. */
  markEach: z.boolean().optional(),
  /** Socia still has to pick the look from the clips (draftLook.ts): the colour, each shade and the shadow. A new draft has it on; it goes off once done. */
  tune: z.boolean().optional(),
  sound: z.object({ file: z.string().regex(/^\/sounds\/[\w-]+\.m4a$/), name: z.string().max(100) }).nullable().default(null),
  soundOn: z.boolean().default(true),
  caption: z.string().max(5000).default(''),
  createdAt: z.iso.datetime(),
  /** The day it is for. null: the owner took it off its day. Missing on drafts from before this. */
  day: z.iso.date().nullable().optional(),
  /** The owner asked Claude to set it right again, then. It takes the place of any copy that was last changed before this. */
  resetAt: z.iso.datetime().optional(),
});
export type ReelDraft = z.infer<typeof ReelDraft>;

export const FPS = 30;

/** When each part starts and ends, counted in pictures, so the parts add up exactly. */
export function timeline(parts: Pick<DraftPart, 'seconds'>[], fps = FPS): { from: number; to: number }[] {
  let at = 0;
  return parts.map((p) => {
    const from = Math.round(at * fps);
    at += p.seconds;
    return { from, to: Math.round(at * fps) };
  });
}
export const lengthOf = (d: Pick<ReelDraft, 'parts'>) => d.parts.reduce((n, p) => n + p.seconds, 0);

/** How long the change into part `i` takes. Never more than a third of either part, or a short one is all change. */
export const meltInto = (d: Pick<ReelDraft, 'parts' | 'melt'>, i: number) => (i > 0 ? Math.min(d.melt, d.parts[i - 1].seconds / 3, d.parts[i].seconds / 3) : 0);

/** What shows at picture `i` of the reel: its part, how many pictures into it, and how many of those it melts in for. */
export function momentAt(d: Pick<ReelDraft, 'parts' | 'melt'>, times: { from: number }[], i: number): { n: number; into: number; melt: number } {
  const n = times.findLastIndex((t) => t.from <= i);
  return { n, into: i - times[n].from, melt: Math.round(meltInto(d, n) * FPS) };
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

/** A line that is on the very first picture of the reel, which is the cover, so it has no way to come in. */
export const onCover = (line: Pick<DraftLine, 'at'>, first: boolean) => first && line.at <= 0;

/** Seconds from one word or letter to the next, when there is room for them all. */
export const STEP: Partial<Record<Move, number>> = { words: 0.28, typed: 0.07 };

/**
 * How a line looks `t` seconds into its part: how much of it shows, how far below its place it still is, how
 * large it is, and for one that comes in pieces (words or letters) how much of each piece shows. A line set to
 * 0 in the first part is there from the start (onCover). Words leave before the next part comes in, so two
 * sets never lie over each other. The last ones stay.
 */
export function lineAt(line: Pick<DraftLine, 'at'> & { move?: Move }, t: number, part: { seconds: number; first: boolean; last: boolean }, pieces = 1): { alpha: number; below: number; scale: number; each: number[] | null } {
  const move = line.move ?? 'rise';
  const slow = Math.min(0.5, part.seconds / 5);
  const at = Math.min(line.at, Math.max(0, part.seconds - 2 * slow)); // a part made shorter still shows all its lines
  const cover = onCover({ at }, part.first);
  const come = cover ? 1 : 1 - (1 - clamp((t - at) / slow)) ** 3;
  const leave = part.last ? 1 : 1 - smooth((t - (part.seconds - slow * 0.7)) / (slow * 0.6));
  const there = cover || t >= at ? 1 : 0;
  const step = STEP[move];
  if (step) {
    // In a short part they come faster, so all of them are there before the words leave.
    const gap = Math.min(step, Math.max(0, part.seconds - at - 2 * slow) / Math.max(1, pieces - 1));
    const each = Array.from({ length: pieces }, (_, n) => {
      const since = t - at - n * gap;
      return cover ? 1 : move === 'typed' ? (since >= -1e-6 ? 1 : 0) : 1 - (1 - clamp(since / slow)) ** 3;
    });
    return { alpha: there * leave, below: 0, scale: 1, each: each.every((e) => e === 1) ? null : each };
  }
  return {
    alpha: (move === 'none' ? there : come) * leave,
    below: move === 'rise' ? (1 - come) * 24 : 0,
    scale: move === 'grow' ? 0.8 + 0.2 * come : 1,
    each: null,
  };
}

/** What Instagram puts over a reel: its first 14% and its last 35%. */
export const SAFE = { top: 0.14, bottom: 0.65 };

/** The name to put on a part, or '' for none: a part whose own words already say it does not get it twice. */
export const markOn = (part: Pick<DraftPart, 'lines'>, mark: DraftMark, handle: string) =>
  mark.place === 'off' || !handle || part.lines.some((l) => l.text.toLowerCase().includes(handle.toLowerCase())) ? '' : handle;

/** The name's settings on one part: the reel's, or the part's own when each has its own. */
export const markFor = (d: Pick<ReelDraft, 'mark' | 'markEach'>, part: Pick<DraftPart, 'mark'>): DraftMark => (d.markEach && part.mark) || d.mark;

/** The draft a post's own reel has in the editor (postDraft.ts). It is that post, not a second one for its day. */
export const draftIdOf = (postId: string) => `post-${postId.replace(/[^\w-]/g, '_')}`.slice(0, 80);

/** Pure: the search words that were written for the post this reel belongs to. None for a draft of its own. */
export function termsFor(draftId: string, posts: { id: string; pkg?: unknown }[]): string[] {
  const { pexels } = (posts.find((p) => draftIdOf(p.id) === draftId)?.pkg ?? {}) as { pexels?: string[] };
  return pexels ?? [];
}

export const newPart = (id: string): DraftPart => ({ id, clip: null, start: 0, seconds: 3, speed: 1, lines: [{ text: 'Your words', letters: 'serif', size: 120, at: 0, move: 'rise' }], place: 0.36, shade: 0.3 });

/** The words in reading order, to copy into another app. */
export const wordsOf = (d: Pick<ReelDraft, 'parts'>) =>
  d.parts
    .map((p) => p.lines.map((l) => l.text.trim()).filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n\n');

/* ---------- drafts from the server ---------- */

/**
 * The drafts this device has never had, ready to save. `have` holds the ids of all that were ever here, the
 * removed ones too, so those do not come back. Each is as old as the draft itself: a phone that has not synced
 * yet must not beat the changes the owner made to it on another one.
 */
export const neverHere = (drafts: ReelDraft[], have: Set<string>): Item[] =>
  drafts
    .map((d): Item => ({ id: `reel:${d.id}`, kind: 'reel', data: d, updated_at: d.createdAt, deleted_at: null, dirty: 1 }))
    .filter((i) => !have.has(i.id));

/**
 * Drafts that Claude set right again because the owner asked (`resetAt`), for copies here that are older than that.
 * The day stays where the owner put it. A copy the owner had changed is kept next to it, without a day.
 */
export const setRight = (drafts: ReelDraft[], here: Map<string, Item>): Item[] =>
  drafts.flatMap((d): Item[] => {
    const old = here.get(`reel:${d.id}`);
    if (!d.resetAt || !old || old.deleted_at || Date.parse(old.updated_at) >= Date.parse(d.resetAt)) return [];
    const was = ReelDraft.safeParse(old.data).data;
    const row = (data: ReelDraft): Item => ({ id: `reel:${data.id}`, kind: 'reel', data, updated_at: d.resetAt!, deleted_at: null, dirty: 1 });
    const out = [row({ ...d, day: was?.day === undefined ? d.day : was.day })];
    const id = `${d.id.slice(0, 73)}-before`;
    if (was && Date.parse(old.updated_at) !== Date.parse(d.createdAt) && !here.has(`reel:${id}`)) out.push(row({ ...was, id, title: `${was.title.slice(0, 91)} (before)`, day: null }));
    return out;
  });

/* ---------- a draft as a link ---------- */

/** After "#", so it stays in the browser and never reaches a server. */
export const LINK = '#reel=';
/** Far more than any draft needs. A link that unpacks to more is not one of ours. */
const MOST_BYTES = 200_000;

async function squeeze(bytes: Uint8Array<ArrayBuffer>, through: ReadableWritablePair<Uint8Array, BufferSource>): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MOST_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new Error('too long');
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export async function draftLink(draft: ReelDraft, origin: string): Promise<string> {
  const packed = await squeeze(new TextEncoder().encode(JSON.stringify(draft)), new CompressionStream('deflate-raw'));
  return `${origin}/${LINK}${btoa(String.fromCharCode(...packed)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

/** The draft in a link, or null when it holds none or a broken one. */
export async function draftFromLink(link: string): Promise<ReelDraft | null> {
  const at = link.indexOf(LINK);
  if (at < 0) return null;
  try {
    const packed = Uint8Array.from(atob(link.slice(at + LINK.length).trim().replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    return ReelDraft.parse(JSON.parse(new TextDecoder().decode(await squeeze(packed, new DecompressionStream('deflate-raw')))));
  } catch {
    return null;
  }
}
