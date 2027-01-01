import { daysBetween, weekdayOf } from './dates';

/**
 * The per-post creative choices that keep the feed from feeling the same, rotated by date so
 * the week has a mix: who the post is for, the caption style, the light and colour, and the
 * greeting on the cover. Pure, so it is tested and the same day always gets the same choice.
 */

const dayIndex = (date: string) => Math.abs(daysBetween('2026-01-01', date));

/** One in three Send posts is written for a particular person: those are the ones people forward. */
const SEND_TO = ['a friend you miss', 'your best friend', 'someone who always listens', 'a friend who lives far away', 'someone having a hard week', 'the person you share your morning coffee with'];

/** Light and colour rotate; softness, slow camera and the empty upper half stay (the house look). */
export const LIGHT_MOODS = [
  // Richer than before (19 Dec 2026 study: covers had drifted to pale beige). Still five, so the feed varies.
  'golden-hour sunrise, rich amber light and a deep blue sky',
  'vivid pink and orange dawn sky, warm light on the subject',
  'bright clear sunshine, saturated greens and a blue sky',
  'warm low sun with long shadows and glowing highlights',
  'deep blue early morning with warm sun breaking through',
];

/** Cover greetings: "Good morning!" stays the most common (it is on 18 of the 19 top reels). The app
 *  now offers scored options (greetings.ts); this is only the brief's default. */
const GREETINGS = ['Good morning!', 'Good morning ☀️', 'Good morning!', 'Hello, new day', 'Good morning!', 'Morning, sunshine'];

export type LineType = 'thought' | 'wish';

/**
 * What the first line is, four days in seven a positive life thought, three a wish for the day.
 * Life thoughts reached the most people (13.5K and 5.7K on the top two), wishes got the most sends.
 */
export function lineTypeFor(date: string): LineType {
  return [1, 4, 6].includes(dayIndex(date) % 7) ? 'wish' : 'thought';
}

export const LINE_TYPES: Record<LineType, string> = { thought: 'Life thought', wish: 'Morning wish' };

/**
 * One everyday thing for the caption body, rotating so captions stop leaning on the same cup of tea
 * and morning light (14 Dec: "peace", "gentle" and "morning light" were in almost every caption).
 * 23 of them, so a week never repeats one and the cycle doesn't line up with the other rotations.
 */
export const DETAILS = [
  'keys in your hand at the door',
  'a voice note from an old friend',
  'the first bus of the day',
  'shoes lined up by the door',
  'a windowsill plant that finally flowered',
  'an alarm snoozed once',
  'a half-read book by the bed',
  'clothes drying on the balcony',
  'a message you have not replied to yet',
  'a postcard on the fridge',
  'rain on the window',
  'the walk to the corner shop',
  'an old photo that came up on your phone',
  'reading glasses left on an open book',
  'a to-do list with one thing ticked',
  "a friend's name lighting up your screen",
  'the pressure cooker whistle',
  'a streetlight switching off at dawn',
  'a recipe written by hand',
  'a sticky note on the mirror',
  'birds on the electric wire',
  'a lunchbox packed for someone',
  'the last page of a notebook',
];

export interface Creative {
  lineType: LineType;
  /** The everyday thing the caption body is built around (see DETAILS). */
  detail: string;
  /** Index into FORMULAS (hooks.ts): the shape the first hook takes, rotating day by day. */
  formula: number;
  sendTo?: string;
  captionStyle: 'standard' | 'micro-story';
  lightMood: string;
  coverGreeting?: string;
}

export function creativeFor(date: string, opts: { ask: 'send' | 'save'; morning: boolean; format: string }): Creative {
  const n = dayIndex(date);
  return {
    lineType: lineTypeFor(date),
    detail: DETAILS[(n * 5) % DETAILS.length],
    formula: n % 8,
    sendTo: opts.ask === 'send' && opts.format !== 'story' && n % 3 === 0 ? SEND_TO[Math.floor(n / 3) % SEND_TO.length] : undefined,
    captionStyle: opts.format !== 'story' && n % 5 === 2 ? 'micro-story' : 'standard',
    lightMood: LIGHT_MOODS[n % LIGHT_MOODS.length],
    coverGreeting: opts.morning ? GREETINGS[n % GREETINGS.length] : undefined,
  };
}

/**
 * Two-week caption test (asked for on 19 Dec 2026): viewers already read the quote on the video, so
 * does a short lead line before it, with the quote moved to line 2, get reels sent more? Reels in the
 * window alternate, five each way: week 1 Mon, Fri, Sun lead; week 2 Wed, Sat lead. Numbers compares
 * shares per 100 reached once both sides have five posts.
 */
export const CAPTION_TEST = { from: '2026-12-21', to: '2027-01-03' };
const REEL_DAYS = [1, 3, 5, 6, 0]; // Mon, Wed, Fri, Sat, Sun

export type CaptionOpen = 'quote' | 'lead';
export const CAPTION_OPENS: Record<CaptionOpen, string> = { quote: 'The quote', lead: 'A lead line' };

/** Which way this reel's caption opens in the test window; undefined outside it (the quote leads). */
export function captionOpenFor(date: string, format: string): CaptionOpen | undefined {
  if (format !== 'reel' || date < CAPTION_TEST.from || date > CAPTION_TEST.to) return undefined;
  const week = Math.floor(daysBetween(CAPTION_TEST.from, date) / 7);
  const k = REEL_DAYS.indexOf(weekdayOf(date));
  const n = (k >= 0 ? k : dayIndex(date)) + 5 * week;
  return n % 2 === 0 ? 'lead' : 'quote';
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Pure: does this caption open with a lead line (its first line is none of the hooks)? */
export function opensWithLead(caption: string, hookLines: string[]): boolean {
  const first = caption.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  return !!first && !hookLines.some((h) => plain(h) === plain(first));
}

/** Pure: how a caption in the test window opened, as it was saved; undefined outside the test. */
export function captionOpenOf(date: string, format: string, caption: string, hookLines: string[]): CaptionOpen | undefined {
  if (!captionOpenFor(date, format)) return undefined;
  return opensWithLead(caption, hookLines) ? 'lead' : 'quote';
}

/** Pure: puts `line` where the quote sits (the line matching a hook, else the first line). */
export function swapQuoteLine(caption: string, hookLines: string[], line: string): string {
  const lines = caption.split('\n');
  let i = lines.findIndex((l) => l.trim() && hookLines.some((h) => plain(h) === plain(l)));
  if (i < 0) i = Math.max(0, lines.findIndex((l) => l.trim()));
  lines[i] = line;
  return lines.join('\n');
}

/** The closing line for a post written for someone: "For your best friend 🤍" (a dedication, never "send this"). */
export const sendToAsk = (who: string) => `For ${who} 🤍`;
