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

/**
 * Writes one package. With `retry`, a busy or slow moment gets a second try a few seconds later
 * (a fresh server call with its own time, which starts on a model that wasn't just busy).
 */
export async function createPackage(req: CreateRequest, opts: { retry?: boolean; onRetry?: () => void; pauseMs?: number } = {}): Promise<CreateResponse> {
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
