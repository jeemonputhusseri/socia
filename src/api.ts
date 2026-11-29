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

export async function createPackage(req: CreateRequest): Promise<CreateResponse> {
  const res = await fetch('/api/create', { method: 'POST', headers: authHeaders(), body: JSON.stringify(req) });
  const data = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(data.error ?? `Server returned ${res.status}`);
  return CreateResponse.parse(data);
}

/** A reply with no JSON body: Netlify cut the function off (about 10 seconds) or it crashed. */
export function serverError(status: number): string {
  return status === 502 || status === 504
    ? 'The server took too long (usually Gemini being slow). Try again in a minute.'
    : `Server returned ${status}`;
}
