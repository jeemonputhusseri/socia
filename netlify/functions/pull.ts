import { serverDb } from '../lib/db';
import { json, passcodeError } from '../lib/http';
import { runPull } from '../lib/pull';

/**
 * POST /api/pull: "Pull now" from Settings. Regular functions get about 10 seconds, so this
 * one fetches numbers for 6; tap again (or wait for 6:00am) to fetch the rest of the history.
 */
export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const denied = passcodeError(req);
  if (denied) return denied;
  const db = serverDb();
  if (!db) return json({ error: 'Supabase is not configured on the server.' }, 500);
  const result = await runPull(db, 6_000);
  return json(result, result.ok ? 200 : 502);
};

export const config = { path: '/api/pull' };
