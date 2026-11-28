import { dbHint, serverDb } from '../lib/db';

/**
 * GET /api/health: is the server set up? Reports only yes/no per part and a fix to try,
 * never data or secret values, so it needs no passcode.
 */
export default async (): Promise<Response> => {
  const out: Record<string, string> = {
    gemini: process.env.MOCK_AI === '1' ? 'sample mode' : process.env.GEMINI_API_KEY ? 'set' : 'missing',
    passcode: process.env.APP_PASSCODE ? 'set' : 'missing',
  };

  const db = serverDb();
  if (!db) {
    out.supabase = 'not configured';
    out.fix = 'Add SUPABASE_URL and SUPABASE_SECRET_KEY in Netlify, then redeploy.';
  } else {
    const { error } = await db.from('pull_runs').select('id', { head: true, count: 'exact' });
    if (error) {
      out.supabase = 'error';
      out.fix = dbHint(error.code, error.message);
    } else {
      out.supabase = 'ok';
      const { data } = await db.from('secrets').select('name').eq('name', 'ig_token').maybeSingle();
      const last = await db.from('pull_runs').select('finished_at,ok').order('started_at', { ascending: false }).limit(1);
      out.instagram = data ? 'token stored' : process.env.IG_TOKEN ? 'IG_TOKEN set, waiting for the first pull' : 'no token yet';
      const run = last.data?.[0];
      if (run) out.lastPull = `${run.finished_at ?? 'running'} · ${run.ok ? 'ok' : 'failed'}`;
    }
  }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};

export const config = { path: '/api/health' };
