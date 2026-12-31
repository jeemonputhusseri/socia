import type { Post } from './db';
import { usualViews } from './stats';
import { lineOf } from './screenText';

/** What the Log lists, and how: one short row per post, found by words, grouped by month. */

const KIND: Record<string, string> = { reel: 'reel', image: 'photo image', carousel: 'carousel' };
export const KIND_NAME: Record<string, string> = { reel: 'Reel', image: 'Photo', carousel: 'Carousel' };

export const monthOf = (date: string) => date.slice(0, 7);
export const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Everything about a post someone may type: its words, theme, kind, hashtags, month and note. */
const textOf = (p: Post) =>
  [lineOf(p), p.firstLine, p.postedCaption ?? p.caption, p.theme, KIND[p.format], p.hashtags?.join(' '), monthName(monthOf(p.date)), p.note]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

/** Posts that hold every word typed, in any order. */
export function findPosts(rows: Post[], typed: string): Post[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((p) => {
    const text = textOf(p);
    return words.every((w) => text.includes(w));
  });
}

/** The posts with numbers, most views first. */
export const mostViews = (rows: Post[]): Post[] => rows.filter((p) => p.stats?.views != null).sort((a, b) => b.stats!.views! - a.stats!.views!);

export interface MonthGroup {
  month: string;
  posts: Post[];
  /** Open at first: the newest months, until about a screen or two is filled. */
  open: boolean;
}

/** Months, newest first (`rows` already is). */
export function byMonth(rows: Post[], fill = 12): MonthGroup[] {
  const out: MonthGroup[] = [];
  let shown = 0;
  for (const p of rows) {
    const month = monthOf(p.date);
    let g = out.at(-1);
    if (g?.month !== month) {
      g = { month, posts: [], open: shown < fill };
      out.push(g);
    }
    g.posts.push(p);
    shown++;
  }
  return out;
}

/** Views against your usual at the time, or null when there is too little to tell. */
export function againstUsual(p: Post, live: Post[]): number | null {
  if (p.stats?.views == null) return null;
  const usual = usualViews(live, p.date);
  return usual ? p.stats.views / usual : null;
}
