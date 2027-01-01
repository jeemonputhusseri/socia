import { afterEach, describe, expect, it, vi } from 'vitest';
import clips from '../functions/clips';
import { findClips, toClips } from './clips';
import { searchWords } from './pixabay';

const at = (name: string) => `https://cdn.pixabay.com/video/2025/01/01/${name}`;
const copy = (name: string, width: number, height: number, mb: number) => ({ url: at(`${name}.mp4`), width, height, size: mb * 1e6, thumbnail: at(`${name}.jpg`) });
const hit = (id: number, videos: object, more: object = {}) => ({ id, pageURL: `https://pixabay.com/videos/id-${id}/`, tags: 'tea, steam', duration: 12, user: 'Asha', videos, ...more });
const upright = { large: copy('l', 2160, 3840, 40), medium: copy('m', 1080, 1920, 12), small: copy('s', 720, 1280, 5), tiny: copy('t', 540, 960, 2) };
const wide4k = { large: copy('wl', 3840, 2160, 60), medium: copy('wm', 1920, 1080, 14), small: copy('ws', 1280, 720, 6), tiny: copy('wt', 960, 540, 3) };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('toClips', () => {
  it('takes a copy sharp enough for 2K, and the lightest of all to look at', () => {
    const [c] = toClips([hit(1, upright)]);
    expect(c).toMatchObject({ id: 1, by: 'Asha', seconds: 12, upright: true, ai: false, file: at('l.mp4'), bytes: 40e6, preview: at('t.mp4'), picture: at('t.jpg') });
  });

  it('takes the lightest of the copies that are sharp enough, and the sharpest where none is', () => {
    const files = (videos: object) => toClips([hit(1, videos)]).map((c) => c.file);
    expect(files({ large: copy('l', 2160, 3840, 70), medium: copy('m', 1440, 2560, 30), small: copy('s', 1080, 1920, 12) })).toEqual([at('m.mp4')]);
    expect(files({ large: copy('l', 2160, 3840, 90), medium: copy('m', 1080, 1920, 12) })).toEqual([at('m.mp4')]); // the large one is too heavy
  });

  it('puts upright clips first and keeps a wide one only when its middle is sharp enough', () => {
    const wideHd = { ...wide4k, large: { url: '', width: 0, height: 0, size: 0, thumbnail: '' } };
    const list = toClips([hit(1, wide4k), hit(2, wideHd), hit(3, upright)]);
    expect(list.map((c) => [c.id, c.upright, c.file])).toEqual([[3, true, at('l.mp4')], [1, false, at('wl.mp4')]]);
  });

  it('leaves out clips that are too short, too heavy, odd, or kept somewhere else', () => {
    const heavy = { large: copy('h', 3840, 2160, 200), tiny: copy('t', 960, 540, 3) };
    const elsewhere = { medium: { ...copy('m', 1080, 1920, 9), url: 'https://example.com/m.mp4' } };
    expect(toClips([hit(1, upright, { duration: 2 }), hit(2, heavy), { id: 'x' }, null, hit(3, elsewhere), hit(4, upright, { pageURL: 'javascript:alert(1)' })])).toEqual([]);
  });

  it('says so when the tags name AI, and not for words that only hold the letters', () => {
    expect(toClips([hit(1, upright, { tags: 'coffee, ai generated' }), hit(2, upright, { tags: 'rain, air, fair art' })]).map((c) => c.ai)).toEqual([true, false]);
  });
});

describe('findClips', () => {
  const answer = (body: string, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

  it('never puts the key in an error', async () => {
    for (const [body, status] of [['[ERROR 400] Invalid or missing API key', 400], ['busy', 429], ['?', 500], ['not json', 200]] as const) {
      answer(body, status);
      const e = await findClips('SECRET', 'tea').catch((x: Error) => x);
      expect(e).toBeInstanceOf(Error);
      expect((e as Error).message).not.toContain('SECRET');
    }
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('https://pixabay.com/?key=SECRET'))));
    await expect(findClips('SECRET', 'tea')).rejects.toThrow('Pixabay did not answer');
  });

  it('names the key as the problem when Pixabay does', async () => {
    answer('[ERROR 400] Invalid or missing API key', 400);
    await expect(findClips('x', 'tea')).rejects.toThrow('PIXABAY_API_KEY');
  });
});

describe('GET /api/clips', () => {
  const ask = (q: string) => clips(new Request(`http://localhost/api/clips?q=${encodeURIComponent(q)}`));

  it('asks for words and for a key before it searches', async () => {
    vi.stubEnv('SUPABASE_URL', '');
    vi.stubEnv('PIXABAY_API_KEY', '');
    expect((await ask('  ')).status).toBe(400);
    expect((await ask('tea')).status).toBe(503);
  });

  it('gives back clips', async () => {
    vi.stubEnv('SUPABASE_URL', '');
    vi.stubEnv('PIXABAY_API_KEY', 'k');
    const fetched = vi.fn(async (_url: string) => new Response(JSON.stringify({ hits: [hit(1, upright)] })));
    vi.stubGlobal('fetch', fetched);
    const res = await ask('  Tea   Steam ');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { clips: unknown[] }).clips).toHaveLength(1);
    expect(new URL(fetched.mock.calls[0][0]).searchParams.get('q')).toBe('tea steam');
  });
});

it('keeps the search words short and tidy', () => {
  expect(searchWords(' Tea \n Steam ')).toBe('tea steam');
  expect(searchWords('a'.repeat(300))).toHaveLength(100);
});
