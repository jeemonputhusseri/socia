import { describe, expect, it } from 'vitest';
import { checkCards, readSeconds } from './cards';

describe('readSeconds', () => {
  it('allows a glance plus about 3 words a second, ignoring emoji', () => {
    expect(readSeconds('Good morning!')).toBe(1.3);
    expect(readSeconds('Smile. The little things are waiting for you today. 🌸')).toBe(3.6);
  });
});

describe('checkCards', () => {
  it('passes a well-timed 8 second reel', () => {
    expect(
      checkCards(
        [
          { from: 0, to: 5, text: 'Smile. The little things are waiting for you today.' },
          { from: 5, to: 8, text: 'Good morning!' },
        ],
        8,
      ),
    ).toEqual([]);
  });

  it('flags a late first card, a card too short to read, overlaps and overrun', () => {
    const issues = checkCards(
      [
        { from: 1, to: 2, text: 'Slow mornings are a quiet kind of luck for anyone.' },
        { from: 1.5, to: 10, text: 'Good morning!' },
      ],
      8,
    ).map((i) => i.message);
    expect(issues.some((m) => m.includes('first card appears at 1s'))).toBe(true);
    expect(issues.some((m) => m.includes('Card 1 is on screen 1.0s'))).toBe(true);
    expect(issues.some((m) => m.includes('overlap'))).toBe(true);
    expect(issues.some((m) => m.includes('clip is 8s'))).toBe(true);
  });
});
