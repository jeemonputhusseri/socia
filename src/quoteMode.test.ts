import { describe, expect, it } from 'vitest';
import { checkQuote, lockQuote, lineOverlap, ownQuote, withoutQuote } from './quoteMode';
import { sampleImage, sampleReel, sampleCarousel } from '../netlify/lib/sample';
import { reelPrompt, samplePackage } from '../netlify/functions/create';
import { reviewPrompt, touchesQuote } from '../netlify/lib/packageReview';
import { buildRequest } from './brief';
import { defaultSettings } from './settings';

const Q = 'What is meant for you will not need to be chased.';

describe('My quote: the check while you type', () => {
  const status = (q: string, recent: string[] = [], by = '') => Object.fromEntries(checkQuote(q, recent, by).map((r) => [r.id, r.status]));
  it('passes a plain, warm line and points at tired, fancy words', () => {
    expect(status('Your coffee is warm and the window is open. Start there.')).toEqual({ 'first-line': 'pass', words: 'pass', new: 'pass' });
    expect(checkQuote('Embrace the serene tapestry of life and never give up.').find((r) => r.id === 'words')!.detail).toMatch(/"never give up".*"tapestry"/);
  });

  it('catches a line too close to a recent post', () => {
    expect(status(Q, ['What is meant for you will never need chasing.']).new).toBe('warn');
    expect(lineOverlap('Rain on the roof', 'Coffee by the window today')).toBe(0);
  });

  it("does not judge the words of someone else's quote", () => {
    expect(status('Embrace the serene tapestry of life and never give up.', [], 'Tagore').words).toBe('pass');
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

  it("the check knows the line is yours, also in a saved draft, and Claude may never change someone else's", () => {
    expect(ownQuote(sampleReel)).toBeUndefined();
    expect(ownQuote(lockQuote(sampleReel, Q))).toEqual({ quote: Q, by: undefined });
    expect(ownQuote(lockQuote(sampleImage, Q, 'Tagore'))).toEqual({ quote: Q, by: 'Tagore' });
    const base = { date: '2026-12-16', settings: defaultSettings, posts: [], ask: 'send' as const, format: 'reel' as const, quote: Q };
    const mine = { request: buildRequest(base), pkg: sampleReel, caption: Q };
    const theirs = { ...mine, request: buildRequest({ ...base, quoteBy: 'Tagore' }) };
    expect(reviewPrompt(mine)).toContain("the creator's own line");
    expect(reviewPrompt(theirs)).toContain('Never change a word of it');
    expect([touchesQuote(mine, Q), touchesQuote(theirs, Q), touchesQuote(theirs, 'meant for you'), touchesQuote(theirs, 'Another line.')]).toEqual([false, true, true, false]);
  });
});
