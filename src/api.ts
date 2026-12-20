import { CreateResponse, PostedReviewResult, QuoteReview, ReviewResult, type CreateRequest, type PostedReviewRequest, type QuoteReviewRequest, type ReviewRequest } from './contracts';
import { currentSession, freshSession, renewSession } from './supabase';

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

/**
 * Calls Socia's server with a sign-in that is still good: renewed first if it has run out, and
 * after a 401 renewed once more and tried again. Every server call goes through here.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  await freshSession().catch(() => null);
  const send = () => fetch(path, { ...init, headers: { ...authHeaders(), ...((init.headers as Record<string, string> | undefined) ?? {}) } });
  const res = await send();
  if (res.status !== 401 || !currentSession() || !(await renewSession().catch(() => false))) return res;
  return send();
}

/** Whether the server can be called at all from this device. */
export function canCallServer(): boolean {
  return !!currentSession() || !!getPasscode();
}

async function createOnce(req: CreateRequest): Promise<CreateResponse> {
  const res = await apiFetch('/api/create', { method: 'POST', body: JSON.stringify(req) });
  const data = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(data.error ?? `Server returned ${res.status}`);
  return CreateResponse.parse(data);
}

/** Worth one more go: Gemini busy or slow, or the answer came back in the wrong shape. Not a used-up quota. */
export function isRetryable(message: string): boolean {
  return /busy|too long|took too long|did not match|Server returned 50\d|Failed to fetch|network/i.test(message) && !/free limit/i.test(message);
}

/** The background job never started (no background functions here, e.g. local dev): use the quick path. */
export class NotStarted extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Poll {
  firstMs: number;
  everyMs: number;
  startWithinMs: number;
  maxMs: number;
}
const POLL: Poll = { firstMs: 4000, everyMs: 3000, startWithinMs: 20000, maxMs: 300000 };

/**
 * Full-thinking work (Create, Review again): starts a background job on the server (no 30-second
 * limit there), then checks back every few seconds until it is done.
 */
export async function inBackground<T>(fn: string, body: Record<string, unknown>, parse: (v: unknown) => T, poll: Poll = POLL): Promise<T> {
  const job = crypto.randomUUID();
  let res: Response;
  try {
    res = await apiFetch(`/.netlify/functions/${fn}`, { method: 'POST', body: JSON.stringify({ job, ...body }) });
  } catch {
    throw new NotStarted();
  }
  if (res.status !== 202) throw new NotStarted();

  const t0 = Date.now();
  let seen = false;
  await sleep(poll.firstMs);
  while (Date.now() - t0 < poll.maxMs) {
    const r = await apiFetch(`/api/create?job=${job}`).catch(() => null);
    const got = r ? ((await r.json().catch(() => null)) as { status?: string; result?: unknown; error?: string } | null) : null;
    if (r?.status === 401) throw new Error(got?.error ?? 'Sign in first (Settings > Account).');
    if (got?.status === 'done') return parse(got.result);
    if (got?.status === 'error') throw new Error(got.error ?? 'It failed. Try again.');
    if (got?.status === 'working') seen = true;
    else if (!seen && Date.now() - t0 > poll.startWithinMs) throw new NotStarted();
    await sleep(poll.everyMs);
  }
  throw new Error('It took over 5 minutes. Try again.');
}

const createInBackground = (req: CreateRequest, poll: Poll) => inBackground('create-background', { request: req }, (v) => CreateResponse.parse(v), poll);

/**
 * Review again: Gemini checks a hand-edited package against the page's rules and suggests exact
 * fixes. In the background with full thinking; the quick path when background jobs aren't there.
 */
export async function reviewPackage(payload: ReviewRequest, poll: Poll = POLL): Promise<ReviewResult> {
  try {
    return await inBackground('review-background', { payload }, (v) => ReviewResult.parse(v), poll);
  } catch (e) {
    if (!(e instanceof NotStarted)) throw e;
  }
  const res = await apiFetch('/api/review', { method: 'POST', body: JSON.stringify(payload) });
  const data = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(data.error ?? `Server returned ${res.status}`);
  return ReviewResult.parse(data);
}

/** Reviews a live post from what Instagram says (caption, cover, numbers): background first, then the quick path. */
export async function reviewPosted(payload: PostedReviewRequest, poll: Poll = POLL): Promise<PostedReviewResult> {
  try {
    return await inBackground('review-background', { payload }, (v) => PostedReviewResult.parse(v), poll);
  } catch (e) {
    if (!(e instanceof NotStarted)) throw e;
  }
  const res = await apiFetch('/api/review', { method: 'POST', body: JSON.stringify(payload) });
  const data = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(data.error ?? `Server returned ${res.status}`);
  return PostedReviewResult.parse(data);
}

/**
 * Writes one package: in the background with Gemini's full thinking, or (when background jobs
 * aren't available) through the quick 30-second path. With `retry`, a busy or slow moment on the
 * quick path gets a second try a few seconds later.
 */
export async function createPackage(
  req: CreateRequest,
  opts: { retry?: boolean; onRetry?: () => void; pauseMs?: number; poll?: Poll } = {},
): Promise<CreateResponse> {
  try {
    return await createInBackground(req, opts.poll ?? POLL);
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
    ? 'The server took too long (usually the AI being slow). Try again in a minute.'
    : `Server returned ${status}`;
}

/** My quote: Gemini's rating of a line before anything is written (quick, one call). */
export async function rateQuoteWithGemini(payload: QuoteReviewRequest): Promise<QuoteReview> {
  const res = await apiFetch('/api/quote', { method: 'POST', body: JSON.stringify(payload) });
  const data = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(data.error ?? `Server returned ${res.status}`);
  return QuoteReview.parse(data);
}
