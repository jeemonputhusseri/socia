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
    globalThis.fetch = vi.fn(async () =>
      ++n === 1 ? new Response(JSON.stringify({ error: 'Gemini is busy right now' }), { status: 502 }) : new Response(JSON.stringify(sampleImage), { status: 200 }),
    ) as typeof fetch;
    const onRetry = vi.fn();
    const out = await createPackage({} as never, { retry: true, onRetry, pauseMs: 1 });
    expect(out.kind).toBe('image');
    expect(onRetry).toHaveBeenCalledOnce();
    expect(n).toBe(2);
  });

  it('does not retry a used-up quota', async () => {
    let n = 0;
    globalThis.fetch = vi.fn(async () => {
      n++;
      return new Response(JSON.stringify({ error: "Gemini's free limit is used up for the moment." }), { status: 502 });
    }) as typeof fetch;
    await expect(createPackage({} as never, { retry: true, pauseMs: 1 })).rejects.toThrow(/free limit/);
    expect(n).toBe(1);
  });
});
