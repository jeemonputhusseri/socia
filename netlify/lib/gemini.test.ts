import { describe, expect, it } from 'vitest';
import { bestFlash } from './gemini';

describe('bestFlash: which model to use when the configured one is gone', () => {
  it('takes the newest stable gemini-N-flash', () => {
    expect(bestFlash(['gemini-2.5-flash', 'gemini-3-flash', 'gemini-3-pro', 'gemini-3-flash-lite'])).toBe('gemini-3-flash');
    expect(bestFlash(['gemini-2.0-flash', 'gemini-2.5-flash'])).toBe('gemini-2.5-flash');
  });

  it('falls back to a dated, -latest or preview Flash, never lite, image, tts or live', () => {
    expect(bestFlash(['gemini-3.5-flash-preview-11-2026', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-image', 'gemini-2.0-pro'])).toBe('gemini-3.5-flash-preview-11-2026');
    expect(bestFlash(['gemini-flash-latest', 'gemini-pro-latest'])).toBe('gemini-flash-latest');
    expect(bestFlash(['gemini-3-flash-tts', 'gemini-3-flash-live', 'gemini-3-pro'])).toBe('gemini-3-pro');
  });

  it('gives up cleanly when nothing fits', () => {
    expect(bestFlash([])).toBeNull();
    expect(bestFlash(['text-embedding-004'])).toBeNull();
  });
});

describe('rankModels: the order Create tries after a 404', () => {
  it('lists stable Flash newest first, then the rest, without special models', async () => {
    const { rankModels } = await import('./gemini');
    expect(rankModels(['gemini-2.5-flash', 'gemini-3-flash', 'gemini-3-flash-lite', 'gemini-flash-latest', 'gemini-3-pro', 'gemini-2.5-flash-image'])).toEqual([
      'gemini-3-flash',
      'gemini-2.5-flash',
      'gemini-flash-latest',
      'gemini-3-pro',
    ]);
  });
});

describe('geminiJson when Gemini is busy', () => {
  const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
  const busy = () => new Response(JSON.stringify({ error: { message: 'The model is overloaded.' } }), { status: 503 });
  const models = () =>
    new Response(JSON.stringify({ models: ['gemini-2.5-flash', 'gemini-3-flash', 'gemini-2.5-flash-lite'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) }), { status: 200 });

  it('switches to another model for this call, and says plainly when all are busy', async () => {
    const { vi } = await import('vitest');
    const { geminiJson } = await import('./gemini');
    const calls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      calls.push(u.replace(/.*models\/?/, '').replace(/:generateContent|\?.*/g, ''));
      if (!u.includes(':generateContent')) return models();
      return u.includes('gemini-3-flash') ? ok('{"a":1}') : busy();
    }) as typeof fetch;
    try {
      const got = await geminiJson('k', 's', 'u').catch((e) => `ERR ${(e as Error).message} ${JSON.stringify(calls)}`);
      expect(got).toBe('{"a":1}');
      expect(calls).toEqual(['gemini-3.8-flash', '', 'gemini-3-flash']);
      expect(calls.some((c) => c.includes('lite'))).toBe(false);

      globalThis.fetch = vi.fn(async (url: string | URL | Request) => (String(url).includes(':generateContent') ? busy() : models())) as typeof fetch;
      await expect(geminiJson('k', 's', 'u')).rejects.toThrow(/Gemini is busy right now .*tried \d models?: 3\.8-flash 503, .*Try again in a minute/);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('patient background calls', () => {
  const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
  const busy = () => new Response(JSON.stringify({ error: { message: 'The model is overloaded.' } }), { status: 503 });
  const models = () =>
    new Response(JSON.stringify({ models: ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.6-flash'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) }), { status: 200 });
  it('waits and goes round again when every model is busy, instead of failing', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    const { geminiJson, PATIENCE_MS } = await import('./gemini');
    const real = globalThis.fetch;
    const realTimeout = globalThis.setTimeout;
    // The waits between rounds pass at once in the test.
    globalThis.setTimeout = ((fn: () => void, ms?: number) => realTimeout(fn, PATIENCE_MS.includes(ms ?? -1) ? 0 : ms)) as typeof setTimeout;
    let generate = 0;
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      if (!String(url).includes(':generateContent')) return models();
      generate++;
      return generate <= 4 ? busy() : ok('{"a":2}');
    }) as typeof fetch;
    try {
      expect(await geminiJson('k', 's', 'u', { budgetMs: 200_000 })).toBe('{"a":2}');
      expect(generate).toBeGreaterThan(4);
      // A quick call still gets one round and says so.
      generate = 0;
      await expect(geminiJson('k', 's', 'u', { budgetMs: 20_000 })).rejects.toThrow(/busy/);
    } finally {
      globalThis.fetch = real;
      globalThis.setTimeout = realTimeout;
    }
  });
});

describe('busy fallbacks (Dec 2026 routing)', () => {
  const list = (names: string[]) =>
    new Response(JSON.stringify({ models: names.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) }), { status: 200 });

  it('skips aliases of the busy model and never offers a Lite model', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    const { busyFallbacks } = await import('./gemini');
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      list(['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']),
    ) as typeof fetch;
    try {
      const got = await busyFallbacks('k', ['gemini-3.6-flash']);
      expect(got).toEqual(['gemini-3.8-flash']); // flash-latest is 3.8 itself
      expect(got.some((m) => m.includes('lite'))).toBe(false);
      expect(got).not.toContain('gemini-3.5-flash'); // Google answers it with 3.6-flash, the busy one
    } finally {
      globalThis.fetch = real;
    }
  });

  it('says "too long" when every model only timed out', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    const { geminiJson } = await import('./gemini');
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      if (!String(url).includes(':generateContent')) return list(['gemini-3.6-flash', 'gemini-3.5-flash-lite']);
      throw new Error('aborted');
    }) as typeof fetch;
    try {
      await expect(geminiJson('k', 's', 'u', { fast: true, budgetMs: 9000 })).rejects.toThrow(/took too long .*3\.6-flash slow/);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe('thinkingFor', () => {
  it('thinks fully for real work; only the ping turns thinking down', async () => {
    const { thinkingFor } = await import('./gemini');
    expect(thinkingFor('gemini-3.8-flash', { thinking: 'low' })).toBeUndefined(); // the old "low" is ignored now
    expect(thinkingFor('gemini-3.5-flash-lite', { fast: true })).toEqual({ thinkingLevel: 'minimal' });
    expect(thinkingFor('gemini-flash-latest', { fast: true })).toEqual({ thinkingLevel: 'minimal' });
    expect(thinkingFor('gemini-2.0-flash', { fast: true })).toEqual({ thinkingBudget: 0 });
    expect(thinkingFor('gemini-3.6-flash', {})).toBeUndefined();
  });
});

describe('flash-latest is the newest Flash itself', () => {
  it('never uses it as the backup when 3.8 is slow: 3.6 is the different model', async () => {
    const { vi } = await import('vitest');
    vi.resetModules();
    const { busyFallbacks, realModel } = await import('./gemini');
    expect(realModel('gemini-flash-latest')).toBe('gemini-3.8-flash');
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ models: ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.6-flash'].map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })) }), { status: 200 }),
    ) as typeof fetch;
    try {
      expect(await busyFallbacks('k', ['gemini-3.8-flash'])).toEqual(['gemini-3.6-flash']);
    } finally {
      globalThis.fetch = real;
    }
  });
});
