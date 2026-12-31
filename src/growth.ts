import type { Post } from './db';
import { addDays, weekdayOf } from './dates';
/**
 * Who followed and who left, week by week (IST, Monday to Sunday), from Instagram's account
 * numbers. The server fetches them on each pull (netlify/lib/growth.ts) and /api/stats sends them.
 * Instagram fills in follows about two days late, so the current week always reads low at first.
 */

export interface GrowthWeek {
  /** The week's Monday, IST, yyyy-mm-dd. */
  week: string;
  follows: number | null;
  unfollows: number | null;
  /** Accounts reached that don't follow you: the people who could follow. */
  reachNew: number | null;
  /** Your own followers who saw something that week. */
  reachFollowers: number | null;
  /** The week isn't over yet. */
  partial: boolean;
}

/** One IST day's follows and unfollows (Instagram settles them about two days late). */
export interface GrowthDay {
  day: string;
  follows: number;
  unfollows: number;
}

export interface Growth {
  /** When the server fetched these. */
  at: string;
  /** Finished days, newest first, up to DAYS_KEPT (filled in a few days at a time). */
  days?: GrowthDay[];
  /** Newest week first. */
  weeks: GrowthWeek[];
  /** The last 28 days as one span (weeks can't be added up: one person can be reached in several). */
  last28: { reachFollowers: number | null; reachNew: number | null };
}

export interface GrowthRow extends GrowthWeek {
  net: number | null;
  /** New follows for every 1,000 non-followers reached. */
  per1000: number | null;
}

export function growthRows(g: Growth | null | undefined): GrowthRow[] {
  return (g?.weeks ?? []).map((w) => ({
    ...w,
    net: w.follows != null && w.unfollows != null ? w.follows - w.unfollows : null,
    per1000: w.follows != null && w.reachNew ? (w.follows / w.reachNew) * 1000 : null,
  }));
}

/** The last four full weeks added up, so one slow or busy week doesn't decide the story. */
export function growthSummary(rows: GrowthRow[]): { follows: number; unfollows: number; net: number; per1000: number | null; weeks: number } | null {
  const full = rows.filter((r) => !r.partial && r.follows != null && r.unfollows != null).slice(0, 4);
  if (!full.length) return null;
  const follows = full.reduce((a, r) => a + r.follows!, 0);
  const unfollows = full.reduce((a, r) => a + r.unfollows!, 0);
  const reach = full.reduce((a, r) => a + (r.reachNew ?? 0), 0);
  return { follows, unfollows, net: follows - unfollows, per1000: reach ? (follows / reach) * 1000 : null, weeks: full.length };
}

/** Share of your followers reached in the last 28 days (0–100), or null. */
export function followersReachedPct(g: Growth | null | undefined, followers: number | null | undefined): number | null {
  const r = g?.last28.reachFollowers;
  return r != null && followers ? (r / followers) * 100 : null;
}

export interface FollowGroup {
  label: string;
  /** Settled days counted. */
  n: number;
  /** Average follows on those days, or null with none. */
  avg: number | null;
}

/**
 * Pure: follows on carousel Thursdays against reel days and days with no post, from `from` to
 * `to`. Only days at least two days old count (Instagram fills follows in late). `ready` once
 * there are four carousel Thursdays and four reel days.
 */
export function carouselTest(days: GrowthDay[] | undefined, posts: Post[], from: string, to: string, today: string): { groups: FollowGroup[]; ready: boolean } {
  const settled = (days ?? []).filter((d) => d.day >= from && d.day <= to && d.day <= addDays(today, -2));
  const posted = (day: string) => posts.filter((p) => p.date === day && !p.deleted_at && p.status === 'posted' && p.format !== 'story');
  const pick = (test: (d: GrowthDay) => boolean) => settled.filter(test).map((d) => d.follows);
  const group = (label: string, f: number[]): FollowGroup => ({ label, n: f.length, avg: f.length ? f.reduce((a, b) => a + b, 0) / f.length : null });
  const carousel = group('Carousel Thursdays', pick((d) => weekdayOf(d.day) === 4 && posted(d.day).some((p) => p.format === 'carousel')));
  // From 7 January those Thursdays have a reel too: they count as carousel days only.
  const reels = group('Reel days', pick((d) => posted(d.day).some((p) => p.format === 'reel') && !posted(d.day).some((p) => p.format === 'carousel')));
  const none = group('No post', pick((d) => posted(d.day).length === 0));
  return { groups: [carousel, reels, none], ready: carousel.n >= 4 && reels.n >= 4 };
}
