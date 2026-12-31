import { apiFetch } from './api';
import type { Growth } from './growth';
import { db, type Post, type PostStats } from './db';
import { daysBetween } from './dates';
import { lineKey } from './lineKey';
import { saveStories } from './stories';
import { fillScreenText } from './screenText';
import { saveServerProblems, type Problem } from './problems';
import { keepFollowers } from './keyNumbers';

/** What /api/stats returns. */
export interface IgMediaRow {
  id: string;
  posted_at: string;
  media_type: string | null;
  product_type: string | null;
  permalink: string | null;
  first_line: string | null;
  /** The caption as posted on Instagram. */
  caption?: string | null;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  insights_at: string | null;
  /** Present once 0004_watch_time.sql has run. */
  avg_watch_ms?: number | null;
  follows?: number | null;
  profile_visits?: number | null;
  /** Stories (product_type STORY), once 0005_stories.sql has run. */
  replies?: number | null;
  taps_forward?: number | null;
  taps_back?: number | null;
  exits?: number | null;
  swipes_forward?: number | null;
}

export interface StatsResponse {
  lastRun: { started_at: string; finished_at: string | null; ok: boolean | null; media_count: number | null; error: string | null } | null;
  token: { renewedAt: string; expiresAt: string | null } | null;
  account: { day: string; followers: number | null }[];
  media: IgMediaRow[];
  /** Stories, sent apart from posts (older servers sent them inside media). */
  stories?: IgMediaRow[];
  /** What failed on the server lately. */
  problems?: Problem[];
  /** Posts that are no longer on Instagram (ids); missing from older servers. */
  gone?: string[];
  /** Weekly follows and unfollows; missing from older servers. */
  growth?: Growth | null;
}

export interface PullResult {
  ok: boolean;
  username?: string;
  followers?: number;
  listed: number;
  withInsights: number;
  remaining: number;
  tokenRefreshed: boolean;
  error?: string;
}

/* ---------- pure helpers (tested) ---------- */

/** An ISO time as India date and HH:MM. */
export function istDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export { lineKey };

const statsOf = (m: IgMediaRow): PostStats => ({
  views: m.views,
  reach: m.reach,
  likes: m.likes,
  comments: m.comments,
  shares: m.shares,
  saves: m.saves,
  watchMs: m.avg_watch_ms ?? null,
  follows: m.follows ?? null,
  at: m.insights_at,
});

const sameStats = (a: PostStats | undefined, b: PostStats) =>
  !!a && a.views === b.views && a.reach === b.reach && a.likes === b.likes && a.comments === b.comments && a.shares === b.shares && a.saves === b.saves && (a.watchMs ?? null) === (b.watchMs ?? null) && (a.follows ?? null) === (b.follows ?? null);

/** What was really posted, or undefined when Instagram did not say. */
const formatOf = (m: IgMediaRow): 'reel' | 'image' | 'carousel' | undefined =>
  m.product_type === 'REELS' || m.media_type === 'VIDEO' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : m.media_type === 'IMAGE' ? 'image' : undefined;

type Upsert = Omit<Post, 'created_at' | 'updated_at' | 'deleted_at'> & Partial<Post>;

/**
 * Links Instagram posts to the app's posts and returns only the rows that change.
 * A post is matched by its first line (and a date within a day of the plan), or as the day's only
 * planned post of the same kind; a match is marked Posted with its numbers. A post made outside the
 * app gets its own "Untagged" row. The kind (reel, image, carousel) is always the one on Instagram.
 */
export function reconcile(posts: Post[], media: IgMediaRow[]): Upsert[] {
  const live = posts.filter((p) => !p.deleted_at);
  const byIg = new Map(live.filter((p) => p.igId).map((p) => [p.igId!, p]));
  const claimed = new Set(byIg.values());
  const out: Upsert[] = [];

  // Stories have their own view (Log > Stories, Numbers > Stories); they never become posts.
  for (const m of [...media].filter((x) => x.product_type !== 'STORY').sort((a, b) => a.posted_at.localeCompare(b.posted_at))) {
    const { date, time } = istDateTime(m.posted_at);
    const stats = statsOf(m);
    const key = lineKey(m.first_line);
    const kind = formatOf(m);

    // Planned posts for that exact day that nothing on Instagram has claimed yet.
    const openOn = (d: string) => live.filter((p) => !claimed.has(p) && !p.igId && p.format !== 'story' && p.status !== 'posted' && p.date === d);
    // The day's only planned post is this one, unless another kind went out (a reel is not the planned carousel).
    const planned = () => {
      const open = openOn(date);
      return open.length === 1 && (!kind || open[0].format === kind) ? open[0] : undefined;
    };

    let post = byIg.get(m.id);
    let byDate = false;
    if (!post && key) {
      post = live.find(
        (p) => !claimed.has(p) && !p.igId && p.format !== 'story' && lineKey(p.firstLine) === key && Math.abs(daysBetween(p.date, date)) <= 1,
      );
    }
    // The line was changed on Instagram: if that day has exactly one planned post, it is this one.
    if (!post) {
      post = planned();
      byDate = !!post;
    }
    // An earlier pull filed it as Untagged; move it onto the day's single planned post.
    if (post && post.id === `ig-${m.id}` && post.theme === 'Untagged') {
      const open = planned();
      if (open) {
        out.push({ ...post, deleted_at: new Date().toISOString() });
        [post, byDate] = [open, true];
      }
    }
    if (post) claimed.add(post);
    const format = kind ?? post?.format ?? 'image';

    if (byDate && post) {
      out.push({ ...post, format, prePostStatus: post.status, igId: m.id, status: 'posted', time, firstLine: m.first_line ?? post.firstLine, permalink: m.permalink ?? undefined, postedCaption: m.caption ?? undefined, stats });
      continue;
    }

    if (post) {
      if (post.igId === m.id && post.status === 'posted' && post.format === format && sameStats(post.stats, stats) && post.permalink === (m.permalink ?? undefined) && post.postedCaption === (m.caption ?? undefined)) continue;
      out.push({ ...post, format, prePostStatus: post.igId ? post.prePostStatus : post.status, igId: m.id, status: 'posted', time: post.igId ? post.time : time, permalink: m.permalink ?? undefined, postedCaption: m.caption ?? undefined, stats });
    } else {
      out.push({
        id: `ig-${m.id}`,
        date,
        time,
        format,
        deleted_at: null, // it may have been away (archived) and is back
        theme: 'Untagged',
        status: 'posted',
        firstLine: m.first_line ?? undefined,
        igId: m.id,
        permalink: m.permalink ?? undefined,
        postedCaption: m.caption ?? undefined,
        stats,
        note: 'Posted outside Socia.',
      });
    }
  }
  return out;
}

/**
 * Undoes posts linked to a story. An older copy of the app took a day's story for that day's
 * planned post and marked it Posted (or filed the story as an Untagged post). The planned post
 * goes back to how it was before; a post made from a story is removed.
 */
export function unlinkStories(posts: Post[], storyIds: Set<string>): Upsert[] {
  return unlink(posts, storyIds);
}

/**
 * Lets go of posts that are no longer on Instagram, so they do not count: a post taken down and put
 * up again would stand twice on its day, and the empty one held the day's place on Plan. What was
 * planned goes back to how it was, free for the post that did go out. If it comes back, it is linked again.
 */
export const unlinkGone = (posts: Post[], gone: Set<string>): Upsert[] => unlink(posts, gone);

function unlink(posts: Post[], ids: Set<string>): Upsert[] {
  const out: Upsert[] = [];
  for (const p of posts) {
    if (p.deleted_at || !p.igId || !ids.has(p.igId)) continue;
    if (p.id === `ig-${p.igId}`) {
      out.push({ ...p, deleted_at: new Date().toISOString() });
      continue;
    }
    out.push({
      ...p,
      status: p.prePostStatus && p.prePostStatus !== 'posted' ? p.prePostStatus : p.pkg ? 'idea' : 'empty',
      igId: undefined,
      permalink: undefined,
      stats: undefined,
      postedCaption: undefined,
      prePostStatus: undefined,
    });
  }
  return out;
}

/** Median views of posts with numbers in the 90 days before `date`, or null with fewer than 5. */
export function usualViews(posts: Post[], date: string): number | null {
  const vals = posts
    .filter((p) => !p.deleted_at && p.stats?.views != null && daysBetween(p.date, date) > 0 && daysBetween(p.date, date) <= 90)
    .map((p) => p.stats!.views!)
    .sort((a, b) => a - b);
  if (vals.length < 5) return null;
  const mid = Math.floor(vals.length / 2);
  return vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
}

/** Median shares per 100 views of posts with numbers in the 90 days before `date`, or null with fewer than 5. */
export function usualSharesPer100(posts: Post[], date: string): number | null {
  const vals = posts
    .filter((p) => !p.deleted_at && p.stats?.views && p.stats.shares != null && daysBetween(p.date, date) > 0 && daysBetween(p.date, date) <= 90)
    .map((p) => (p.stats!.shares! / p.stats!.views!) * 100)
    .sort((a, b) => a - b);
  if (vals.length < 5) return null;
  const mid = Math.floor(vals.length / 2);
  return vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
}

/* ---------- network ---------- */

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  const data = await res.json().catch(() => ({ error: `Server returned ${res.status}` }));
  if (!res.ok && !('listed' in data)) throw new Error(data.fix ? `${data.error} ${data.fix}` : data.error ?? `Server returned ${res.status}`);
  return data as T;
}

export const fetchStats = () => call<StatsResponse>('/api/stats');
export const pullNow = () => call<PullResult>('/api/pull', { method: 'POST' });

const CHECK_KEY = 'socia.lastCheck';
/** When Socia last asked Instagram directly from this device (ms), or 0. */
export function lastChecked(): number {
  return Number(localStorage.getItem(CHECK_KEY) ?? 0) || 0;
}
/**
 * Reads Instagram now (new posts, live stories and numbers) and merges it in. Posted, story and
 * replies are only ever marked from what Instagram says, never by hand.
 */
export async function checkInstagram(): Promise<void> {
  localStorage.setItem(CHECK_KEY, String(Date.now()));
  await pullNow().catch(() => {}); // a partly failed pull still stored what it read
  await syncStats();
}

const TOKEN_KEY = 'socia.igToken';
const DAY = 86_400_000;
/**
 * Pure: a warning only when the server's own renewal isn't working. It renews 40 days before the end and
 * tries again at every pull, so under 14 days left means it keeps failing. A pasted token whose end
 * isn't known yet is counted as Instagram's usual 60 days.
 */
export function tokenWarning(token: StatsResponse['token'], now = Date.now()): string | null {
  if (!token) return null;
  const end = token.expiresAt ? Date.parse(token.expiresAt) : Date.parse(token.renewedAt) + 60 * DAY;
  const left = Math.floor((end - now) / DAY);
  if (!(left < 14)) return null;
  const how = 'Make a new one in your Meta developer app, paste it in Netlify as IG_TOKEN and redeploy.';
  if (left < 0) return `The Instagram token has run out. New numbers and comments have stopped. ${how}`;
  return `The Instagram token runs out ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}. The server could not renew it by itself. ${how}`;
}
/** The warning from the last numbers this device fetched. */
export function savedTokenWarning(): string | null {
  try {
    return tokenWarning(JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

/** Fetches what the server has stored and merges it into the device's posts. */
export async function syncStats(): Promise<StatsResponse> {
  const stats = await fetchStats();
  saveServerProblems(stats.problems);
  keepFollowers(stats.account);
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(stats.token)); // only its dates; the token never leaves the server
  } catch {
    /* no warning on this device, then */
  }
  // Stories come apart from posts; from an older server, pick them out of media.
  const storyRows = stats.stories ?? stats.media.filter((m) => m.product_type === 'STORY');
  saveStories(storyRows);
  const before = await db.posts.toArray();
  const gone = new Set(stats.gone ?? []);
  const repairs = [...unlinkStories(before, new Set(storyRows.map((m) => m.id))), ...unlinkGone(before, gone)];
  const repaired = new Map(repairs.map((r) => [r.id, r]));
  const posts = before.map((p) => (repaired.has(p.id) ? ({ ...p, ...repaired.get(p.id) } as Post) : p));
  const linked = new Map(reconcile(posts, stats.media.filter((m) => !gone.has(m.id))).map((c) => [c.id, c]));
  const changes = [...repairs.filter((r) => !linked.has(r.id)), ...linked.values()];
  if (changes.length) {
    const now = new Date().toISOString();
    const byId = new Map(posts.map((p) => [p.id, p]));
    await db.posts.bulkPut(
      changes.map((c) => ({ deleted_at: null, ...byId.get(c.id), ...c, created_at: byId.get(c.id)?.created_at ?? now, updated_at: now }) as Post),
    );
  }
  // The words on new posts' covers, read in the background (what people see, not the caption).
  void fillScreenText();
  return stats;
}

export function compact(n: number | null | undefined): string {
  if (n == null) return '–';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}
