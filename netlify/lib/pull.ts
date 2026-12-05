import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dbHint } from './db';
import { firstLineOf, Ig, IgError, refreshToken, type IgMedia } from './instagram';

const DAY = 86_400_000;

export interface PullResult {
  ok: boolean;
  username?: string;
  followers?: number;
  listed: number;
  withInsights: number;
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
      } catch {
        /* keep using the current token; the next pull tries again */
      }
    }

    const me = await ig.me();
    result.username = me.username;
    result.followers = me.followers_count;
    await db.from('ig_account_daily').upsert({ day: istDay(new Date()), followers: me.followers_count ?? null, updated_at: new Date().toISOString() });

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
          const { avg_watch_ms, follows, profile_visits, ...n } = await ig.insights(m);
          const row = { id: m.id, posted_at: normaliseTs(m.timestamp), ...n, insights_at: new Date().toISOString(), updated_at: new Date().toISOString() };
          // The watch-time columns exist once 0004_watch_time.sql has run; until then, save without them.
          const { error } = extrasReady ? await db.from('ig_media').upsert({ ...row, avg_watch_ms, follows, profile_visits }) : { error: { message: 'avg_watch_ms' } };
          if (error && /avg_watch_ms|follows|profile_visits|column/i.test(error.message)) {
            extrasReady = false;
            await db.from('ig_media').upsert(row);
          }
          result.withInsights++;
        } catch {
          /* one post's numbers failed; the next pull retries it */
        }
      }
    };
    await Promise.all(Array.from({ length: 5 }, worker));
    result.remaining = targets.length - result.withInsights;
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
