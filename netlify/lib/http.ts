/** Small helpers shared by the Netlify functions. */

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/**
 * Until login lands, a shared passcode keeps strangers off the API.
 * Returns an error Response to send back, or null when the caller may continue.
 */
export function passcodeError(req: Request): Response | null {
  const passcode = process.env.APP_PASSCODE;
  if (!passcode && process.env.NETLIFY) return json({ error: 'APP_PASSCODE is not set on the server.' }, 500);
  if (passcode && req.headers.get('x-app-passcode') !== passcode) {
    return json({ error: 'Wrong or missing passcode. Set it in Settings.' }, 401);
  }
  return null;
}
