import { afterEach, describe, expect, it, vi } from 'vitest';
import { configuredModel, DEFAULT_MODEL, geminiJson, geminiReason } from './gemini';

const env = { ...process.env };
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
});

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

describe('gemini, the backup', () => {
  it('uses GEMINI_MODEL when set, else the default', () => {
    delete process.env.GEMINI_MODEL;
    expect(configuredModel()).toBe(DEFAULT_MODEL);
    process.env.GEMINI_MODEL = 'gemini-5-flash';
    expect(configuredModel()).toBe('gemini-5-flash');
  });

  it('returns the answer text from one call', async () => {
    const fetch = reply(200, { candidates: [{ content: { parts: [{ text: '{"ok":' }, { text: 'true}' }] } }] });
    vi.stubGlobal('fetch', fetch);
    expect(await geminiJson('k', 'system', 'user', { budgetMs: 5000 })).toBe('{"ok":true}');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('says why in plain words, without trying other models', async () => {
    const fetch = reply(503, { error: { message: 'overloaded' } });
    vi.stubGlobal('fetch', fetch);
    await expect(geminiJson('k', 's', 'u', { budgetMs: 5000 })).rejects.toThrow(/busy right now/);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(geminiReason(429, 'm')).toMatch(/free limit/);
    expect(geminiReason(404, 'gemini-4-carbon')).toMatch(/GEMINI_MODEL/);
    expect(geminiReason(400, 'm', 'Bad field')).toMatch(/Google says: Bad field/);
  });

  it('gives up when the time runs out', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('timed out', 'TimeoutError'))));
    await expect(geminiJson('k', 's', 'u', { budgetMs: 1000 })).rejects.toThrow(/too long/);
  });
});
