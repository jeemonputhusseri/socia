import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dbHint } from './db';
import { firstLineOf, Ig, IgError, refreshToken, type IgMedia } from './instagram';
import { refreshGrowth } from './growth';
import { logProblem } from './problems';

const DAY = 86_400_000;

export interface PullResult {
  ok: boolean;
  username?: string;
  followers?: number;
  listed: number;
  withInsights: number;
  /** Live stories found, and how many got numbers. */
  stories?: number;
  /** Posts still waiting for numbers because the time budget ran out; the next pull continues. */
  remaining: number;
  tokenRefreshed: boolean;
  error?: string;
}

/* ---------- pure helpers (tested) ---------- */

/**
 * Which posts need fresh numbers, newest first: any post with none yet, and posts from the
 * last 14 days (still growing) whose numbers are more than 20 hours old.
 */
export function insightTargets(listed: IgMedia[], known: Map<string, string | null>, now: Date): IgMedia[] {
  return listed
    .filter((m) => {
      const at = known.get(m.id);
      if (!at) return true;
      const ageOfPost = now.getTime() - Date.parse(normaliseTs(m.timestamp));
      const ageOfNumbers = now.getTime() - Date.parse(at);
      // Twice a day (6am and 2pm IST): numbers older than 6 hours are fetched again.
      return ageOfPost < 14 * DAY && ageOfNumbers > 6 * 3_600_000;
    })
    .sort((a, b) => Date.parse(normaliseTs(b.timestamp)) - Date.parse(normaliseTs(a.timestamp)));
}

/** Renew when the token is 20+ days old or within 15 days of expiry; never before it is a day old. */
export function shouldRefresh(updatedAt: string, expiresAt: string | null, now: Date): boolean {
  const age = now.getTime() - Date.parse(updatedAt);
  if (age < DAY) return false;
  if (age >= 20 * DAY) return true;
  return !!expiresAt && Date.parse(expiresAt) - now.getTime() < 15 * DAY;
}

/** Instagram writes "+0000"; make it a strict ISO offset. */
export function normaliseTs(ts: string): string {
  return ts.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
}

export function istDay(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** Where the ids of posts that left Instagram are kept (socia.secrets, so no new table is needed). */
export const GONE = 'gone';
/** More than this at once is Instagram answering badly, not you taking posts down. */
const GONE_AT_ONCE = 5;

/**
 * Which stored posts are no longer on the page: newer than the oldest one Instagram listed, but not in
 * its list. Older ones can't be told, so they keep what was known. Pure.
 */
export function goneIds(stored: { id: string; posted_at: string; product_type: string | null }[], listed: IgMedia[], before: string[]): string[] {
  if (!listed.length) return before;
  const here = new Set(listed.map((m) => m.id));
  const oldest = Math.min(...listed.map((m) => Date.parse(normaliseTs(m.timestamp))));
  const known = before.filter((id) => !here.has(id));
  const fresh = stored.filter((r) => r.product_type !== 'STORY' && !here.has(r.id) && !known.includes(r.id) && Date.parse(normaliseTs(r.posted_at)) > oldest).map((r) => r.id);
  return fresh.length > GONE_AT_ONCE ? known : [...known, ...fresh];
}

export function readGone(value: string | null | undefined): string[] {
  try {
    const list = JSON.parse(value ?? '[]');
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function noteGone(db: SupabaseClient<any, 'socia'>, listed: IgMedia[]): Promise<void> {
  const [kept, stored] = await Promise.all([
    db.from('secrets').select('value').eq('name', GONE).maybeSingle(),
    db.from('ig_media').select('id,posted_at,product_type').order('posted_at', { ascending: false }).limit(400),
  ]);
  const failed = kept.error ?? stored.error;
  if (failed) throw new Error(`Database: ${failed.message}`);
  const before = readGone(kept.data?.value);
  const now = goneIds(stored.data ?? [], listed, before);
  if (JSON.stringify(now) === JSON.stringify(before)) return;
  const { error } = await db.from('secrets').upsert({ name: GONE, value: JSON.stringify(now), expires_at: null, updated_at: new Date().toISOString() });
  if (error) throw new Error(`Database: ${error.message}`);
}

/* ---------- the token ---------- */

/**
 * The live token lives in socia.secrets, where the server renews it. IG_TOKEN in Netlify is only
 * the seed: when you paste a new one there, its fingerprint changes and it replaces the stored one.
 */
export async function loadToken(db: SupabaseClient<any, 'socia'>): Promise<{ token: string; updatedAt: string; expiresAt: string | null }> {
  const { data, error } = await db.from('secrets').select('name,value,expires_at,updated_at').in('name', ['ig_token', 'ig_token_seed']);
  if (error) throw new Error(`Database: ${error.message}`);
  const stored = data?.find((r) => r.name === 'ig_token');
  const seed = data?.find((r) => r.name === 'ig_token_seed');
  const envToken = process.env.IG_TOKEN?.trim();

  if (envToken && (!stored || seed?.value !== sha(envToken))) {
    const now = new Date().toISOString();
    const { error: e } = await db.from('secrets').upsert([
      { name: 'ig_token', value: envToken, expires_at: null, updated_at: now },
      { name: 'ig_token_seed', value: sha(envToken), expires_at: null, updated_at: now },
    ]);
    if (e) throw new Error(`Database: ${e.message}`);
    return { token: envToken, updatedAt: now, expiresAt: null };
  }
  if (!stored) throw new IgError('No Instagram token yet: add IG_TOKEN in Netlify, then redeploy.');
  return { token: stored.value, updatedAt: stored.updated_at, expiresAt: stored.expires_at };
}

/* ---------- the pull ---------- */

/**
 * One pull: account followers, the post list, then numbers for as many posts as the time budget
 * allows (newest first). Safe to run again at any time; later runs pick up where this one stopped.
 */
/** Whether ig_media has the watch-time columns (0004); learned from the first save that fails. */
let extrasReady = true;
/** Whether ig_media has the story columns (0005); learned the same way. */
let storyColsReady = true;
const STORY_COLS = ['replies', 'taps_forward', 'taps_back', 'exits', 'swipes_forward'];
const EXTRA_COLS = ['avg_watch_ms', 'follows', 'profile_visits'];
const omit = (row: Record<string, unknown>, cols: string[]) => Object.fromEntries(Object.entries(row).filter(([k]) => !cols.includes(k)));

/** Saves a row, leaving out columns the table doesn't have yet (until 0004 / 0005 have run). */
async function saveRow(db: SupabaseClient<any, 'socia'>, row: Record<string, unknown>): Promise<void> {
  let r = row;
  if (!storyColsReady) r = omit(r, STORY_COLS);
  if (!extrasReady) r = omit(r, EXTRA_COLS);
  let { error } = await db.from('ig_media').upsert(r);
  if (error && storyColsReady && /replies|taps_|exits|swipes_|column/i.test(error.message) && STORY_COLS.some((c) => c in r)) {
    storyColsReady = false;
    r = omit(r, STORY_COLS);
    ({ error } = await db.from('ig_media').upsert(r));
  }
  if (error && extrasReady && /avg_watch_ms|follows|profile_visits|column/i.test(error.message)) {
    extrasReady = false;
    ({ error } = await db.from('ig_media').upsert(omit(r, EXTRA_COLS)));
  }
  if (error) throw new Error(`Database: ${error.message}`);
}

export async function runPull(db: SupabaseClient<any, 'socia'>, budgetMs: number): Promise<PullResult> {
  const started = Date.now();
  const result: PullResult = { ok: false, listed: 0, withInsights: 0, remaining: 0, tokenRefreshed: false };
  const { data: run, error: runError } = await db.from('pull_runs').insert({ started_at: new Date().toISOString() }).select('id').single();
  if (runError) return { ...result, error: `Database: ${runError.message}. ${dbHint(runError.code, runError.message)}` };

  try {
    let { token, updatedAt, expiresAt } = await loadToken(db);
    let ig = await Ig.connect(token);

    if (ig.canRefresh && shouldRefresh(updatedAt, expiresAt, new Date())) {
      try {
        const fresh = await refreshToken(token);
        const now = new Date();
        await db.from('secrets').upsert({
          name: 'ig_token',
          value: fresh.token,
          expires_at: fresh.expiresInSec ? new Date(now.getTime() + fresh.expiresInSec * 1000).toISOString() : null,
          updated_at: now.toISOString(),
        });
        token = fresh.token;
        ig = await Ig.connect(token);
        result.tokenRefreshed = true;
      } catch (e) {
        // Keep using the current token; the next pull tries again. Settings > Recent problems shows why.
        await logProblem('Renewing the Instagram token', (e as Error).message);
      }
    }

    const me = await ig.me();
    result.username = me.username;
    result.followers = me.followers_count;
    await db.from('ig_account_daily').upsert({ day: istDay(new Date()), followers: me.followers_count ?? null, updated_at: new Date().toISOString() });
    // Weekly follows and unfollows, alongside the rest; a failure here never stops the pull.
    const growth = refreshGrowth(db, ig).catch((e) => logProblem('Follows and unfollows', (e as Error).message));

    // Stories first: Instagram only shows them, and their numbers, for 24 hours.
    try {
      const stories = await ig.stories();
      result.stories = 0;
      await Promise.all(
        stories.map(async (s) => {
          if (Date.now() - started > budgetMs / 2) return;
          try {
            const n = await ig.storyInsights(s.id);
            const now = new Date().toISOString();
            await saveRow(db, {
              id: s.id,
              posted_at: normaliseTs(s.timestamp),
              media_type: s.media_type ?? null,
              product_type: 'STORY',
              permalink: s.permalink ?? null,
              caption: s.caption ?? null,
              first_line: null,
              views: n.views ?? null,
              reach: n.reach ?? null,
              shares: n.shares ?? null,
              follows: n.follows ?? null,
              profile_visits: n.profile_visits ?? null,
              replies: n.replies ?? null,
              taps_forward: n.taps_forward ?? null,
              taps_back: n.taps_back ?? null,
              exits: n.exits ?? null,
              swipes_forward: n.swipes_forward ?? null,
              insights_at: now,
              updated_at: now,
            });
            result.stories!++;
          } catch {
            /* this story's numbers failed; the next pull tries again while it is live */
          }
        }),
      );
    } catch {
      /* no live stories, or the token can't list them */
    }

    // First pull fetches your history; later ones only the newest posts.
    const { count } = await db.from('ig_media').select('id', { count: 'exact', head: true });
    const listed = await ig.media(count ? 40 : 200);
    result.listed = listed.length;

    const nowIso = new Date().toISOString();
    if (listed.length) {
      const { error } = await db.from('ig_media').upsert(
        listed.map((m) => ({
          id: m.id,
          posted_at: normaliseTs(m.timestamp),
          media_type: m.media_type ?? null,
          product_type: m.media_product_type ?? null,
          permalink: m.permalink ?? null,
          caption: m.caption ?? null,
          first_line: firstLineOf(m.caption),
          updated_at: nowIso,
        })),
      );
      if (error) throw new Error(`Database: ${error.message}`);
      // Posts taken down since: noted, so they stop counting. A failure here never stops the pull.
      await noteGone(db, listed).catch((e) => logProblem('Posts taken down', (e as Error).message));
    }

    const { data: knownRows } = await db.from('ig_media').select('id,insights_at').in('id', listed.map((m) => m.id));
    const known = new Map((knownRows ?? []).map((r) => [r.id as string, r.insights_at as string | null]));
    const targets = insightTargets(listed, known, new Date());

    // Five at a time until the budget is spent.
    let next = 0;
    const worker = async () => {
      while (next < targets.length && Date.now() - started < budgetMs) {
        const m = targets[next++];
        try {
          const n = await ig.insights(m);
          // The watch-time columns exist once 0004_watch_time.sql has run; until then, saved without them.
          await saveRow(db, { id: m.id, posted_at: normaliseTs(m.timestamp), ...n, insights_at: new Date().toISOString(), updated_at: new Date().toISOString() });
          result.withInsights++;
        } catch {
          /* one post's numbers failed; the next pull retries it */
        }
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    result.remaining = targets.length - result.withInsights;
    await growth;
    result.ok = true;
  } catch (e) {
    result.error = (e as Error).message;
  }

  if (run?.id) {
    await db
      .from('pull_runs')
      .update({ finished_at: new Date().toISOString(), ok: result.ok, media_count: result.withInsights, error: result.error ?? null })
      .eq('id', run.id);
  }
  return result;
}
