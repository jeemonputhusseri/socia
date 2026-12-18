import { describe, expect, it } from 'vitest';
import { lockQuote, rateQuote, lineOverlap, withoutQuote } from './quoteMode';
import { sampleImage, sampleReel, sampleCarousel } from '../netlify/lib/sample';
import { reelPrompt, samplePackage } from '../netlify/functions/create';
import { quotePrompt } from '../netlify/lib/quoteReview';
import { buildRequest } from './brief';
import { defaultSettings } from './settings';
import { QuoteReview } from './contracts';

const Q = 'What is meant for you will not need to be chased.';

describe('My quote: instant rating', () => {
  it('rates a plain, warm line higher than a clichéd, fancy one', () => {
    const good = rateQuote('Your coffee is warm and the window is open. Start there.');
    const bad = rateQuote('Embrace the serene tapestry of life and never give up.');
    expect(good.score).toBeGreaterThan(bad.score);
    expect(bad.points.find((p) => p.label === 'Simple words')?.ok).toBe(false);
    expect(bad.points.find((p) => p.label === 'Fresh words')?.ok).toBe(false);
    expect(['Strong', 'Good', 'Needs work']).toContain(good.verdict);
  });

  it('catches a line too close to a recent post', () => {
    const r = rateQuote(Q, ['What is meant for you will never need chasing.']);
    expect(r.similarTo).toBeTruthy();
    expect(r.points.find((p) => p.label === 'New for your page')?.ok).toBe(false);
    expect(lineOverlap('Rain on the roof', 'Coffee by the window today')).toBe(0);
  });
});

describe('My quote: the line is kept word for word', () => {
  it('puts the quote back in hook 1, the cover card and the caption, once', () => {
    const fromGemini = { ...sampleReel, hooks: [{ line: 'What is meant for you will never be chased.', why: 'x' }, ...sampleReel.hooks], caption: `What is meant for you will never be chased.\n\nBody line.\n\n${Q}` };
    const out = lockQuote(fromGemini, Q);
    expect(out.hooks[0].line).toBe(Q);
    expect(out.hooks.length).toBeLessThanOrEqual(3);
    expect(out.cards[0].text).toBe(Q);
    expect(out.caption.split('\n')[0]).toBe(Q);
    expect(out.caption.split(Q).length - 1).toBe(1);
  });

  it('credits someone else\'s quote under it, on the photo and in the caption', () => {
    const out = lockQuote(sampleImage, 'Nature does not hurry, yet everything is done.', 'Lao Tzu');
    expect(out.textOnImage).toBe('Nature does not hurry, yet everything is done.\n~ Lao Tzu');
    expect(out.caption.split('\n').slice(0, 2)).toEqual(['Nature does not hurry, yet everything is done.', '~ Lao Tzu']);
  });

  it('caption test: keeps a lead line first and puts the quote right after it', () => {
    const fromGemini = { ...sampleReel, hooks: [{ line: 'What is meant for you will never be chased.', why: 'x' }, ...sampleReel.hooks], caption: `For everyone who had a long week ☕\n\nWhat is meant for you will never be chased.\n\nBody line.` };
    const out = lockQuote(fromGemini, Q, undefined, true);
    expect(out.caption).toBe(`For everyone who had a long week ☕\n\n${Q}\n\nBody line.`);
    // No lead line written: the quote leads as usual.
    expect(lockQuote({ ...sampleReel, caption: `${Q}\n\nBody line.` }, Q, undefined, true).caption.split('\n')[0]).toBe(Q);
  });

  it('leaves carousels alone and keeps the quote out of the cliché rewrite', () => {
    expect(lockQuote(sampleCarousel, Q)).toBe(sampleCarousel);
    expect(withoutQuote(`Keep going.\n${Q}`, 'Keep going.')).not.toContain('Keep going.');
  });

  it('builds the brief and prompt around the quote, for reels and images only', () => {
    const base = { date: '2026-12-16', settings: defaultSettings, posts: [], ask: 'send' as const, remakeOf: 'A past winner' };
    const reel = buildRequest({ ...base, format: 'reel', quote: `  ${Q} `, quoteBy: ' ' });
    expect(reel.quote).toBe(Q);
    expect(reel.quoteBy).toBeUndefined();
    expect(reel.remakeOf).toBeUndefined();
    expect(reel.formula).toBeUndefined();
    expect(reelPrompt(reel)).toContain(`THE CREATOR'S OWN QUOTE (locked`);
    expect(buildRequest({ ...base, format: 'carousel', quote: Q }).quote).toBeUndefined();
    const sample = samplePackage(reel);
    expect(sample.kind === 'reel' && sample.hooks[0].line).toBe(Q);
  });

  it('asks Gemini for no tweaks on someone else\'s quote, and clamps its score', () => {
    const request = buildRequest({ date: '2026-12-16', settings: defaultSettings, posts: [], ask: 'send', format: 'reel', quote: Q, quoteBy: 'Tagore' });
    expect(quotePrompt({ request, quote: Q, quoteBy: 'Tagore' })).toContain('return no tweaks');
    expect(QuoteReview.parse({ score: 14, verdict: 'ok' }).score).toBe(10);
  });
});
