import { describe, expect, it, vi, afterEach } from 'vitest';
import { applyFix } from './reviewApply';
import { reviewPackage } from './api';
import { reconcile, type IgMediaRow } from './stats';
import { overusedWords } from './fresh';
import { sampleReel, sampleImage } from '../netlify/lib/sample';
import { reviewPrompt } from '../netlify/lib/packageReview';
import { buildRequest } from './brief';
import { defaultSettings } from './settings';
import type { CreateResponse } from './contracts';
import type { Post } from './db';

const reel = { ...sampleReel, cards: [...sampleReel.cards, { from: 6, to: 8, text: 'A second card' }] } as CreateResponse & { kind: 'reel' };

describe('applyFix', () => {
  it('changes a card in the package, leaving the caption alone', () => {
    const card = reel.cards[1].text;
    const out = applyFix(reel, 'Caption here', { where: 'card 2', problem: 'too long', find: card, replace: 'Shorter card' });
    expect(out.applied).toBe(true);
    expect((out.pkg as typeof reel).cards[1].text).toBe('Shorter card');
    expect(out.caption).toBe('Caption here');
    expect(reel.cards[1].text).toBe(card); // the original is untouched
  });

  it('changes the hook in use in both the hooks and the caption', () => {
    const hook = reel.hooks[0].line;
    const caption = `${hook}\n\nMore words.`;
    const out = applyFix(reel, caption, { where: 'hook 1', problem: 'filler', find: hook, replace: 'A better first line for you' });
    expect((out.pkg as typeof reel).hooks[0].line).toBe('A better first line for you');
    expect(out.caption.startsWith('A better first line for you')).toBe(true);
    expect((out.pkg as typeof reel).cards[0].text).toBe('A better first line for you'); // the cover shows it too
    const lead = applyFix(reel, `For the tired moms\n\n${hook}`, { where: 'hook 1', problem: 'x', find: hook, replace: 'New line' });
    expect(lead.caption).toBe('For the tired moms\n\nNew line');
  });

  it('prefers the caption for a caption fix, and says so when the text is gone', () => {
    const out = applyFix(reel, 'Slow down a little today.', { where: 'caption', problem: 'soft word', find: 'Slow down', replace: 'Take your time' });
    expect(out.caption).toBe('Take your time a little today.');
    const gone = applyFix(reel, 'nothing', { where: 'caption', problem: 'x', find: 'not there at all', replace: 'y' });
    expect(gone.applied).toBe(false);
  });

  it('keeps $ signs in the new text as they are', () => {
    const out = applyFix(reel, 'Costs 5', { where: 'caption', problem: 'x', find: 'Costs 5', replace: 'Costs $& more' });
    expect(out.caption).toBe('Costs $& more');
  });
});

describe('reviewPrompt', () => {
  it('sends the edited package and caption with the page rules, not the stock terms', () => {
    const request = buildRequest({ format: 'reel', date: '2026-12-10', settings: defaultSettings, posts: [], ask: 'send' });
    const p = reviewPrompt({ request, pkg: reel, caption: 'My edited caption' });
    expect(p).toContain('My edited caption');
    expect(p).toContain(reel.cards[0].text);
    expect(p).toContain('Respect the edits');
    expect(p).not.toContain('"pexels"');
    expect(p).toContain('Do not report those'); // what the app checks itself is not asked twice
  });
});

describe('reviewPackage', () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });
  it('runs in the background and returns the review', async () => {
    globalThis.fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('review-background')
        ? new Response('', { status: 202 })
        : new Response(JSON.stringify({ status: 'done', result: { verdict: 'small fixes', summary: 'Nearly there.', fixes: [{ where: 'card 2', problem: 'long', find: 'x', replace: 'y' }] } }), { status: 200 }),
    ) as typeof fetch;
    const r = await reviewPackage({} as never, { firstMs: 1, everyMs: 1, startWithinMs: 30, maxMs: 1000 });
    expect(r.verdict).toBe('small fixes');
    expect(r.fixes).toHaveLength(1);
    expect(r.good).toEqual([]);
  });
});

describe('as posted', () => {
  const media: IgMediaRow = {
    id: 'm1',
    posted_at: '2026-12-08T01:30:00+0000',
    media_type: 'VIDEO',
    product_type: 'REELS',
    permalink: 'https://www.instagram.com/reel/x',
    first_line: 'Edited on Instagram, the first line',
    caption: 'Edited on Instagram, the first line\n\nThe body as posted.',
    views: 100,
    reach: 80,
    likes: 5,
    comments: 0,
    shares: 2,
    saves: 1,
    insights_at: '2026-12-08T08:30:00Z',
  };
  const planned = { id: 'p1', date: '2026-12-08', time: '07:00', format: 'reel', theme: 'Calm', status: 'ready', firstLine: 'Socia line', caption: 'Socia line\n\nSocia body.' } as Post;

  it('keeps the caption as it went out on the post', () => {
    const [out] = reconcile([planned], [media]);
    expect(out.id).toBe('p1');
    expect(out.postedCaption).toBe(media.caption);
    expect(out.caption).toBe(planned.caption); // Socia's own stays, for reference
  });

  it('counts the posted words for repetition, not the planned ones', () => {
    const posts = Array.from({ length: 5 }, (_, i) => ({ ...planned, id: `p${i}`, date: `2026-12-0${i + 1}`, caption: 'planned lemon words', postedCaption: 'posted mango words' }) as Post);
    const words = overusedWords(posts, '2026-12-06');
    expect(words).toContain('mango');
    expect(words).not.toContain('lemon');
  });
});

void sampleImage;
