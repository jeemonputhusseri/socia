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
      expect(calls).toEqual(['gemini-3.6-flash', '', 'gemini-3-flash']);

      globalThis.fetch = vi.fn(async (url: string | URL | Request) => (String(url).includes(':generateContent') ? busy() : models())) as typeof fetch;
      await expect(geminiJson('k', 's', 'u')).rejects.toThrow(/Gemini is busy right now .*tried 3 models.*Try again in a minute/);
    } finally {
      globalThis.fetch = real;
    }
  });
});
