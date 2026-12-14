import type { Post } from './db';
import { daysBetween, WEEKDAYS, weekdayOf } from './dates';

/**
 * Keeping the page from saying the same thing the same way. Pure functions: what each post is
 * about (one message from a long rotation), the day's greeting wording, and the words recent
 * posts lean on too much.
 */

/** Messages for a life-quotes page, ordered so neighbours differ; ~4 weeks of posts before one returns. */
export const ANGLES = [
  'hope after a hard day: today can be lighter than yesterday',
  'letting go of what you cannot control',
  'friendship: the people who stay, and telling them so',
  'your own pace is fine; stop comparing your life to others',
  'courage: starting small still counts as starting',
  'family and home: the people who were there first',
  'forgiving yourself for yesterday',
  'patience: good things take time to grow',
  'kindness you give away comes back to you',
  'you are enough as you are, before you achieve anything',
  'change and new beginnings: what ends makes room',
  'choosing peace over being right',
  'strength you did not know you had',
  'love shown in small, everyday acts',
  'contentment: having enough, and noticing it',
  'trusting the timing of your life',
  'saying no kindly; protecting your energy',
  'progress no one else sees still matters',
  'being present: this day, not someday',
  'rest without guilt; rest is part of the work',
  'gratitude for one ordinary thing',
  'faith that things can turn out well',
];

/**
 * The one search word this post uses: the least used of the page's search words in the last 14
 * days of captions (ties go by date), so the same word is not in every caption. Pure.
 */
export function searchWordFor(date: string, posts: Post[], pool: string[]): string | undefined {
  if (!pool.length) return undefined;
  const text = posts
    .filter((p) => !p.deleted_at && p.format !== 'story' && Math.abs(daysBetween(p.date, date)) <= 14)
    .map((p) => (p.postedCaption ?? p.caption ?? '').toLowerCase())
    .join('\n');
  const used = (w: string) => (text.match(new RegExp(`\\b${w.toLowerCase()}\\b`, 'g')) ?? []).length;
  const n = Math.abs(daysBetween('2026-01-01', date));
  return [...pool].map((w, i) => ({ w, uses: used(w), turn: (i - n + pool.length * 1000) % pool.length })).sort((a, b) => a.uses - b.uses || a.turn - b.turn)[0].w;
}

/** The message for a date: walks the list one step per day, so a week never repeats one. */
export function angleFor(date: string): string {
  const n = Math.abs(daysBetween('2026-01-01', date));
  return ANGLES[n % ANGLES.length];
}

/** The day's wish in the caption greeting, rotating (it used to say "gentle" every single day). */
const WISHES = [
  (d: string) => `Wishing you a gentle ${d}`,
  (d: string) => `Have a kind ${d}`,
  (d: string) => `Hope your ${d} is easy on you`,
  (d: string) => `Here's to a good ${d}`,
  (d: string) => `May your ${d} bring something good`,
  (d: string) => `Wishing you a bright ${d}`,
  (d: string) => `Have a peaceful ${d}`,
  (d: string) => `Go easy on yourself this ${d}`,
];

export function dayWish(date: string): string {
  const day = WEEKDAYS[weekdayOf(date)];
  // One step per day; 8 wishes against 7 weekdays, so each weekday also cycles through all of them.
  return WISHES[Math.abs(daysBetween('2026-01-01', date)) % WISHES.length](day);
}

/** Soft words that make a calm page sound machine-written when they pile up. At most one per post. */
export const SOFT_WORDS = ['soft', 'gentle', 'quiet', 'whisper', 'embrace', 'cozy', 'warmth', 'breathe', 'journey', 'bloom', 'serene', 'tranquil', 'cherish', 'savor', 'soul', 'stillness', 'grace'];

const STOP = new Set(
  'about above after again also always another back because been before being between both cannot come could does doing done down each even every from have here into just know keep know left like little long make many more most much must need never next only other over same should since some still such than that their them then there these they thing things this those though through today together under until very want were what when where which while will with without would your yours youre you\'re it\'s its that\'s dont don\'t isn\'t can\'t won\'t didn\'t good morning send someone someone\'s save share follow comment'.split(/\s+/),
);

/**
 * Words recent posts lean on: in at least 40% of the last 30 days' captions (and 3 or more posts).
 * Leaves out greeting and sign-off lines, hashtags and the words people search for (those are meant
 * to repeat). Most used first.
 */
export function overusedWords(posts: Post[], today: string, keep: string[] = [], signOff: string[] = []): string[] {
  const kept = new Set(keep.map((w) => w.toLowerCase()));
  const skipLines = new Set(signOff.map((l) => l.trim().toLowerCase()));
  // What really went out when Instagram has it (edits made there included), else Socia's caption.
  const text = (p: Post) => p.postedCaption ?? p.caption;
  const recent = posts.filter((p) => !p.deleted_at && text(p) && p.format !== 'story' && Math.abs(daysBetween(p.date, today)) <= 30);
  if (recent.length < 4) return [];
  const counts = new Map<string, number>();
  for (const p of recent) {
    const body = text(p)!
      .split('\n')
      .filter((l) => !/^good morning/i.test(l.trim()) && !skipLines.has(l.trim().toLowerCase()) && !l.trim().startsWith('#'))
      .join(' ')
      .toLowerCase();
    const words = new Set(body.match(/[a-z][a-z']{3,}/g) ?? []);
    for (const w of words) if (!STOP.has(w) && !kept.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const min = Math.max(3, Math.ceil(recent.length * 0.4));
  return [...counts.entries()]
    .filter(([, n]) => n >= min)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 15)
    .map(([w]) => w);
}
