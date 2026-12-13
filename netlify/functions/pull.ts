import { serverDb } from '../lib/db';
import { authError, json } from '../lib/http';
import { runPull } from '../lib/pull';

/**
 * POST /api/pull: "Pull now" from Settings, and Plan's check on today's post and story. Reads
 * stories first, then posts and numbers for up to 20 seconds; the scheduled pulls fetch the rest.
 */
export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const denied = await authError(req);
  if (denied) return denied;
  const db = serverDb();
  if (!db) return json({ error: 'Supabase is not configured on the server.' }, 500);
  // Netlify allows about 30 seconds: 20 leaves room for the rest of the request.
  const result = await runPull(db, 20_000);
  return json(result, result.ok ? 200 : 502);
};

export const config = { path: '/api/pull' };
