import type { Post } from './db';
import type { Settings, Slot } from './settings';
import { addDays, daysBetween, hourIST, todayIST, weekdayOf } from './dates';

export interface DayPlan {
  date: string;
  weekday: number;
  slot: (Slot & { format: 'reel' | 'image' | 'carousel' }) | null;
  post: Post | undefined;
  /** The day's story frames, if any were written. */
  story: Post | undefined;
}

const RANK = { posted: 0, ready: 1, idea: 2, empty: 3 } as const;
/** When a day has more than one feed post, show the one that went out (then Ready, a draft, empty). */
export function bestOf(list: Post[]): Post | undefined {
  return [...list].sort((a, b) => RANK[a.status] - RANK[b.status] || Number(!a.igId) - Number(!b.igId))[0];
}

/** The 7 days starting at `monday`, each with its slot (if any) and the post filling it. */
export function buildWeek(monday: string, settings: Settings, posts: Post[]): DayPlan[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const weekday = weekdayOf(date);
    let slot: DayPlan['slot'] = null;
    const reel = settings.slots.find((s) => s.weekday === weekday);
    if (reel) slot = isCarouselDay(date, settings) ? { ...reel, theme: CAROUSEL_THEME, format: 'carousel' } : { ...reel, format: 'reel' };
    else if (weekday === 4 && isImageThursday(date, settings)) {
      slot = { weekday, time: settings.imageThursday.time, theme: IMAGE_THEME, set: 'sun', format: 'image' };
    }
    const post = bestOf(posts.filter((p) => p.date === date && !p.deleted_at && p.format !== 'story'));
    const story = posts.find((p) => p.date === date && !p.deleted_at && p.format === 'story');
    return { date, weekday, slot, post, story };
  });
}

/** The theme of the monthly carousel (the playbook's sendable wishes carousel). */
export const CAROUSEL_THEME = 'Sendable wishes carousel';

/** The first chosen weekday of the month (first Saturday by default), when it has a reel slot. */
export function isCarouselDay(date: string, settings: Settings): boolean {
  const m = settings.monthlyCarousel ?? { enabled: true, weekday: 6 }; // older saved settings lack it
  return m.enabled && weekdayOf(date) === m.weekday && Number(date.slice(8, 10)) <= 7 && settings.slots.some((s) => s.weekday === m.weekday);
}

/** The theme of the every-other-Thursday single-image post. */
export const IMAGE_THEME = 'One quiet picture and one line';

export function isImageThursday(date: string, settings: Settings): boolean {
  if (settings.imageThursday.everyWeeks <= 0) return false; // turned off in Settings
  const gap = daysBetween(settings.imageThursday.firstDate, date);
  return gap >= 0 && gap % (7 * settings.imageThursday.everyWeeks) === 0;
}

const HARD = /hard|heal/i;

/** Plain-language warnings for the week, as in the spec's Plan section. */
export function weekWarnings(week: DayPlan[], allPosts: Post[], now: Date = new Date()): string[] {
  const out: string[] = [];
  const filled = week.filter((d) => d.post && d.post.status !== 'empty');

  for (let i = 1; i < filled.length; i++) {
    const a = filled[i - 1].post!;
    const b = filled[i].post!;
    if (a.theme && a.theme === b.theme) out.push(`Two posts in a row with the same theme: ${b.theme}.`);
  }

  const hard = allPosts.filter((p) => !p.deleted_at && HARD.test(p.theme)).map((p) => p.date).sort();
  for (let i = 1; i < hard.length; i++) {
    if (daysBetween(hard[i - 1], hard[i]) < 14) {
      out.push('Two hard-day posts less than 14 days apart.');
      break;
    }
  }

  const count = week.filter((d) => d.post && d.post.status !== 'empty').length;
  if (count > 6) out.push(`${count} posts this week; keep it to 5 or 6.`);

  const today = todayIST(now);
  const tomorrow = week.find((d) => d.date === addDays(today, 1));
  if (tomorrow?.slot && (!tomorrow.post || tomorrow.post.status === 'empty' || tomorrow.post.status === 'idea') && hourIST(now) >= 21) {
    out.push("Tomorrow's slot is still empty.");
  }

  // The playbook's biggest finding: three posting gaps caused most of the decline. Never more than 2 days.
  if (week.some((d) => d.date === today)) out.push(...gapWarnings(allPosts, today));

  // Carousels did 0.28x on this page: one test a month at most.
  for (const month of new Set(week.map((d) => d.date.slice(0, 7)))) {
    const n = carouselsInMonth(allPosts, month).length;
    if (n > 1) out.push(`${n} carousels in ${MONTH_NAMES[Number(month.slice(5)) - 1]}. They did 0.28x your usual; keep it to one test a month.`);
  }
  return out;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Carousels planned or posted in a month ('YYYY-MM'). */
export function carouselsInMonth(posts: Post[], month: string): Post[] {
  return posts.filter((p) => !p.deleted_at && p.format === 'carousel' && p.status !== 'empty' && p.date.startsWith(month));
}

const isFeed = (p: Post) => !p.deleted_at && p.format !== 'story';

/** Days since the last post that went out (null if none yet). */
export function daysSinceLastPost(posts: Post[], today: string): number | null {
  const last = posts
    .filter((p) => isFeed(p) && p.status === 'posted' && p.date <= today)
    .map((p) => p.date)
    .sort()
    .at(-1);
  return last ? daysBetween(last, today) : null;
}

export function gapWarnings(posts: Post[], today: string): string[] {
  const out: string[] = [];
  const gap = daysSinceLastPost(posts, today);
  const goingOut = (d: string) => posts.some((p) => isFeed(p) && p.date === d && (p.status === 'ready' || p.status === 'posted'));
  if (gap != null && gap >= 2 && !goingOut(today)) {
    out.push(`${gap} days since your last post. Gaps caused most of the page's decline: post today, even a remake.`);
  }
  const next3 = [today, addDays(today, 1), addDays(today, 2)];
  const somethingPlanned = next3.some((d) => posts.some((p) => isFeed(p) && p.date === d && (p.status === 'ready' || p.status === 'posted' || !!p.pkg)));
  if (!somethingPlanned) out.push('Nothing is written for the next 3 days. Use Plan my week, or write one now.');
  return out;
}
