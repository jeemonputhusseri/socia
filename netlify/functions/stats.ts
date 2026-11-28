import { dbHint, serverDb } from '../lib/db';
import { json, passcodeError } from '../lib/http';

/**
 * GET /api/stats: what the morning pulls have stored, for the app to show and match to its posts.
 * Never returns the token itself, only when it was renewed and when it expires.
 */
export default async (req: Request): Promise<Response> => {
  const denied = passcodeError(req);
  if (denied) return denied;
  const db = serverDb();
  if (!db) return json({ error: 'Supabase is not configured on the server.' }, 500);

  const [runs, token, account, media] = await Promise.all([
    db.from('pull_runs').select('started_at,finished_at,ok,media_count,error').order('started_at', { ascending: false }).limit(1),
    db.from('secrets').select('updated_at,expires_at').eq('name', 'ig_token').maybeSingle(),
    db.from('ig_account_daily').select('day,followers').order('day', { ascending: false }).limit(120),
    db
      .from('ig_media')
      .select('id,posted_at,media_type,product_type,permalink,first_line,views,reach,likes,comments,shares,saves,insights_at')
      .order('posted_at', { ascending: false })
      .limit(400),
  ]);
  const failed = [runs, token, account, media].find((r) => r.error);
  if (failed?.error) return json({ error: `Database: ${failed.error.message}`, fix: dbHint(failed.error.code, failed.error.message) }, 500);

  return json({
    lastRun: runs.data?.[0] ?? null,
    token: token.data ? { renewedAt: token.data.updated_at, expiresAt: token.data.expires_at } : null,
    account: account.data ?? [],
    media: media.data ?? [],
  });
};

export const config = { path: '/api/stats' };
