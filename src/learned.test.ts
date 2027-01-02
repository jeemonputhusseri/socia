import { describe, expect, it } from 'vitest';
import { maybeForeign, replyIsForeign, replyKey } from './english';
import { changeOf, latestLearned, MOST_LEARNED } from './learned';

describe('learning from a changed comment', () => {
  it('remembers the suggestion next to what was sent, without names', () => {
    expect(changeOf('@some.one Peace for all', 'May peace open softly 🌿', '@some.one  Yes, we need peace ❤️')).toEqual({ to: 'Peace for all', was: 'May peace open softly 🌿', now: 'Yes, we need peace ❤️' });
  });
  it('has nothing to learn when it went out as suggested, or there was no suggestion', () => {
    expect(changeOf('Hi', 'Good morning ☀️', ' Good morning  ☀️ ')).toBeNull();
    expect(changeOf('Hi', undefined, 'My own words')).toBeNull();
    expect(changeOf('Hi', 'Good morning', ' ')).toBeNull();
  });
  it('sends the newest first, and only a few', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, at: `2027-01-${String(i + 1).padStart(2, '0')}`, to: '', was: 'a', now: `n${i}` }));
    const out = latestLearned(items);
    expect(out).toHaveLength(MOST_LEARNED);
    expect(out[0]).toEqual({ to: '', was: 'a', now: 'n11' });
  });
});

describe('which replies need English', () => {
  it('shows it for a reply in their language, also an old or a changed one', () => {
    expect(replyIsForeign('La mulți ani și ție. Fie ca acest an să-ți aducă pace și dimineți liniștite 🌸', true)).toBe(true);
    expect(replyIsForeign('Que la paz llegue a ti', true)).toBe(true);
    expect(replyIsForeign('Que así sea ❤️', false)).toBe(true);
  });
  it('does not ask for English replies', () => {
    expect(replyIsForeign('Keep your heart open. Good things will come in time 🌸', false)).toBe(false);
    expect(replyIsForeign('Peace begins at home — don’t rush ❤️☀️🙌🏻', false)).toBe(false);
    expect(replyIsForeign('Happy New Year to you too ❤️', true)).toBe(false);
  });
  it('asks again once the words change, and not for a space', () => {
    expect(replyKey('1', 'Así sea ')).toBe(replyKey('1', 'Así sea'));
    expect(replyKey('1', 'Así sea')).not.toBe(replyKey('1', 'Así será'));
    expect(replyKey('18164567065511962', 'x'.repeat(500)).length).toBeLessThan(60);
  });
});

describe('which comments may need English', () => {
  it('asks for other languages', () => {
    for (const t of ['LA MULTI ANI!', 'Que asi sea. Con la ayuda de Dios', 'Feliz Ano Novo! 💙', 'शुभ प्रभात', 'നന്ദി', 'Bom dia a todos', 'Buon Anno 2027 a tutti voi', 'صباح الخير', 'Guten Morgen']) expect(maybeForeign(t), t).toBe(true);
  });
  it('leaves English, names and emoji alone', () => {
    for (const t of ['🙌❤️', 'Amen 🙏', '@life.is.beautiful_._ 😊', 'Happy New Year❤️', 'Thank you Lord for a New Year. Amen ❤️', 'Good morning dear', 'So true', 'Same to you my friend', '@a_b thank you so much!', "It's what I needed today"]) expect(maybeForeign(t), t).toBe(false);
  });
});
