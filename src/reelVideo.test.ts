import { describe, expect, it } from 'vitest';
import { clipRate, fitCards, shadeFor, shares, wordsAt, wrapLines } from './reelVideo';

const letters = (s: string) => s.length;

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

describe('white words on a bright clip', () => {
  const grey = (v: number) => new Uint8ClampedArray(Array.from({ length: 400 }, (_, i) => (i % 4 === 3 ? 255 : v)));
  it('leaves a dark clip alone, and darkens a white one until white stands out 3 to 1', () => {
    expect(shadeFor(grey(60))).toBe(0);
    const amount = shadeFor(grey(255));
    const left = 1 - amount + (amount * 18) / 255; // the warm brown laid over white
    const l = ((left + 0.055) / 1.055) ** 2.4;
    expect(1.05 / (l + 0.05)).toBeCloseTo(3, 1);
    expect(shadeFor(new Uint8ClampedArray())).toBe(0);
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
    expect(wordsAt(cards, 'Good morning!', 8, 0)).toEqual({ line: 'The hook', greeting: 'Good morning!' });
    expect(wordsAt(cards, 'Good morning!', 8, 5)).toEqual({ line: 'The second', greeting: '' });
    expect(wordsAt(cards, 'Good morning!', 8, 7.5)).toEqual({ line: 'The second', greeting: 'Good morning!' });
    const one = fitCards(two.slice(0, 1), 8);
    for (const t of [0, 4, 6.5, 7.96]) expect(wordsAt(one, 'Hi', 8, t)).toEqual({ line: 'The hook', greeting: 'Hi' });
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
