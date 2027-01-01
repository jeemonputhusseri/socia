import { describe, expect, it } from 'vitest';
import { checkPost } from './check';
import { creativeFor, DETAILS, sendToAsk } from './creative';
import { addDays } from './dates';
import { familyIn, NO_FAMILY } from './family';
import { ANGLES } from './fresh';
import { liveIdeas, unusedIdeas, type Idea } from './ideas';
import { myIdeas } from './myIdeas';
import { famousQuoteIdeas } from './quoteBank';
import { SCENE_BANK } from './scenes';
import { defaultSettings } from './settings';
import { viralThemeIdeas } from './viralBank';

describe('posts without family words', () => {
  it('finds them as whole words only, in any case', () => {
    expect(familyIn('For your Mom 🤍 and your sister, and MOM again')).toEqual(['mom', 'sister']);
    expect(familyIn('Call mum, dad, sis or bro. Your family’s here.')).toEqual(['mum', 'dad', 'sis', 'bro', 'family']);
    expect(familyIn('A moment in this season. Brown bread, a familiar song, a person you love.')).toEqual([]);
    expect(familyIn(NO_FAMILY).length).toBeGreaterThan(5);
  });

  it('keeps them out of every list a post is built from', () => {
    const days = Array.from({ length: 120 }, (_, i) => addDays('2027-01-01', i));
    const closing = days.map((d) => creativeFor(d, { ask: 'send', morning: true, format: 'reel' }).sendTo).filter(Boolean) as string[];
    expect(new Set(closing).size).toBe(6);
    const s = defaultSettings;
    const lists = [...closing.map(sendToAsk), ...DETAILS, ...ANGLES, ...SCENE_BANK.map((x) => x.scene), ...Object.values(s.asks), ...Object.values(s.askVariants ?? {}).flat(), ...(s.remakeBank ?? []).map((r) => r.line), s.captionTemplate];
    expect(lists.flatMap((t) => familyIn(t))).toEqual([]);
  });

  it('hides the ready-made ideas about family, and keeps your own', () => {
    const packs = [...famousQuoteIdeas(), ...viralThemeIdeas(), ...myIdeas()];
    const shown = unusedIdeas(packs);
    expect(shown.flatMap((i) => familyIn(`${i.text} ${i.note ?? ''}`))).toEqual([]);
    expect(packs.length - shown.length).toBe(10);
    const own: Idea = { id: 'b7c1', text: 'mom humming in the kitchen', source: 'text', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' };
    expect(liveIdeas([own])).toEqual([own]);
  });

  it('points one out in the check before posting, and never blocks the post', () => {
    const ctx = { morning: true, hashtagSet: [], hardDay: false, year: 2027 };
    const words = (t: string) => checkPost(t, ctx, defaultSettings).find((r) => r.id === 'words')!;
    expect(words('Good morning.\n\nFor your mom 🤍')).toMatchObject({ status: 'warn', detail: expect.stringContaining('"mom"') });
    expect(words('Good morning.\n\nFor your best friend 🤍').detail).not.toContain('family');
  });
});
