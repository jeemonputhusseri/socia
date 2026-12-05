import { serverDb } from './db';

/** Small helpers shared by the Netlify functions. */

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/**
 * Who may call the API: only the signed-in owner (a Supabase session whose email is ALLOWED_EMAIL).
 * The old shared passcode no longer opens anything, even if APP_PASSCODE is still set in Netlify.
 * Returns an error Response to send back, or null when the caller may continue.
 */
export async function authError(req: Request): Promise<Response | null> {
  const bearer = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (bearer) {
    const allowed = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
    const db = serverDb();
    if (allowed && db) {
      const { data, error } = await db.auth.getUser(bearer);
      if (!error && data.user?.email?.toLowerCase() === allowed) return null;
    }
  }

  // Local development (not on Netlify) with a passcode set: still accepted there, never online.
  const passcode = process.env.APP_PASSCODE;
  if (!process.env.NETLIFY && (!passcode || req.headers.get('x-app-passcode') === passcode)) return null;
  return json({ error: bearer ? 'Your sign-in is not allowed here. Sign in with your own account.' : 'Sign in first (Settings > Account).' }, 401);
}
