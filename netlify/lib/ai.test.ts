import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiJson, aiMissing, cleanJson, effortFor } from './ai';

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ai', () => {
  it('reads the JSON out of a reply with fences or stray words', () => {
    expect(cleanJson('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(cleanJson('Here it is: {"a":[1,2]} Hope it helps.')).toBe('{"a":[1,2]}');
    expect(cleanJson('[{"id":"1"}]')).toBe('[{"id":"1"}]');
  });

  it('thinks lightly inside the 30-second limit and fully in background jobs', () => {
    expect(effortFor(22_000)).toBe('low');
    expect(effortFor(60_000)).toBe('medium');
    expect(effortFor(240_000)).toBe('high');
  });

  it('says what to set when no AI key is there', () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    expect(aiMissing()).toMatch(/ANTHROPIC_API_KEY/);
    process.env.ANTHROPIC_API_KEY = 'x';
    expect(aiMissing()).toBeNull();
  });

  it('falls back to Gemini when Claude is overloaded', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-claude';
    process.env.GEMINI_API_KEY = 'test-gemini';
    // The 3-second pause before the second try is skipped, so the test does not depend on the clock.
    const later = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => later(fn, ms === 3000 ? 0 : ms)) as typeof setTimeout);
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string | URL | Request) => {
      const u = String(url instanceof Request ? url.url : url);
      calls.push(u.includes('anthropic') ? 'claude' : 'gemini');
      if (u.includes('anthropic')) {
        return new Response(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }), { status: 529, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    expect(await aiJson('Return only JSON.', 'Return {"ok":true}', { budgetMs: 10_000 })).toBe('{"ok":true}');
    expect(calls).toEqual(['claude', 'claude', 'gemini']);
  });

  it('says why when Claude fails and there is no backup', async () => {
    process.env.ANTHROPIC_API_KEY = 'test-claude';
    delete process.env.GEMINI_API_KEY;
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }), { status: 401, headers: { 'content-type': 'application/json' } }),
    );
    await expect(aiJson('s', 'u', { budgetMs: 10_000 })).rejects.toThrow(/refused the key/);
  });
});
