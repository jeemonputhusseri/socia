import { afterEach, describe, expect, it, vi } from 'vitest';

// A signed-in phone whose hour-long sign-in ran out while the app sat in the background.
const session = { token: 'old' };
vi.mock('./supabase', () => ({
  currentSession: () => ({ access_token: session.token }),
  freshSession: vi.fn(async () => ({ access_token: session.token })),
  renewSession: vi.fn(async () => {
    session.token = 'new';
    return true;
  }),
}));

import { apiFetch } from './api';
import { freshSession, renewSession } from './supabase';

describe('apiFetch', () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
    session.token = 'old';
    vi.clearAllMocks();
  });

  const seen: string[] = [];
  const server = () =>
    vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).authorization;
      seen.push(auth);
      return auth === 'Bearer new' ? new Response('{"ok":true}', { status: 200 }) : new Response('{"error":"Sign in"}', { status: 401 });
    }) as typeof fetch;

  it('checks the sign-in is fresh, and after a 401 renews it and tries once more', async () => {
    seen.length = 0;
    globalThis.fetch = server();
    const res = await apiFetch('/api/comments');
    expect(res.status).toBe(200);
    expect(freshSession).toHaveBeenCalledOnce();
    expect(renewSession).toHaveBeenCalledOnce();
    expect(seen).toEqual(['Bearer old', 'Bearer new']);
  });

  it('keeps the body and method on the second try', async () => {
    const fetchSpy = server();
    globalThis.fetch = fetchSpy;
    await apiFetch('/api/comments', { method: 'POST', body: '{"action":"reply"}' });
    const second = (fetchSpy as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[1][1];
    expect(second.method).toBe('POST');
    expect(second.body).toBe('{"action":"reply"}');
  });

  it('gives up after one renewal', async () => {
    vi.mocked(renewSession).mockResolvedValueOnce(false);
    globalThis.fetch = server();
    const res = await apiFetch('/api/comments');
    expect(res.status).toBe(401);
    expect(globalThis.fetch).toHaveBeenCalledOnce();
  });
});
