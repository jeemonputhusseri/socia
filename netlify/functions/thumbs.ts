import { serverDb } from '../lib/db';
import { authError, json } from '../lib/http';
import { Ig } from '../lib/instagram';
import { loadToken } from '../lib/pull';

/** GET /api/thumbs: picture addresses for your newest posts (signed in only). Nothing is stored. */
export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  const db = serverDb();
  if (!db) return json({ error: 'Supabase is not configured on the server.' }, 500);
  try {
    const ig = await Ig.connect((await loadToken(db)).token);
    return json({ at: new Date().toISOString(), thumbs: await ig.thumbs(100) });
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
};

export const config = { path: '/api/thumbs' };
