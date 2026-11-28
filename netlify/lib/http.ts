import { serverDb } from './db';

/** Small helpers shared by the Netlify functions. */

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/**
 * Who may call the API: the signed-in owner (a Supabase session whose email is ALLOWED_EMAIL),
 * or, until you remove APP_PASSCODE from Netlify, anyone holding the passcode.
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

  const passcode = process.env.APP_PASSCODE;
  if (passcode && req.headers.get('x-app-passcode') === passcode) return null;
  if (!passcode && !process.env.NETLIFY) return null; // local dev without a passcode
  return json({ error: bearer ? 'Your sign-in is not allowed here. Sign in with your own account.' : 'Sign in (Settings > Account) or set the passcode.' }, 401);
}
