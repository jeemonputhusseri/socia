import { describe, expect, it } from 'vitest';
import { MOVE_KEYS } from './reelDraft';
import { ALL_IN, clipRate, comingAt, fitCards, greetingSize, piecesOf, setQuote, shares, versionInk, wordless, wordsAt, wrapLines } from './reelVideo';

const letters = (s: string) => s.length;

it('counts as wordless only when nothing at all is written on the video', () => {
  const none = { cards: [], greeting: '', handle: '', look: 'classic', ink: 'plain-light', shadow: 'strong', move: 'none' } as const;
  expect(wordless({ ...none, cards: [] })).toBe(true);
  expect(wordless({ ...none, cards: [], handle: '@page' })).toBe(false);
  expect(wordless({ ...none, cards: [{ text: 'Smile.', from: 0, to: 3 }] })).toBe(false);
});

describe('reel text', () => {
  it('leaves no word alone on the last line', () => {
    const lines = wrapLines('Smile. The little things are waiting for you today.', 24, letters);
    expect(lines.join(' ')).toBe('Smile. The little things are waiting for you today.');
    expect(lines).toHaveLength(3);
    expect(lines.at(-1)!.split(' ').length).toBeGreaterThan(1);
  });
  it('keeps your own line breaks, one long word, and nothing', () => {
    expect(wrapLines('One\nTwo three', 40, letters)).toEqual(['One', 'Two three']);
    expect(wrapLines('Unbelievablylong', 5, letters)).toEqual(['Unbelievablylong']);
    expect(wrapLines('  ', 20, letters)).toEqual([]);
  });
  it('sets a very long text without hanging', () => {
    const long = 'Slow mornings are a gift you can give yourself today. '.repeat(12).trim();
    expect(wrapLines(long, 24, letters).join(' ')).toBe(long);
  });
});

describe('where the lines break', () => {
  it('breaks at a pause, and not after a small word', () => {
    expect(wrapLines('Slow your morning, there is no rush', 20, letters)).toEqual(['Slow your morning,', 'there is no rush']);
    const lines = wrapLines('You do not need a map to start following your heart', 22, letters);
    for (const l of lines.slice(0, -1)) expect(l).not.toMatch(/ (a|to|your|not)$/);
    expect(lines.join(' ')).toBe('You do not need a map to start following your heart');
    expect(Math.max(...lines.map(letters))).toBeLessThanOrEqual(22);
  });
});

describe('how the words come in', () => {
  const one = [{ text: 'You are doing better than you think, one small step at a time.', from: 0, to: 5 }];
  const two = [{ ...one[0], to: 4 }, { text: 'Keep going.', from: 4, to: 8 }];
  const shown = (c: ReturnType<typeof comingAt>) => c.alpha * (c.each ? Math.min(...c.each) : 1);
  it('has every word on the first picture, which is the cover, and then brings them in', () => {
    for (const move of MOVE_KEYS) {
      expect(comingAt(one, 5, 0, 'classic', move), move).toEqual(ALL_IN);
      if (move === 'none') continue;
      expect(shown(comingAt(one, 5, 1 / 30, 'classic', move)), move).toBeLessThan(0.3);
    }
  });
  it('has all of them there by half of their time, also in a short reel, and they stay to the end', () => {
    for (const move of MOVE_KEYS)
      for (const seconds of [2, 5, 15])
        for (const t of [seconds / 2, seconds - 0.01]) expect(shown(comingAt([{ ...one[0], to: seconds }], seconds, t, 'classic', move)), `${move} ${seconds}`).toBeGreaterThan(0.99);
  });
  it('takes the words away before the next ones come, and never with no animation', () => {
    expect(shown(comingAt(two, 8, 3.99, 'classic', 'rise'))).toBeLessThan(0.05);
    expect(shown(comingAt(two, 8, 4.01, 'classic', 'rise'))).toBeLessThan(0.1);
    expect(shown(comingAt(two, 8, 7.99, 'classic', 'rise'))).toBe(1);
    expect(comingAt(two, 8, 3.99, 'classic', 'none')).toEqual(ALL_IN);
  });
  it('brings the greeting in after the line under it, and with the line above it', () => {
    expect(comingAt(one, 5, 0.3, 'classic', 'rise').greeting).toBe(0);
    expect(comingAt(one, 5, 2.5, 'classic', 'rise').greeting).toBeGreaterThan(0.99);
    expect(comingAt(one, 5, 0.3, 'soft', 'rise').greeting).toBeGreaterThan(0.5);
    expect(comingAt(two, 8, 5, 'soft', 'rise').greeting).toBe(1);
  });
  it('cuts a line into words or letters, and an emoji is one letter', () => {
    expect(piecesOf('Smile today', 'words')).toEqual(['Smile ', 'today']);
    expect(piecesOf('Hi ☀️', 'typed')).toEqual(['H', 'i', ' ', '☀️']);
    expect(piecesOf('Hi', 'rise')).toEqual([]);
  });
});

describe('the clip rate', () => {
  /** Pictures seen, by number; `lost` of them never counted by a busy phone. */
  const seen = (fps: number, numbers: number[], lost = 0) => numbers.map((n, i) => ({ time: n / fps, count: n + 1 - Math.round((lost * i) / numbers.length) }));
  const all = Array.from({ length: 15 }, (_, i) => i);
  it('finds the usual rates', () => {
    for (const fps of [24, 25, 30]) expect(clipRate(seen(fps, all))).toBe(fps);
    expect(clipRate(seen(29.97, all))).toBe(30);
  });
  it('finds them when the browser reported only a few pictures', () => {
    expect(clipRate([{ time: 0.9167, count: 23 }, { time: 1.9167, count: 47 }])).toBe(24); // seen on 27 Dec 2026
    expect(clipRate(seen(30, [0, 14, 31]))).toBe(30);
  });
  it('uses the gaps when the count is short', () => {
    expect(clipRate(seen(24, [0, 5, 9, 16, 21], 8))).toBe(24);
    expect(clipRate(seen(30, [0, 4, 7, 11, 18], 6))).toBe(30);
  });
  it('halves a fast clip, and falls back to 30', () => {
    expect(clipRate(seen(60, all))).toBe(30);
    expect(clipRate(seen(50, [0, 7, 21, 33, 48]))).toBe(25);
    expect(clipRate([])).toBe(30);
    expect(clipRate(seen(24, [0, 1]))).toBe(30);
    expect(clipRate([0, 0.031, 0.079, 0.102, 0.151, 0.178].map((time, count) => ({ time, count })))).toBe(30);
  });
});

describe('the cards on the reel', () => {
  const two = [{ from: 0, to: 5, text: 'The hook' }, { from: 5, to: 8, text: 'The second' }];
  it('shows the first card from the first picture and the last one to the end', () => {
    expect(fitCards([{ from: 0.2, to: 6, text: ' One ' }], 8)).toEqual([{ from: 0, to: 8, text: 'One' }]);
    expect(fitCards(two, 10)).toEqual([{ from: 0, to: 5, text: 'The hook' }, { from: 5, to: 10, text: 'The second' }]);
  });
  it('shortens every card alike for a short clip, and drops empty ones', () => {
    expect(fitCards(two, 4)).toEqual([{ from: 0, to: 2.5, text: 'The hook' }, { from: 2.5, to: 4, text: 'The second' }]);
    expect(fitCards([{ from: 0, to: 3, text: ' ' }], 8)).toEqual([]);
  });
  it('keeps the greeting under the hook, and brings it back for the last second', () => {
    const cards = fitCards(two, 8);
    expect(wordsAt(cards, 'Good morning!', 8, 0, 'classic')).toEqual({ line: 'The hook', greeting: 'Good morning!' });
    expect(wordsAt(cards, 'Good morning!', 8, 5, 'classic')).toEqual({ line: 'The second', greeting: '' });
    expect(wordsAt(cards, 'Good morning!', 8, 7.5, 'classic')).toEqual({ line: 'The second', greeting: 'Good morning!' });
    expect(wordsAt(cards, 'Good morning!', 8, 5, 'soft').greeting).toBe('Good morning!'); // above the quote: it stays
    const one = fitCards(two.slice(0, 1), 8);
    for (const t of [0, 4, 6.5, 7.96]) expect(wordsAt(one, 'Hi', 8, t, 'classic')).toEqual({ line: 'The hook', greeting: 'Hi' });
  });
});

describe('joining clips', () => {
  it('uses all of short clips, and a fair part of long ones', () => {
    expect(shares([8])).toEqual([8]);
    expect(shares([25])).toEqual([10]);
    expect(shares([3, 3])).toEqual([3, 3]);
    expect(shares([20, 2, 20])).toEqual([4, 2, 4]);
    expect(shares([])).toEqual([]);
  });
});

describe('setting the quote', () => {
  const wide = (s: string, size: number) => s.length * size * 0.5; // about as wide as the real letters
  it('takes the largest size that fits three lines', () => {
    const { size, lines } = setQuote('Smile. The little things are waiting for you today.', 860, wide);
    expect(lines).toHaveLength(3);
    expect(size).toBeGreaterThanOrEqual(90);
  });
  it('makes the letters smaller to stay on three lines', () => {
    const { size, lines } = setQuote('The right people never make you feel like you are too much to love.', 860, wide);
    expect(lines).toHaveLength(3);
    expect(size).toBeGreaterThanOrEqual(68);
    expect(size).toBeLessThan(80);
  });
  it('goes to four lines before the letters get small', () => {
    const { size, lines } = setQuote('You are allowed to start this day slowly and still be proud of yourself tonight.', 860, wide);
    expect(lines).toHaveLength(4);
    expect(size).toBeGreaterThanOrEqual(76);
  });
  it('never runs past the width', () => {
    for (const q of ['Smile.', 'Extraordinarily unbelievable compassionately', 'one '.repeat(40)]) {
      const { size, lines } = setQuote(q, 860, wide);
      expect(Math.max(...lines.map((l) => wide(l, size)))).toBeLessThanOrEqual(860);
    }
    expect(setQuote('', 860, wide).lines).toEqual([]);
  });
  it('gives the modern version plain letters, as light or as deep as the pick', () => {
    expect(['classic', 'modern', 'soft'].map((l) => versionInk(l as 'soft', 'rose-deep'))).toEqual(['rose-deep', 'plain-deep', 'rose-deep']);
    expect(versionInk('modern', 'blue-light')).toBe('plain-light');
  });
  it('keeps the greeting no louder than the quote', () => {
    expect([96, 86, 60, 44].map(greetingSize)).toEqual([92, 90, 64, 64]);
  });
});
