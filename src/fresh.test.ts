import { describe, expect, it } from 'vitest';
import { ANGLES, angleFor, dayWish, overusedWords } from './fresh';
import { addDays } from './dates';
import { buildRequest } from './brief';
import { defaultSettings } from './settings';
import type { Post } from './db';

const post = (date: string, caption: string): Post => ({ id: date, date, time: '07:00', format: 'reel', status: 'posted', caption }) as unknown as Post;

describe('angleFor', () => {
  it('gives every day of a month a different message', () => {
    const days = Array.from({ length: ANGLES.length }, (_, i) => angleFor(addDays('2026-12-01', i)));
    expect(new Set(days).size).toBe(ANGLES.length);
  });
});

describe('dayWish', () => {
  it('changes day to day, and each weekday cycles through different wishes', () => {
    const week = Array.from({ length: 7 }, (_, i) => dayWish(addDays('2026-12-07', i)).replace(/ \w+day$/, ''));
    expect(new Set(week).size).toBe(7);
    const mondays = Array.from({ length: 8 }, (_, i) => dayWish(addDays('2026-12-07', i * 7)));
    expect(new Set(mondays).size).toBe(8);
    expect(mondays.every((w) => w.includes('Monday'))).toBe(true);
  });
});

describe('overusedWords', () => {
  const posts = [
    post('2026-12-01', 'A soft light on the window.\n\nGood morning. Wishing you a gentle Tuesday\n\nFind beauty in the little things\n#calm'),
    post('2026-12-02', 'Let the soft hours carry you.\n\nGood morning. Wishing you a gentle Wednesday'),
    post('2026-12-03', 'Soft steps are still steps. Calm is enough.'),
    post('2026-12-04', 'Kindness grows in soft places, calm ones too.'),
    post('2026-12-05', 'Let go of the race. Calm is allowed.'),
  ];
  it('finds words most recent captions share, not the greeting, sign-off, hashtags or search words', () => {
    const got = overusedWords(posts, '2026-12-06', ['calm'], ['Find beauty in the little things']);
    expect(got[0]).toBe('soft');
    expect(got).not.toContain('gentle'); // only in the app's greeting line
    expect(got).not.toContain('calm'); // a search word: meant to repeat
    expect(got).not.toContain('beauty'); // sign-off
  });
  it('stays quiet with too few posts', () => {
    expect(overusedWords(posts.slice(0, 3), '2026-12-06')).toEqual([]);
  });
});

describe('buildRequest freshness', () => {
  it('sends a message angle and rested words, but lets an idea lead', () => {
    const posts = Array.from({ length: 5 }, (_, i) => post(addDays('2026-12-01', i), 'Soft mornings and soft cups, every single day.'));
    const req = buildRequest({ format: 'reel', date: '2026-12-10', settings: defaultSettings, posts, ask: 'send' });
    expect(req.angle).toBe(angleFor('2026-12-10'));
    expect(req.restWords).toContain('soft');
    expect(buildRequest({ format: 'reel', date: '2026-12-10', settings: defaultSettings, posts, ask: 'send', idea: 'my idea' }).angle).toBeUndefined();
  });
});
