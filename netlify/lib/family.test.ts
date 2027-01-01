import { afterEach, describe, expect, it, vi } from 'vitest';

const answers: unknown[] = [];
const asked: { system: string; user: string }[] = [];
vi.mock('./ai', () => ({
  aiMissing: () => null,
  aiJson: async (system: string, user: string) => {
    asked.push({ system, user });
    return JSON.stringify(answers.shift());
  },
}));

import { carouselPrompt, reelPrompt, systemPrompt, writePackage, writtenText } from '../functions/create';
import { buildRequest } from '../../src/brief';
import { familyIn } from '../../src/family';
import { defaultSettings } from '../../src/settings';
import { sampleCarousel, sampleImage, sampleReel, sampleStory } from './sample';

afterEach(() => {
  answers.length = 0;
  asked.length = 0;
});

const brief = (over: object = {}) => ({ ...buildRequest({ date: '2027-01-05', format: 'reel', settings: defaultSettings, posts: [], ask: 'send' }), idea: undefined, quote: undefined, ...over }) as never;
const withMom = { ...sampleReel, caption: `${sampleReel.caption}\n\nFor your mom 🤍` };

describe('the writer and family words', () => {
  it('is told the rule, and its samples keep it', () => {
    expect(systemPrompt(brief())).toContain('Never mention family members');
    for (const p of [reelPrompt, carouselPrompt]) expect(familyIn(p(brief()))).toEqual([]);
    for (const p of [sampleReel, sampleImage, sampleCarousel, sampleStory]) expect(familyIn(writtenText(p))).toEqual([]);
  });

  it('writes the post again once when a family word slipped in', async () => {
    answers.push(withMom, sampleReel);
    const out = await writePackage(brief(), { budgetMs: 100_000 });
    expect(asked).toHaveLength(2);
    expect(asked[1].user).toContain('these family words: "mom"');
    expect(familyIn(writtenText(out))).toEqual([]);
  });

  it('tries twice, also when an old idea names one', async () => {
    answers.push(withMom, withMom, sampleReel);
    const out = await writePackage(brief({ idea: 'Call your parents today.' }), { budgetMs: 100_000 });
    expect(asked).toHaveLength(3);
    expect(familyIn(writtenText(out))).toEqual([]);
  });

  it('leaves one in the creator\'s own quote', async () => {
    answers.push(sampleReel);
    const out = await writePackage(brief({ quote: 'My mom was right about the small things.' }), { budgetMs: 100_000 });
    expect(asked).toHaveLength(1);
    expect(writtenText(out)).toContain('My mom was right');
  });
});
