import { dbHint, serverDb } from '../lib/db';
import { configuredModel, modelStatus } from '../lib/gemini';
import { loadToken } from '../lib/pull';
import { Ig, isPermissionError } from '../lib/instagram';
import { loadComments, loadSkips, waitingFrom } from '../lib/comments';

/** Can the token read comments? Tries the newest post; reports only ok / the fix, never the comments. */
async function commentAccess(db: NonNullable<ReturnType<typeof serverDb>>): Promise<string> {
  try {
    const ig = await Ig.connect((await loadToken(db)).token);
    const me = (await ig.me()).username ?? '';
    // Counts only, from the 3 newest posts listed live: when, what Instagram says, what Socia can read.
    const recent = (await ig.media(3)).map(async (m) => {
      const read = await ig.comments(m.id);
      const replies = read.reduce((n, c) => n + c.replies.length, 0);
      const w = waitingFrom(read, me, new Set()).waiting;
      // Nameless ones: ask Instagram for the author another way, and compare ids with the account's.
      const ids = (await ig.get('me', { fields: 'id,user_id' }).catch(() => ({}))) as { id?: string; user_id?: string };
      const who = await Promise.all(
        w.filter((x) => !x.username).map(async (x) => {
          const one = (await ig.get(x.lastId, { fields: 'from,username,user' }).catch((e: Error) => ({ err: e.message.slice(0, 80) }))) as {
            from?: { id?: string; username?: string };
            username?: string;
            user?: { id?: string };
            err?: string;
          };
          if (one.err) return `lookup error: ${one.err}`;
          const fid = one.from?.id ?? one.user?.id;
          return `from ${fid ? (fid === ids.id || fid === ids.user_id ? 'MINE by id' : 'other id') : 'none'}, name ${one.username || one.from?.username ? ((one.username || one.from?.username)!.toLowerCase() === me.toLowerCase() ? 'MINE' : 'other') : 'none'}`;
        }),
      );
      const waiting = `${w.length} [${w.map((x) => `${x.lastId === x.id ? 'comment' : 'reply'}${x.username ? (x.username.toLowerCase() === me.toLowerCase() ? ' MINE' : ' named') : ' nameless'}${x.followUp ? ' follow-up' : ''}`).join(', ')}]`;
      return `${m.timestamp.slice(0, 16)} ${m.media_product_type ?? m.media_type ?? ''}: ${m.comments_count ?? '?'} on Instagram, ${read.length} read + ${replies} replies, ${waiting} waiting${who.length ? ` {${who.join('; ')}}` : ''}`;
    });
    const lines = await Promise.all(recent);
    // Exactly what the Comments tab gets (30 days, skips applied), described without names.
    const full = await loadComments(db, await loadSkips(db));
    const kinds = full.posts.map(
      (p) =>
        `${p.postedAt.slice(5, 10)}: ${p.waiting.map((x) => `${x.lastId === x.id ? 'comment' : 'reply'}${x.username ? (x.username.toLowerCase() === me.toLowerCase() ? ' MINE' : '') : ' nameless'}${x.followUp ? ' follow-up' : ''}`).join(', ')}`,
    );
    return `ok · ${lines.join(' | ')} || app view: ${full.ok ? `${full.totals.waiting} new + ${full.totals.followUps} optional; ${kinds.join(' / ') || 'nothing'}` : full.message}`;
  } catch (e) {
    const msg = (e as Error).message;
    return isPermissionError(msg) ? 'needs the comments permission on the token' : `error · ${msg.slice(0, 160)}`;
  }
}

/**
 * GET /api/health: is the server set up? Reports only yes/no per part and a fix to try,
 * never data or secret values, so it needs no passcode.
 */
export default async (req?: Request): Promise<Response> => {
  // A real Gemini request uses free-tier quota, so it runs only when asked: /api/health?gemini=1
  const probe = !!req && new URL(req.url).searchParams.get('gemini') === '1';
  const out: Record<string, string> = {
    gemini: process.env.MOCK_AI === '1' ? 'sample mode' : process.env.GEMINI_API_KEY ? 'set' : 'missing',
    passcode: process.env.APP_PASSCODE ? 'set' : 'off',
    login: process.env.ALLOWED_EMAIL && process.env.SUPABASE_PUBLISHABLE_KEY ? 'ready' : process.env.ALLOWED_EMAIL ? 'needs SUPABASE_PUBLISHABLE_KEY' : 'needs ALLOWED_EMAIL',
  };

  // Does the Gemini model exist for this key? (Listing models is free; the key is never shown.)
  const key = process.env.GEMINI_API_KEY;
  if (key && process.env.MOCK_AI !== '1') {
    if (probe) {
      const st = await modelStatus(key).catch(() => null);
      out.geminiModel = !st ? 'could not check' : `${st.model} · ${st.ok ? 'ok, ' : ''}${st.detail}`;
    } else {
      out.geminiModel = `${configuredModel()} · add ?gemini=1 to test it`;
    }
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
      // Reading comments makes several Instagram calls, so it runs only when asked: ?comments=1
      if (token.data && req && new URL(req.url).searchParams.get('comments') === '1') out.comments = await commentAccess(db);
    }
  }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};

export const config = { path: '/api/health' };
