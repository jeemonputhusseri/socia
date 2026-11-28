import { dbHint, serverDb } from '../lib/db';
import { modelStatus } from '../lib/gemini';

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
    }
  }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};

export const config = { path: '/api/health' };
