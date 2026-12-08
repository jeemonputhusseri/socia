import { CreateResponse, type CreateRequest } from './contracts';
import { currentSession } from './supabase';

const PASSCODE_KEY = 'socia.passcode';

export function getPasscode(): string {
  try {
    return localStorage.getItem(PASSCODE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setPasscode(value: string): void {
  try {
    localStorage.setItem(PASSCODE_KEY, value);
  } catch {
    /* private mode: the passcode just won't persist */
  }
}

/** Signed in: send the session. Either way, send the passcode too while it still exists. */
export function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  const token = currentSession()?.access_token;
  if (token) h.authorization = `Bearer ${token}`;
  const pass = getPasscode();
  if (pass) h['x-app-passcode'] = pass;
  return h;
}

/** Whether the server can be called at all from this device. */
export function canCallServer(): boolean {
  return !!currentSession() || !!getPasscode();
}

async function createOnce(req: CreateRequest): Promise<CreateResponse> {
  const res = await fetch('/api/create', { method: 'POST', headers: authHeaders(), body: JSON.stringify(req) });
  const data = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(data.error ?? `Server returned ${res.status}`);
  return CreateResponse.parse(data);
}

/** Worth one more go: Gemini busy or slow, or the answer came back in the wrong shape. Not a used-up quota. */
export function isRetryable(message: string): boolean {
  return /busy|too long|took too long|did not match|Server returned 50\d|Failed to fetch|network/i.test(message) && !/free limit/i.test(message);
}

/** The background job never started (no background functions here, e.g. local dev): use the quick path. */
class NotStarted extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Full-thinking Create: starts a background job on the server (no 30-second limit there), then
 * checks back every few seconds until it is done. Gemini may take a minute; that's fine here.
 */
async function createInBackground(req: CreateRequest, poll: { firstMs: number; everyMs: number; startWithinMs: number; maxMs: number }): Promise<CreateResponse> {
  const job = crypto.randomUUID();
  let res: Response;
  try {
    res = await fetch('/.netlify/functions/create-background', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ job, request: req }) });
  } catch {
    throw new NotStarted();
  }
  if (res.status !== 202) throw new NotStarted();

  const t0 = Date.now();
  let seen = false;
  await sleep(poll.firstMs);
  while (Date.now() - t0 < poll.maxMs) {
    const r = await fetch(`/api/create?job=${job}`, { headers: authHeaders() }).catch(() => null);
    const body = r ? ((await r.json().catch(() => null)) as { status?: string; result?: unknown; error?: string } | null) : null;
    if (r?.status === 401) throw new Error(body?.error ?? 'Sign in first (Settings > Account).');
    if (body?.status === 'done') return CreateResponse.parse(body.result);
    if (body?.status === 'error') throw new Error(body.error ?? 'Writing failed. Try again.');
    if (body?.status === 'working') seen = true;
    else if (!seen && Date.now() - t0 > poll.startWithinMs) throw new NotStarted();
    await sleep(poll.everyMs);
  }
  throw new Error('Writing took over 5 minutes. Try again.');
}

/**
 * Writes one package: in the background with Gemini's full thinking, or (when background jobs
 * aren't available) through the quick 30-second path. With `retry`, a busy or slow moment on the
 * quick path gets a second try a few seconds later.
 */
export async function createPackage(
  req: CreateRequest,
  opts: { retry?: boolean; onRetry?: () => void; pauseMs?: number; poll?: { firstMs: number; everyMs: number; startWithinMs: number; maxMs: number } } = {},
): Promise<CreateResponse> {
  try {
    return await createInBackground(req, opts.poll ?? { firstMs: 4000, everyMs: 3000, startWithinMs: 20000, maxMs: 300000 });
  } catch (e) {
    if (!(e instanceof NotStarted)) throw e;
  }
  try {
    return await createOnce(req);
  } catch (e) {
    if (!opts.retry || !isRetryable((e as Error).message)) throw e;
    opts.onRetry?.();
    await new Promise((r) => setTimeout(r, opts.pauseMs ?? 3000));
    return await createOnce(req);
  }
}

/** A reply with no JSON body: Netlify cut the function off (about 10 seconds) or it crashed. */
export function serverError(status: number): string {
  return status === 502 || status === 504
    ? 'The server took too long (usually Gemini being slow). Try again in a minute.'
    : `Server returned ${status}`;
}
