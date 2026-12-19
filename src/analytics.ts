import type { Post } from './db';
import type { Settings } from './settings';
import { addDays, daysBetween, shortLabel, weekdayOf } from './dates';
import { CAPTION_OPENS, CAPTION_TEST } from './creative';
import { isCarouselThursday, isImageThursday } from './week';

/** The numbers behind the Numbers tab. Pure functions over the device's posts. */

export const MIN_N = 5; // a comparison needs at least this many posts on each side

export interface Measured {
  post: Post;
  views: number;
  reach: number | null;
  shares: number | null;
  saves: number | null;
}

export function median(nums: number[]): number | null {
  if (!nums.length) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function per100(n: number | null | undefined, reach: number | null | undefined): number | null {
  return n != null && reach ? (n / reach) * 100 : null;
}

const present = (n: number | null): n is number => n != null;

/** Feed posts with a views number, posted between `from` and `to` (inclusive), oldest first. */
export function measured(posts: Post[], from: string, to: string): Measured[] {
  return posts
    .filter((p) => !p.deleted_at && p.format !== 'story' && p.stats?.views != null && p.date >= from && p.date <= to)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map((p) => ({ post: p, views: p.stats!.views!, reach: p.stats?.reach ?? null, shares: p.stats?.shares ?? null, saves: p.stats?.saves ?? null }));
}

/* ---------- overview ---------- */

/** Reel slots plus image Thursdays between two dates, inclusive. */
export function plannedSlots(settings: Settings, from: string, to: string): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const wd = weekdayOf(d);
    if (settings.slots.some((s) => s.weekday === wd) || (wd === 4 && (isCarouselThursday(d) || isImageThursday(d, settings)))) n++;
  }
  return n;
}

export interface Overview {
  followers: number | null;
  followerChange: number | null;
  posts: number;
  planned: number;
  totalViews: number;
  medianViews: number | null;
  sharesPer100: number | null;
  savesPer100: number | null;
}

export function overview(
  items: Measured[],
  allPosts: Post[],
  account: { day: string; followers: number | null }[],
  settings: Settings,
  from: string,
  to: string,
): Overview {
  const series = followerSeries(account, from, to);
  const last = series.at(-1)?.followers ?? null;
  const first = series[0]?.followers ?? null;
  const posted = allPosts.filter((p) => !p.deleted_at && p.format !== 'story' && p.status === 'posted' && p.date >= from && p.date <= to).length;
  return {
    followers: last,
    followerChange: series.length >= 2 && last != null && first != null ? last - first : null,
    posts: posted,
    planned: plannedSlots(settings, from, to),
    totalViews: items.reduce((s, m) => s + m.views, 0),
    medianViews: median(items.map((m) => m.views)),
    sharesPer100: median(items.map((m) => per100(m.shares, m.reach)).filter(present)),
    savesPer100: median(items.map((m) => per100(m.saves, m.reach)).filter(present)),
  };
}

export function followerSeries(account: { day: string; followers: number | null }[], from: string, to: string): { day: string; followers: number }[] {
  return account
    .filter((a): a is { day: string; followers: number } => a.followers != null && a.day >= from && a.day <= to)
    .sort((a, b) => a.day.localeCompare(b.day));
}

/* ---------- top and bottom ---------- */

export function topAndBottom(items: Measured[], n = 5): { top: Measured[]; bottom: Measured[] } {
  const sorted = [...items].sort((a, b) => b.views - a.views);
  const top = sorted.slice(0, n);
  const bottom = sorted.slice(Math.max(n, sorted.length - n)).reverse();
  return { top, bottom };
}

/* ---------- what works ---------- */

export interface Group {
  label: string;
  n: number;
  medianViews: number | null;
  /** Group median views ÷ median of everything compared. */
  lift: number | null;
  sharesPer100: number | null;
  enough: boolean;
}

export interface Comparison {
  title: string;
  note: string;
  groups: Group[];
  /** At least two groups have enough posts to compare. */
  ready: boolean;
}

function compareBy(items: Measured[], title: string, note: string, keyOf: (m: Measured) => string | null, order?: string[]): Comparison {
  const keyed = items.map((m) => [keyOf(m), m] as const).filter((x): x is readonly [string, Measured] => x[0] != null);
  const base = median(keyed.map(([, m]) => m.views));
  const buckets = new Map<string, Measured[]>();
  for (const [k, m] of keyed) buckets.set(k, [...(buckets.get(k) ?? []), m]);
  const groups = [...buckets.entries()].map(([label, ms]) => {
    const med = median(ms.map((m) => m.views));
    return {
      label,
      n: ms.length,
      medianViews: med,
      lift: med != null && base ? med / base : null,
      sharesPer100: median(ms.map((m) => per100(m.shares, m.reach)).filter(present)),
      enough: ms.length >= MIN_N,
    };
  });
  groups.sort((a, b) => (order ? order.indexOf(a.label) - order.indexOf(b.label) : b.n - a.n));
  return { title, note, groups, ready: groups.filter((g) => g.enough).length >= 2 };
}

export function slotOf(time: string): string {
  if (time < '12:00') return 'Morning';
  if (time < '17:00') return 'Afternoon';
  return 'Evening';
}

export function lineLengthOf(line: string | undefined): string | null {
  if (!line) return null;
  const n = [...line].length;
  return n < 40 ? 'Under 40 characters' : n <= 80 ? '40 to 80 characters' : 'Over 80 characters';
}

export function comparisons(items: Measured[]): Comparison[] {
  const tagged = items.filter((m) => m.post.theme !== 'Untagged');
  return [
    compareBy(tagged, 'Theme', 'Posts made in Socia', (m) => m.post.theme),
    compareBy(tagged, 'Ask', 'Posts made in Socia', (m) => (m.post.ask === 'send' ? 'For someone…' : m.post.ask === 'save' ? 'Save this for…' : null), ['For someone…', 'Save this for…']),
    compareBy(items, 'Posting time', 'All posts, India time', (m) => slotOf(m.post.time), ['Morning', 'Afternoon', 'Evening']),
    compareBy(items, 'First line', 'All posts', (m) => (m.post.captionOpen === 'lead' ? null : lineLengthOf(m.post.firstLine)), ['Under 40 characters', '40 to 80 characters', 'Over 80 characters']),
    compareBy(items, 'Caption opens with', `Two-week test, reels ${shortLabel(CAPTION_TEST.from)} to ${shortLabel(CAPTION_TEST.to)}`, (m) => (m.post.captionOpen ? CAPTION_OPENS[m.post.captionOpen] : null), [CAPTION_OPENS.quote, CAPTION_OPENS.lead]),
  ];
}

/* ---------- insight cards ---------- */

export interface Insight {
  text: string;
  tone: 'good' | 'warn';
  lift: number;
}

const noun: Record<string, (label: string) => string> = {
  Theme: (l) => `${l} posts`,
  Ask: (l) => `Posts asking "${l}"`,
  'Posting time': (l) => `${l} posts`,
  'First line': (l) => `First lines of ${l.toLowerCase()}`,
  'Caption opens with': (l) => `Captions opening with ${l.toLowerCase()}`,
};

/** Plain sentences for the groups that clearly beat or trail your usual, strongest first. */
export function insights(comps: Comparison[], max = 6): Insight[] {
  const out: Insight[] = [];
  for (const c of comps) {
    if (!c.ready) continue;
    for (const g of c.groups) {
      if (!g.enough || g.lift == null) continue;
      if (g.lift >= 1.2 || g.lift <= 0.8) {
        out.push({ text: `${noun[c.title](g.label)}: ${g.lift.toFixed(1)}× your usual across ${g.n} posts`, tone: g.lift >= 1.2 ? 'good' : 'warn', lift: g.lift });
      }
    }
  }
  return out.sort((a, b) => Math.abs(Math.log(b.lift)) - Math.abs(Math.log(a.lift))).slice(0, max);
}

/** What Create passes to the AI: the clear winners of the last 90 days. */
export function winningInsights(posts: Post[], today: string): string[] {
  return insights(comparisons(measured(posts, addDays(today, -89), today)))
    .filter((i) => i.tone === 'good')
    .slice(0, 5)
    .map((i) => i.text);
}

export function rangeStart(today: string, days: number): string {
  return addDays(today, -(days - 1));
}

export const span = (from: string, to: string) => daysBetween(from, to) + 1;
