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
  let ranOut = false;
  if (bearer) {
    const allowed = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
    const db = serverDb();
    if (allowed && db) {
      const { data, error } = await db.auth.getUser(bearer);
      if (!error && data.user?.email?.toLowerCase() === allowed) return null;
      // An expired sign-in (the app renews it and tries again) is not someone else's account.
      ranOut = !!error;
    }
  }

  // Only the local dev server (vite.config.ts sets SOCIA_LOCAL) and tests run without sign-in.
  // NETLIFY isn't set inside deployed functions, so checking it left the live API open (found 20 Dec).
  if (isLocal()) {
    const passcode = process.env.APP_PASSCODE;
    if (!passcode || req.headers.get('x-app-passcode') === passcode) return null;
  }
  const error = !bearer
    ? 'Sign in first (Settings > Account).'
    : ranOut
      ? 'Your sign-in ran out. Pull down to try again, or sign in again under Settings.'
      : 'Your sign-in is not allowed here. Sign in with your own account.';
  return json({ error }, 401);
}

/** Pure on the environment: true only on the local dev server or under tests, never deployed. */
export function isLocal(env: Record<string, string | undefined> = process.env): boolean {
  if (env.AWS_LAMBDA_FUNCTION_NAME || env.DEPLOY_ID || env.SITE_ID) return false;
  return env.SOCIA_LOCAL === '1' || !!env.VITEST;
}
