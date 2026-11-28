import { describe, expect, it } from 'vitest';
import { aiTells, checkCaption, replaceTerms } from './check';
import { defaultSettings } from './settings';

const ctx = { morning: true, hashtagSet: defaultSettings.hashtagSets.sat, hardDay: false, year: 2026 };
const caption = (body: string, ask = 'Send this to someone who needs a softer start today 🤍') =>
  [body, '', 'Good morning. Wishing you a gentle Saturday ☀️', '', ask, '', ...defaultSettings.signOff.map((s) => s.replace('{year}', '2026')), '', defaultSettings.hashtagSets.sat.join(' ')].join('\n');

describe('AI-sounding words', () => {
  it('passes a real caption, and the five hashtags are not a "hashtag wall"', () => {
    const r = checkCaption(caption("If it's out of your control, let it be out of your mind too.\n\nSome days ask for less."), ctx, defaultSettings);
    expect(r.find((x) => x.id === 'ai-words')!.status).toBe('pass');
  });

  it('flags stock words in the body and offers a one-tap swap', () => {
    const text = caption('Let us delve into the tapestry of a slow morning.');
    const rule = checkCaption(text, ctx, defaultSettings).find((x) => x.id === 'ai-words')!;
    expect(rule.status).toBe('warn');
    expect(rule.detail).toMatch(/delve into/);
    const fixed = rule.fix!(text);
    expect(fixed).not.toMatch(/delve/i);
  });

  it('flags the "not just X, it\'s Y" pattern', () => {
    expect(aiTells(caption("It's not just coffee, it's a ritual."), defaultSettings).patterns.map((p) => p.id)).toContain('not-just');
  });

  it('never checks the ask line, so "tag someone who" as an ask is fine', () => {
    expect(aiTells(caption('Slow mornings are a quiet kind of luck.', 'Tag someone who needs a slow morning 🤍'), defaultSettings).patterns).toHaveLength(0);
  });

  it('keeps "journey", a proven theme on this page', () => {
    expect(aiTells(caption('Trust the journey, even on the slow days.'), defaultSettings).terms.map((t) => t.find)).not.toContain('journey');
  });

  it('keeps a capital letter when swapping at the start of a sentence', () => {
    expect(replaceTerms('Delve into the quiet.', [{ find: 'delve into', replace: 'look at' }])).toBe('Look at the quiet.');
  });
});
