import { serverDb } from '../lib/db';
import { authError, json } from '../lib/http';
import { sendToAll, vapidKeys } from '../lib/push';

/**
 * GET  /api/push   → the public key the app needs to subscribe (public by design).
 * POST /api/push   → sends a test notification to all your devices (signed in, or passcode).
 */
export default async (req: Request): Promise<Response> => {
  const db = serverDb();
  if (!db) return json({ error: 'Supabase is not configured on the server.' }, 500);

  if (req.method === 'GET') {
    try {
      return json({ publicKey: (await vapidKeys(db)).publicKey });
    } catch (e) {
      return json({ error: (e as Error).message }, 500);
    }
  }

  if (req.method !== 'POST') return json({ error: 'Use GET or POST.' }, 405);
  const denied = await authError(req);
  if (denied) return denied;
  try {
    const r = await sendToAll(db, { title: 'Socia notifications are on', body: 'This is how your 6:15am reminder will look.', url: '/?tab=plan', tag: 'test' });
    return json(r);
  } catch (e) {
    const msg = (e as Error).message;
    return json({ error: /push_subscriptions/.test(msg) ? `${msg}. Run supabase/migrations/0003_push.sql.` : msg }, 500);
  }
};

export const config = { path: '/api/push' };
