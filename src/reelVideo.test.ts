import { describe, expect, it } from 'vitest';
import { clipRate, wrapLines } from './reelVideo';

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
