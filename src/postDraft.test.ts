import { describe, expect, it } from 'vitest';
import { partsFor } from './postDraft';
import { draftIdOf, DraftPart, termsFor } from './reelDraft';

const set = (text: string) => ({ size: 90, lines: text.split(' | ').filter(Boolean) });
const clip = { from: 'phone', id: 'a', name: '' } as const;
const card = (text: string, from: number, to: number) => ({ text, from, to });

describe('a post’s reel in the full editor', () => {
  it('has one part for one clip, no longer than the clip, with the greeting under the words', () => {
    const [part, ...more] = partsFor({ cards: [card('Smile. | The little things.', 0, 8)], greeting: 'Good morning!' }, [{ clip, start: 1, seconds: 6 }], set);
    expect(more).toEqual([]);
    expect([part.start, part.seconds, part.clip]).toEqual([1, 5, clip]);
    expect(part.lines.map((l) => [l.text, l.at])).toEqual([['Smile.', 0], ['The little things.', 0.5], ['Good morning!', 1]]);
    expect(DraftPart.safeParse(part).success).toBe(true);
  });
  it('has a part for each set of words and each clip', () => {
    const cards = [card('One', 0, 3), card('Two', 3, 6)];
    expect(partsFor({ cards }, [], set).map((p) => [p.clip, p.lines.length])).toEqual([[null, 1], [null, 1]]);
    expect(partsFor({ cards: [cards[0]] }, [{ clip, start: 0, seconds: 9 }, { clip, start: 0, seconds: 9 }], set).map((p) => p.lines.length)).toEqual([1, 0]);
  });
  it('keeps the search words of its post, and a draft of its own has none', () => {
    const posts = [{ id: 'other' }, { id: 'p1', pkg: { pexels: ['window light', 'tea'] } }];
    expect(termsFor(draftIdOf('p1'), posts)).toEqual(['window light', 'tea']);
    expect(termsFor(draftIdOf('other'), posts)).toEqual([]);
    expect(termsFor('new-year', posts)).toEqual([]);
  });
  it('loses no words of a very long text', () => {
    const long = Array.from({ length: 11 }, (_, i) => `l${i}`).join(' | ');
    const [part] = partsFor({ cards: [card(long, 0, 8)], greeting: 'Hi' }, [], set);
    expect(part.lines).toHaveLength(8);
    expect(part.lines.map((l) => l.text).join(' ')).toContain('l9 l10');
  });
});
