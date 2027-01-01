import { afterEach, describe, expect, it, vi } from 'vitest';
import photos from '../functions/photos';
import { toPhotos } from './photos';

const url = (name: string) => `https://pixabay.com/get/${name}.jpg`;
const hit = (id: number, more: object = {}) => ({ id, pageURL: `https://pixabay.com/photos/id-${id}/`, tags: 'window, flowers', user: 'Asha', webformatURL: url(`s${id}`), largeImageURL: url(`l${id}`), imageWidth: 4000, imageHeight: 6000, ...more });
const ask = (query: string) => photos(new Request(`http://localhost/api/photos?${query}`));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('toPhotos', () => {
  it('takes the sharpest copy the key may have', () => {
    expect(toPhotos([hit(1), hit(2, { fullHDURL: url('hd2') })]).map((p) => p.file)).toEqual([url('l1'), url('hd2')]);
  });

  it('leaves out photos that are too narrow, odd, or kept somewhere else', () => {
    expect(toPhotos([hit(1, { imageWidth: 2000, imageHeight: 5000 }), { id: 'x' }, null, hit(2, { largeImageURL: 'https://example.com/a.jpg' }), hit(3, { pageURL: 'javascript:alert(1)' })])).toEqual([]);
  });

  it('marks AI, people and brands', () => {
    const list = toPhotos([hit(1, { isAiGenerated: true }), hit(2, { tags: 'tea, ai generated' }), hit(3, { tags: 'woman, window' }), hit(4, { tags: 'mango, germany, manor' })]);
    expect(list.map((p) => [p.ai, p.people])).toEqual([[true, false], [true, false], [false, true], [false, false]]);
  });
});

describe('GET /api/photos', () => {
  it('asks for words and for a key before it searches', async () => {
    vi.stubEnv('SUPABASE_URL', '');
    vi.stubEnv('PIXABAY_API_KEY', '');
    expect((await ask('q=')).status).toBe(400);
    expect((await ask('q=tea')).status).toBe(503);
  });

  it('asks Pixabay for upright photos', async () => {
    vi.stubEnv('SUPABASE_URL', '');
    vi.stubEnv('PIXABAY_API_KEY', 'k');
    const fetched = vi.fn(async (_url: string) => new Response(JSON.stringify({ hits: [hit(1)] })));
    vi.stubGlobal('fetch', fetched);
    expect(((await (await ask('q=Tea')).json()) as { photos: unknown[] }).photos).toHaveLength(1);
    const asked = new URL(fetched.mock.calls[0][0]);
    expect([asked.pathname, asked.searchParams.get('orientation'), asked.searchParams.get('safesearch')]).toEqual(['/api/', 'vertical', 'true']);
  });

  it('fetches a photo from Pixabay only, and only a photo', async () => {
    vi.stubEnv('SUPABASE_URL', '');
    const fetched = vi.fn(async (_url: string) => new Response('img', { headers: { 'content-type': 'image/jpeg' } }));
    vi.stubGlobal('fetch', fetched);
    for (const bad of ['https://example.com/a.jpg', 'https://pixabay.com.example.com/get/a.jpg', 'http://169.254.169.254/', 'https://pixabay.com/api/?key=1']) expect((await ask(`file=${encodeURIComponent(bad)}`)).status).toBe(502);
    expect(fetched).not.toHaveBeenCalled();
    const good = await ask(`file=${encodeURIComponent(url('l1'))}`);
    expect([good.status, good.headers.get('content-type'), await good.text()]).toEqual([200, 'image/jpeg', 'img']);
    fetched.mockImplementation(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    expect((await ask(`file=${encodeURIComponent(url('l1'))}`)).status).toBe(502);
  });
});
