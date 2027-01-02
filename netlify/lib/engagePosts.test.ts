import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoveryNote, discoveryToken, engageFor, latestPost, parseLatest } from './engagePosts';
import * as drafts from './drafts';

vi.mock('./pull', () => ({ loadToken: async () => ({ token: 'EAAmain', updatedAt: '', expiresAt: null }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('parseLatest', () => {
  it('picks the newest post and keeps a photo picture but not a video file', () => {
    const resp = {
      business_discovery: {
        media: {
          data: [
            { id: '1', caption: 'Older', media_type: 'IMAGE', media_url: 'https://cdn/1.jpg', permalink: 'https://www.instagram.com/p/1/', timestamp: '2026-12-18T01:00:00+0000' },
            { id: '2', caption: 'Newest reel', media_type: 'VIDEO', media_url: 'https://cdn/2.mp4', permalink: 'https://www.instagram.com/reel/2/', timestamp: '2026-12-19T01:00:00+0000' },
          ],
        },
      },
    };
    const p = parseLatest(resp)!;
    expect(p.id).toBe('2');
    expect(p.caption).toBe('Newest reel');
    expect(p.permalink).toBe('https://www.instagram.com/reel/2/');
    expect(p.imageUrl).toBeUndefined();
    expect(parseLatest({ business_discovery: { media: { data: [resp.business_discovery.media.data[0]] } } })!.imageUrl).toBe('https://cdn/1.jpg');
  });

  it('is null with no posts, and drops links that are not https', () => {
    expect(parseLatest({})).toBeNull();
    expect(parseLatest({ business_discovery: { media: { data: [{ id: '3', media_type: 'IMAGE', media_url: 'javascript:x', permalink: 'http://x', timestamp: '2026-12-19' }] } } })).toMatchObject({ caption: '', permalink: undefined, imageUrl: undefined });
  });
});

describe('discovery', () => {
  it('needs a Facebook-login token', async () => {
    vi.stubEnv('IG_DISCOVERY_TOKEN', '');
    expect(discoveryToken('IGAAxyz')).toBeNull();
    expect(discoveryToken('EAAxyz')).toBe('EAAxyz');
    vi.stubEnv('IG_DISCOVERY_TOKEN', 'EAAother');
    expect(discoveryToken('IGAAxyz')).toBe('EAAother');
    vi.stubEnv('IG_DISCOVERY_TOKEN', '');
    const r = await latestPost('IGAAxyz', 'quotes.daily');
    expect(r.post).toBeNull();
    expect(r.note).toMatch(/Facebook-login token/);
  });

  it('explains what Instagram said in plain words', () => {
    expect(discoveryNote('Tried accessing nonexisting field (business_discovery) on node type (User)', 'x')).toMatch(/Facebook-login/);
    expect(discoveryNote('Invalid user id', 'someone')).toMatch(/@someone.*personal account/);
    expect(discoveryNote('Application request limit reached', 'x')).toMatch(/too many requests/);
    expect(discoveryNote('Error validating access token: Session has expired on Friday, 19-Feb-27', 'x')).toMatch(/run out/);
    expect(discoveryNote('weird', 'x')).toMatch(/Couldn't read @x/);
  });
});

describe('engageFor', () => {
  it('reads their latest post and writes for its caption and picture', async () => {
    vi.stubEnv('IG_DISCOVERY_TOKEN', '');
    const seen: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      seen.push(decodeURIComponent(url));
      if (url.includes('/me/accounts')) return new Response(JSON.stringify({ data: [{ instagram_business_account: { id: '178' } }] }));
      if (url.includes('business_discovery')) {
        return new Response(JSON.stringify({ business_discovery: { media: { data: [{ id: '5', caption: 'Be gentle with yourself today', media_type: 'IMAGE', media_url: 'https://cdn.example/5.jpg', permalink: 'https://www.instagram.com/p/5/', timestamp: '2026-12-19T01:00:00+0000' }] } } }));
      }
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } });
    });
    const spy = vi.spyOn(drafts, 'draftEngage').mockResolvedValue({ options: ['One 🌸', 'Two', 'Três'], english: { 'Três': 'Three' }, captionEnglish: 'Be kind' });
    const r = await engageFor({} as never, { page: 'quotes.daily', voice: 'v' }, 20000);
    expect(seen.some((u) => u.includes('178?') && u.includes('business_discovery.username(quotes.daily)'))).toBe(true);
    expect(spy.mock.calls[0][2]).toBe('Be gentle with yourself today');
    expect(spy.mock.calls[0][4]).toBe('data:image/jpeg;base64,AQID');
    expect(r).toMatchObject({ comment: 'One 🌸', english: { 'Três': 'Three' }, captionEnglish: 'Be kind', post: { id: '5', permalink: 'https://www.instagram.com/p/5/' } });
    expect(r.post).not.toHaveProperty('imageUrl');
  });

  it('uses your caption as is, without reading anything', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const spy = vi.spyOn(drafts, 'draftEngage').mockResolvedValue({ options: ['A'] });
    const r = await engageFor({} as never, { page: 'x', caption: 'Their words', voice: 'v' }, 20000);
    expect(f).not.toHaveBeenCalled();
    expect(spy.mock.calls[0][2]).toBe('Their words');
    expect(r).toEqual({ comment: 'A', options: ['A'], post: null });
  });
});
