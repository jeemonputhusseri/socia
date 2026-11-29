import { dbHint, serverDb } from '../lib/db';
import { modelStatus } from '../lib/gemini';
import { loadToken } from '../lib/pull';
import { Ig, isPermissionError } from '../lib/instagram';
import { waitingFrom } from '../lib/comments';

/** Can the token read comments? Tries the newest post; reports only ok / the fix, never the comments. */
async function commentAccess(db: NonNullable<ReturnType<typeof serverDb>>): Promise<string> {
  try {
    const ig = await Ig.connect((await loadToken(db)).token);
    const profile = (await ig.me()) as { username?: string; id?: string; user_id?: string };
    const me = profile.username ?? '';
    let diag = '';
    // Counts only, from the 3 newest posts listed live: when, what Instagram says, what Socia can read.
    const recent = (await ig.media(3)).map(async (m) => {
      const read = await ig.comments(m.id);
      const replies = read.reduce((n, c) => n + c.replies.length, 0);
      const waiting = waitingFrom(read, me, new Set()).waiting.length;
      const all = read.flatMap((c) => [c.username, ...c.replies.map((r) => r.username)]);
      const own = all.filter((u) => u && u.toLowerCase() === me.toLowerCase()).length;
      const blank = all.filter((u) => !u).length;
      const near = all.filter((u) => u && u.toLowerCase() !== me.toLowerCase() && u.toLowerCase().replace(/[^a-z]/g, '') === me.toLowerCase().replace(/[^a-z]/g, '')).length;
      diag = `me ${me ? `set (${me.length} chars)` : 'missing'}; own ${own}, blank ${blank}, look-alike ${near}`;
      return `${m.timestamp.slice(0, 16)} ${m.media_product_type ?? m.media_type ?? ''}: ${m.comments_count ?? '?'} on Instagram, ${read.length} read + ${replies} replies, ${waiting} waiting`;
    });
    const lines = await Promise.all(recent);
    return `ok · ${diag} · ${lines.join(' | ')}`;
  } catch (e) {
    const msg = (e as Error).message;
    return isPermissionError(msg) ? 'needs the comments permission on the token' : `error · ${msg.slice(0, 160)}`;
  }
}

/**
 * GET /api/health: is the server set up? Reports only yes/no per part and a fix to try,
 * never data or secret values, so it needs no passcode.
 */
export default async (): Promise<Response> => {
  const out: Record<string, string> = {
    gemini: process.env.MOCK_AI === '1' ? 'sample mode' : process.env.GEMINI_API_KEY ? 'set' : 'missing',
    passcode: process.env.APP_PASSCODE ? 'set' : 'off',
    login: process.env.ALLOWED_EMAIL && process.env.SUPABASE_PUBLISHABLE_KEY ? 'ready' : process.env.ALLOWED_EMAIL ? 'needs SUPABASE_PUBLISHABLE_KEY' : 'needs ALLOWED_EMAIL',
  };

  // Does the Gemini model exist for this key? (Listing models is free; the key is never shown.)
  const key = process.env.GEMINI_API_KEY;
  if (key && process.env.MOCK_AI !== '1') {
    const st = await modelStatus(key).catch(() => null);
    out.geminiModel = !st
      ? 'could not check'
      : st.ok
        ? `${st.model} · ok`
        : st.fallback
          ? `${st.model} not found · Create switches to ${st.fallback}`
          : `${st.model} not reachable · check GEMINI_API_KEY`;
  }

  const db = serverDb();
  if (!db) {
    out.supabase = 'not configured';
    out.fix = 'Add SUPABASE_URL and SUPABASE_SECRET_KEY in Netlify, then redeploy.';
  } else {
    // Real reads (not just a HEAD check), so a wrong URL or key shows up here.
    const [token, last] = await Promise.all([
      db.from('secrets').select('name').eq('name', 'ig_token').maybeSingle(),
      db.from('pull_runs').select('finished_at,ok,error').order('started_at', { ascending: false }).limit(1),
    ]);
    const failed = token.error ?? last.error;
    if (failed) {
      out.supabase = 'error';
      out.fix = dbHint(failed.code, failed.message);
    } else {
      out.supabase = 'ok';
      out.instagram = token.data ? 'token stored' : process.env.IG_TOKEN ? 'IG_TOKEN set, waiting for the first pull' : 'no token yet';
      const run = last.data?.[0];
      if (run) out.lastPull = `${run.finished_at ?? 'running'} · ${run.ok ? 'ok' : 'failed'}`;
      if (token.data) out.comments = await commentAccess(db);
    }
  }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};

export const config = { path: '/api/health' };
