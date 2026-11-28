import type { Post } from './db';
import type { Settings, Slot } from './settings';
import { addDays, daysBetween, hourIST, todayIST, weekdayOf } from './dates';

export interface DayPlan {
  date: string;
  weekday: number;
  slot: (Slot & { format: 'reel' | 'image' }) | null;
  post: Post | undefined;
  /** The day's story frames, if any were written. */
  story: Post | undefined;
}

/** The 7 days starting at `monday`, each with its slot (if any) and the post filling it. */
export function buildWeek(monday: string, settings: Settings, posts: Post[]): DayPlan[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const weekday = weekdayOf(date);
    let slot: DayPlan['slot'] = null;
    const reel = settings.slots.find((s) => s.weekday === weekday);
    if (reel) slot = { ...reel, format: 'reel' };
    else if (weekday === 4 && isImageThursday(date, settings)) {
      slot = { weekday, time: settings.imageThursday.time, theme: IMAGE_THEME, set: 'sun', format: 'image' };
    }
    const post = posts.find((p) => p.date === date && !p.deleted_at && p.format !== 'story');
    const story = posts.find((p) => p.date === date && !p.deleted_at && p.format === 'story');
    return { date, weekday, slot, post, story };
  });
}

/** The theme of the every-other-Thursday single-image post. */
export const IMAGE_THEME = 'One quiet picture and one line';

export function isImageThursday(date: string, settings: Settings): boolean {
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
  return out;
}
