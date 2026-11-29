import { dbHint, serverDb } from '../lib/db';
import { modelStatus } from '../lib/gemini';
import { loadToken } from '../lib/pull';
import { Ig, isPermissionError } from '../lib/instagram';
import { waitingFrom } from '../lib/comments';

/** Can the token read comments? Tries the newest post; reports only ok / the fix, never the comments. */
async function commentAccess(db: NonNullable<ReturnType<typeof serverDb>>): Promise<string> {
  try {
    const ig = await Ig.connect((await loadToken(db)).token);
    const me = (await ig.me()).username ?? '';
    // Counts only, from the 3 newest posts listed live: when, what Instagram says, what Socia can read.
    const recent = (await ig.media(3)).map(async (m) => {
      const read = await ig.comments(m.id);
      const replies = read.reduce((n, c) => n + c.replies.length, 0);
      const waiting = waitingFrom(read, me, new Set()).waiting.length;
      return `${m.timestamp.slice(0, 16)} ${m.media_product_type ?? m.media_type ?? ''}: ${m.comments_count ?? '?'} on Instagram, ${read.length} read + ${replies} replies, ${waiting} waiting`;
    });
    const lines = await Promise.all(recent);
    return `ok · ${lines.join(' | ')}`;
  } catch (e) {
    const msg = (e as Error).message;
    return isPermissionError(msg) ? 'needs the comments permission on the token' : `error · ${msg.slice(0, 160)}`;
  }
}

/**
 * GET /api/health: is the server set up? Reports only yes/no per part and a fix to try,
 * never data or secret values, so it needs no passcode.
 */
/** ?probe=gemini: tiny requests with different thinking settings, reporting only status and time. */
async function probeGemini(key: string): Promise<string> {
  const one = async (model: string, label: string, thinking?: Record<string, unknown>) => {
    const t = Date.now();
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Write one warm 15-word good-morning line. Return {"line":"..."}' }] }],
          generationConfig: { responseMimeType: 'application/json', ...(thinking ? { thinkingConfig: thinking } : {}) },
        }),
        signal: AbortSignal.timeout(8000),
      });
      return `${model} ${label}: ${res.status} in ${((Date.now() - t) / 1000).toFixed(1)}s`;
    } catch {
      return `${model} ${label}: none in 8s`;
    }
  };
  const runs: Promise<string>[] = [];
  for (const m of ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash']) {
    runs.push(one(m, 'default'), one(m, 'level-low', { thinkingLevel: 'low' }), one(m, 'level-minimal', { thinkingLevel: 'minimal' }), one(m, 'budget-0', { thinkingBudget: 0 }));
  }
  return (await Promise.all(runs)).join(' | ');
}

export default async (req?: Request): Promise<Response> => {
  if (req && new URL(req.url).searchParams.get('probe') === 'gemini' && process.env.GEMINI_API_KEY) {
    return new Response(JSON.stringify({ gemini: await probeGemini(process.env.GEMINI_API_KEY) }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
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
