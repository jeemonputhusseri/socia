import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPackage, isRetryable } from './api';
import { sampleImage } from '../netlify/lib/sample';

describe('isRetryable', () => {
  it('retries busy, slow and garbled answers, never a used-up quota or a sign-in problem', () => {
    expect(isRetryable("Gemini is busy right now (Google's servers are overloaded; tried 3 models: 3.6-flash 503)")).toBe(true);
    expect(isRetryable('Gemini took too long to answer (tried 2 models)')).toBe(true);
    expect(isRetryable('The server took too long (usually Gemini being slow). Try again in a minute.')).toBe(true);
    expect(isRetryable('The AI answer did not match the expected shape twice. Try again.')).toBe(true);
    expect(isRetryable("Gemini's free limit is used up for the moment.")).toBe(false);
    expect(isRetryable('Server returned 401')).toBe(false);
  });
});

describe('createPackage with retry', () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });

  it('tries once more after a busy answer and tells the screen', async () => {
    let n = 0;
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('background')) return new Response('', { status: 404 }); // no background jobs here
      return ++n === 1 ? new Response(JSON.stringify({ error: 'Gemini is busy right now' }), { status: 502 }) : new Response(JSON.stringify(sampleImage), { status: 200 });
    }) as typeof fetch;
    const onRetry = vi.fn();
    const out = await createPackage({} as never, { retry: true, onRetry, pauseMs: 1 });
    expect(out.kind).toBe('image');
    expect(onRetry).toHaveBeenCalledOnce();
    expect(n).toBe(2);
  });

  it('does not retry a used-up quota', async () => {
    let n = 0;
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('background')) return new Response('', { status: 404 });
      n++;
      return new Response(JSON.stringify({ error: "Gemini's free limit is used up for the moment." }), { status: 502 });
    }) as typeof fetch;
    await expect(createPackage({} as never, { retry: true, pauseMs: 1 })).rejects.toThrow(/free limit/);
    expect(n).toBe(1);
  });
});

describe('createPackage in the background', () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });
  const poll = { firstMs: 1, everyMs: 1, startWithinMs: 30, maxMs: 2000 };

  it('starts a job, checks back until it is done, and never uses the quick path', async () => {
    const urls: string[] = [];
    let checks = 0;
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      urls.push(u.replace(/job=.*/, 'job=ID'));
      if (u.includes('create-background')) return new Response('', { status: 202 });
      if (u.includes('?job=')) return new Response(JSON.stringify(++checks < 3 ? { status: 'working' } : { status: 'done', result: sampleImage }), { status: 200 });
      return new Response(JSON.stringify({ error: 'quick path used' }), { status: 500 });
    }) as typeof fetch;
    const out = await createPackage({} as never, { poll });
    expect(out.kind).toBe('image');
    expect(urls).toEqual(['/.netlify/functions/create-background', '/api/create?job=ID', '/api/create?job=ID', '/api/create?job=ID']);
  });

  it('shows the job error as it is', async () => {
    globalThis.fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('create-background')
        ? new Response('', { status: 202 })
        : new Response(JSON.stringify({ status: 'error', error: 'Gemini is busy right now (tried 3 models).' }), { status: 200 }),
    ) as typeof fetch;
    await expect(createPackage({} as never, { poll })).rejects.toThrow(/busy right now/);
  });

  it('falls back to the quick path when the job never shows up', async () => {
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes('create-background')) return new Response('', { status: 202 });
      if (u.includes('?job=')) return new Response(JSON.stringify({ status: 'missing' }), { status: 200 });
      return new Response(JSON.stringify(sampleImage), { status: 200 });
    }) as typeof fetch;
    const out = await createPackage({} as never, { poll });
    expect(out.kind).toBe('image');
  });
});
