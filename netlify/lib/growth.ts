import type { SupabaseClient } from '@supabase/supabase-js';
import type { Growth, GrowthDay, GrowthWeek } from '../../src/growth';
import type { Ig } from './instagram';

/**
 * Weekly follows, unfollows and reach for the Numbers tab, fetched on each pull and kept in
 * socia.secrets as "growth" (the same small key-value table that holds the problem log), so no
 * new table is needed. Read-only: it only asks Instagram for account numbers.
 */

const DAY = 86_400_000;
const IST = 330 * 60_000;
/** Pulls run three times a day and "Pull now" can run often; Instagram is asked at most every 3 hours. */
const FRESH = 3 * 3_600_000;

/** Pure: the last `count` IST weeks (Monday 00:00 to the next Monday, or now), newest first. */
export function growthWindows(now: Date, count = 8): { week: string; since: number; until: number; partial: boolean }[] {
  const ist = new Date(now.getTime() + IST); // its UTC fields now read as IST
  const dow = (ist.getUTCDay() + 6) % 7; // Monday = 0
  const monday = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - dow);
  return Array.from({ length: count }, (_, i) => {
    const start = monday - i * 7 * DAY;
    const since = start - IST;
    const end = since + 7 * DAY;
    return {
      week: new Date(start).toISOString().slice(0, 10),
      since: Math.floor(since / 1000),
      until: Math.floor(Math.min(end, now.getTime()) / 1000),
      partial: end > now.getTime(),
    };
  });
}

export async function fetchGrowth(ig: Ig, now = new Date()): Promise<Growth> {
  const ask = (metric: string, since: number, until: number) => (until - since < 3600 ? Promise.resolve(null) : ig.accountSplit(metric, since, until).catch(() => null));
  const weeks: GrowthWeek[] = await Promise.all(
    growthWindows(now).map(async (w) => {
      const [f, r] = await Promise.all([ask('follows_and_unfollows', w.since, w.until), ask('reach', w.since, w.until)]);
      return {
        week: w.week,
        partial: w.partial,
        follows: f ? (f.FOLLOWER ?? 0) : null,
        unfollows: f ? (f.NON_FOLLOWER ?? 0) : null,
        reachNew: r ? (r.NON_FOLLOWER ?? 0) : null,
        reachFollowers: r ? (r.FOLLOWER ?? 0) : null,
      };
    }),
  );
  const t = Math.floor(now.getTime() / 1000);
  const r28 = await ask('reach', t - 28 * 86_400, t);
  return { at: now.toISOString(), weeks, last28: { reachFollowers: r28?.FOLLOWER ?? null, reachNew: r28?.NON_FOLLOWER ?? null } };
}

/** Days kept, the days still settling (asked again each time), and the most days asked per refresh. */
const DAYS_KEPT = 60;
const SETTLING = 3;
const DAYS_PER_REFRESH = 20;

/**
 * Pure: which finished IST days to ask Instagram for: the settling ones first, then missing
 * ones newest first, at most `max`. `have` holds the days already stored.
 */
export function daysToFetch(now: Date, have: Set<string>, max = DAYS_PER_REFRESH): string[] {
  const today = new Date(now.getTime() + IST).toISOString().slice(0, 10);
  const back = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * DAY).toISOString().slice(0, 10);
  const recent = Array.from({ length: SETTLING }, (_, i) => back(i + 1));
  const missing = Array.from({ length: DAYS_KEPT }, (_, i) => back(i + 1)).filter((d) => !recent.includes(d) && !have.has(d));
  return [...recent, ...missing].slice(0, max);
}

/** Pure: stored days with fresh ones laid over them, newest first, at most DAYS_KEPT. */
export function mergeDays(old: GrowthDay[] | undefined, fresh: GrowthDay[]): GrowthDay[] {
  const by = new Map((old ?? []).map((d) => [d.day, d]));
  for (const d of fresh) by.set(d.day, d);
  return [...by.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, DAYS_KEPT);
}

/** One IST day's follows and unfollows, or null when Instagram didn't answer. */
async function fetchDay(ig: Ig, day: string): Promise<GrowthDay | null> {
  const since = Math.floor((Date.parse(`${day}T00:00:00Z`) - IST) / 1000);
  const f = await ig.accountSplit('follows_and_unfollows', since, since + 86_400).catch(() => null);
  return f ? { day, follows: f.FOLLOWER ?? 0, unfollows: f.NON_FOLLOWER ?? 0 } : null;
}

/** Fetches and stores the weeks unless they are under 3 hours old. Never replaces good numbers with empty ones. */
export async function refreshGrowth(db: SupabaseClient<any, 'socia'>, ig: Ig, now = new Date()): Promise<void> {
  const { data } = await db.from('secrets').select('value,updated_at').eq('name', 'growth').maybeSingle();
  if (data && now.getTime() - Date.parse(data.updated_at) < FRESH) return;
  const old = readGrowth(data);
  const days = (await Promise.all(daysToFetch(now, new Set((old?.days ?? []).map((d) => d.day))).map((d) => fetchDay(ig, d)))).filter((d): d is GrowthDay => !!d);
  const g = { ...(await fetchGrowth(ig, now)), days: mergeDays(old?.days, days) };
  if (g.weeks.every((w) => w.follows == null)) throw new Error('Instagram sent no follow numbers (the token may lack instagram_business_manage_insights).');
  const { error } = await db.from('secrets').upsert({ name: 'growth', value: JSON.stringify(g), expires_at: null, updated_at: g.at });
  if (error) throw new Error(`Database: ${error.message}`);
}

/** Pure: the stored row back to Growth, or null if missing or unreadable. */
export function readGrowth(row: { value: string | null } | null | undefined): Growth | null {
  if (!row?.value) return null;
  try {
    const g = JSON.parse(row.value);
    return Array.isArray(g?.weeks) ? (g as Growth) : null;
  } catch {
    return null;
  }
}
