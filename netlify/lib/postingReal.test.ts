import { createClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostJob } from '../../src/postJob';
import { IgError } from './instagram';
import { realInsta, realStore } from './postingReal';

/** What went out, and what comes back, without a network. */
interface Call {
  method: string;
  url: URL;
  body: string;
}
let calls: Call[];
let answer: (c: Call) => unknown;
beforeEach(() => {
  calls = [];
  delete process.env.IG_TOKEN;
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body = init?.body;
    const call = { method: init?.method ?? 'GET', url, body: typeof body === 'string' ? body : body instanceof URLSearchParams ? body.toString() : '' };
    calls.push(call);
    const a = answer(call);
    if (a instanceof Error) throw a;
    return a instanceof Response ? a : new Response(JSON.stringify(a), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => vi.unstubAllGlobals());
const db = () => createClient<any, 'socia'>('https://db.test', 'key', { db: { schema: 'socia' }, auth: { persistSession: false } });
const bad = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('what Instagram is asked', () => {
  const connect = (ig: (c: Call) => unknown) => {
    answer = (c) => {
      if (c.url.host === 'db.test') return [{ name: 'ig_token', value: 'IGtest', updated_at: '2026-12-20T00:00:00Z', expires_at: null }];
      if (c.url.pathname.endsWith('/me')) return { user_id: '178', id: '9' };
      return ig(c);
    };
    return realInsta(db() as any);
  };
  const last = () => ({ path: calls.at(-1)!.url.pathname, method: calls.at(-1)!.method, body: Object.fromEntries(new URLSearchParams(calls.at(-1)!.body)) });

  it('a photo carries its address, caption and label in the body, and no words in the address', async () => {
    const ig = await connect(() => ({ id: '55' }));
    expect(await ig.photo('https://p.test/a.jpg?token=1&x=2', { caption: 'Hello 🌸\n#a', ai: true })).toBe('55');
    expect(last()).toEqual({ path: '/v27.0/178/media', method: 'POST', body: { image_url: 'https://p.test/a.jpg?token=1&x=2', caption: 'Hello 🌸\n#a', is_ai_generated: 'true', access_token: 'IGtest' } });
    expect(calls.at(-1)!.url.search).toBe('');
  });
  it('a slide has no caption and no label; the carousel has both', async () => {
    const ig = await connect(() => ({ id: '55' }));
    await ig.photo('https://p.test/a.jpg', { slide: true });
    expect(last().body).toEqual({ image_url: 'https://p.test/a.jpg', is_carousel_item: 'true', access_token: 'IGtest' });
    await ig.carousel(['1', '2'], 'Words', true);
    expect(last().body).toEqual({ media_type: 'CAROUSEL', children: '1,2', caption: 'Words', is_ai_generated: 'true', access_token: 'IGtest' });
    await ig.carousel(['1', '2'], 'Words', false);
    expect(last().body).not.toHaveProperty('is_ai_generated');
    await ig.publish('77');
    expect(last()).toMatchObject({ path: '/v27.0/178/media_publish', body: { creation_id: '77' } });
  });
  it('tells a clear no from an answer that got lost, and never shows the token', async () => {
    const said = async (reply: () => unknown) => {
      const ig = await connect(reply);
      return ig.publish('1').then(() => null, (e: IgError) => e);
    };
    expect(await said(() => bad(400, { error: { message: 'Bad thing with IGtest' } }))).toMatchObject({ unsure: false, message: 'Bad thing with <token>' });
    expect(await said(() => bad(500, { error: { message: 'x' } }))).toMatchObject({ unsure: true });
    expect(await said(() => bad(400, { error: { message: 'x', is_transient: true } }))).toMatchObject({ unsure: true });
    expect(await said(() => new Response('<html>', { status: 502 }))).toMatchObject({ unsure: true });
    expect(await said(() => new Error('cut off'))).toMatchObject({ unsure: true });
  });
  it('reads how many posts are left', async () => {
    const ig = await connect(() => ({ data: [{ quota_usage: 3, config: { quota_total: 100, quota_duration: 86400 } }] }));
    expect(await ig.quota()).toEqual({ used: 3, total: 100 });
  });
});

describe('what is kept', () => {
  const job = { id: 'a', photos: [] } as unknown as PostJob;
  it('saves only over the version it read', async () => {
    answer = () => [];
    const store = realStore(db() as any);
    expect(await store.put(job, '2026-12-27T15:00:00.123+00:00')).toBeNull(); // someone else saved first
    const { method, url, body } = calls[0];
    expect(method).toBe('PATCH');
    expect(url.searchParams.get('name')).toBe('eq.post:a');
    expect(url.searchParams.get('updated_at')).toBe('eq.2026-12-27T15:00:00.123+00:00');
    expect(Date.parse(JSON.parse(body).updated_at)).toBeGreaterThan(Date.parse('2026-12-27T15:00:00.123Z'));
  });
  it('the first one wins when two devices start together', async () => {
    answer = () => bad(409, { code: '23505', message: 'duplicate key' });
    expect(await realStore(db() as any).put(job, null)).toBeNull();
    answer = () => bad(500, { code: 'XX', message: 'down' });
    await expect(realStore(db() as any).put(job, null)).rejects.toThrow('Database: down');
  });
  it('makes its private folder with the first picture', async () => {
    let made = false;
    answer = (c) => {
      if (c.url.pathname.endsWith('/bucket')) {
        made = true;
        expect(JSON.parse(c.body)).toMatchObject({ public: false });
        return { name: 'socia-posting' };
      }
      return made ? { Key: 'k', Id: 'i' } : bad(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
    };
    expect(await realStore(db() as any).addPhoto(new Uint8Array([255, 216]))).toMatch(/^[0-9a-f-]{36}\.jpg$/);
    expect(made).toBe(true);
  });
});
