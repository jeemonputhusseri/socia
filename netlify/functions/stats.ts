import { dbHint, serverDb } from '../lib/db';
import { authError, json } from '../lib/http';
import { readProblems } from '../lib/problems';
import { readGrowth } from '../lib/growth';
import { GONE, readGone } from '../lib/pull';

/**
 * GET /api/stats: what the morning pulls have stored, for the app to show and match to its posts.
 * Never returns the token itself, only when it was renewed and when it expires.
 */
export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  const db = serverDb();
  if (!db) return json({ error: 'Supabase is not configured on the server.' }, 500);

  const [runs, token, account, media, problems, growth, gone] = await Promise.all([
    db.from('pull_runs').select('started_at,finished_at,ok,media_count,error').order('started_at', { ascending: false }).limit(1),
    db.from('secrets').select('updated_at,expires_at').eq('name', 'ig_token').maybeSingle(),
    db.from('ig_account_daily').select('day,followers').order('day', { ascending: false }).limit(120),
    db
      .from('ig_media')
      .select('*') // every column, so watch time appears once 0004_watch_time.sql has run
      .order('posted_at', { ascending: false })
      .limit(400),
    db.from('secrets').select('value').like('name', 'problem:%').order('updated_at', { ascending: false }).limit(40),
    db.from('secrets').select('value').eq('name', 'growth').maybeSingle(),
    db.from('secrets').select('value').eq('name', GONE).maybeSingle(),
  ]);
  const failed = [runs, token, account, media].find((r) => r.error);
  if (failed?.error) return json({ error: `Database: ${failed.error.message}`, fix: dbHint(failed.error.code, failed.error.message) }, 500);

  // Stories go in their own list. An older copy of the app (still open, or cached on a phone)
  // only knows `media`, and would take a story for that day's planned post.
  // Posts no longer on Instagram are left out, and named, so the app lets go of them too.
  const away = readGone(gone.data?.value);
  const all = (media.data ?? []).filter((m) => !away.includes(m.id));
  return json({
    lastRun: runs.data?.[0] ?? null,
    token: token.data ? { renewedAt: token.data.updated_at, expiresAt: token.data.expires_at } : null,
    account: account.data ?? [],
    media: all.filter((m) => m.product_type !== 'STORY'),
    stories: all.filter((m) => m.product_type === 'STORY'),
    // What failed on the server lately (Settings > Recent problems); never fails the stats.
    problems: problems.error ? [] : readProblems(problems.data ?? []),
    gone: away,
    // Weekly follows and unfollows (stored by the pulls); null until the first pull after this update.
    growth: growth.error ? null : readGrowth(growth.data),
  });
};

export const config = { path: '/api/stats' };
