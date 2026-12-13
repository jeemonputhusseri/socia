import { describe, expect, it } from 'vitest';
import { greetingOf, greetingOptions, greetingStyle, withoutGreeting } from './greetings';
import { sampleReel } from '../netlify/lib/sample';
import type { Post } from './db';

const reel = (date: string, greeting: string | undefined, views: number, shares: number): Post =>
  ({
    id: date,
    date,
    time: '07:00',
    format: 'reel',
    theme: 't',
    status: 'posted',
    pkg: { ...sampleReel, greeting },
    stats: { views, shares },
    created_at: '',
    updated_at: '',
    deleted_at: null,
  }) as unknown as Post;

describe('greetings', () => {
  it('knows the kinds of greeting', () => {
    expect(greetingStyle('Good morning!')).toBe('gm');
    expect(greetingStyle('Good morning, happy Sunday')).toBe('gm-day');
    expect(greetingStyle('Happy Sunday')).toBe('day');
    expect(greetingStyle('Merry Christmas')).toBe('festival');
    expect(greetingStyle('Hello, new day')).toBe('other');
  });

  it('reads the greeting from new packages and from the cover of older ones', () => {
    expect(greetingOf({ ...sampleReel, greeting: 'Happy Sunday' })).toBe('Happy Sunday');
    expect(greetingOf({ ...sampleReel, greeting: '' })).toBeUndefined();
    const old = { ...sampleReel, greeting: undefined, cards: [{ from: 0, to: 5, text: 'A line for you.\nGood morning!' }] };
    expect(greetingOf(old)).toBe('Good morning!');
    expect(withoutGreeting('A line for you.\nGood morning!')).toBe('A line for you.');
    expect(withoutGreeting('A line for you.\nand a second line')).toBe('A line for you.\nand a second line');
  });

  it('offers the day’s options with scores, best first, and a festival leads on its day', () => {
    const sunday = greetingOptions('2026-12-13', true, []);
    expect(sunday.map((o) => o.text)).toContain('Happy Sunday');
    expect(sunday[0].text.toLowerCase()).toContain('good morning');
    expect(sunday.every((o, i) => i === 0 || sunday[i - 1].score >= o.score)).toBe(true);
    expect(greetingOptions('2026-12-25', true, [])[0].text).toContain('Merry Christmas');
    // An evening post gets no "Good morning"
    expect(greetingOptions('2026-12-13', false, []).some((o) => /morning/i.test(o.text))).toBe(false);
  });

  it('uses this page’s numbers when there are enough, and marks greetings used lately', () => {
    const posts = [
      reel('2026-12-01', 'Happy Monday', 1000, 40),
      reel('2026-12-02', 'Happy Tuesday', 1000, 40),
      reel('2026-12-03', 'Happy Wednesday', 1000, 40),
      reel('2026-12-04', 'Good morning!', 1000, 10),
      reel('2026-12-05', 'Good morning!', 1000, 10),
      reel('2026-12-06', 'Good morning!', 1000, 10),
    ];
    const opts = greetingOptions('2026-12-13', true, posts);
    const day = opts.find((o) => o.text === 'Happy Sunday')!;
    const gm = opts.find((o) => o.text === 'Good morning!')!;
    expect(day.why.join(' ')).toMatch(/Your 3 reels with it/);
    expect(gm.why.join(' ')).toMatch(/Used on 3 of your last 5/);
    expect(day.score).toBeGreaterThan(gm.score);
  });
});

describe('splitCover', () => {
  it('moves an older reel’s greeting out of the cover and drops a greeting-only last card', async () => {
    const { splitCover } = await import('./greetings');
    const old = { ...sampleReel, greeting: undefined, cards: [{ from: 0, to: 5, text: 'A line for you.\nGood morning!' }, { from: 5, to: 8, text: 'Good morning!' }] };
    const out = splitCover(old) as typeof sampleReel;
    expect(out.greeting).toBe('Good morning!');
    expect(out.cards).toEqual([{ from: 0, to: 5, text: 'A line for you.' }]);
    expect(splitCover(sampleReel)).toBe(sampleReel); // already split
  });
});
