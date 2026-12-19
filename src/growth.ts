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

export interface Growth {
  /** When the server fetched these. */
  at: string;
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
