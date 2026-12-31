import { describe, expect, it } from 'vitest';
import { followersReachedPct, growthRows, growthSummary, type Growth } from './growth';
import { growthWindows, readGrowth } from '../netlify/lib/growth';
import { parseSplit } from '../netlify/lib/instagram';
import { playbookTargets } from './targets';

const week = (w: string, follows: number | null, unfollows: number | null, reachNew: number | null, partial = false) => ({ week: w, follows, unfollows, reachNew, reachFollowers: 4000, partial });

describe('growth windows', () => {
  it('runs IST Monday to Monday, newest first, the current week ending now', () => {
    // Sat 19 Dec 2026, 3pm IST
    const now = new Date('2026-12-19T09:30:00Z');
    const w = growthWindows(now, 3);
    expect(w.map((x) => x.week)).toEqual(['2026-12-14', '2026-12-07', '2026-11-30']);
    // Mon 14 Dec 00:00 IST = Sun 13 Dec 18:30 UTC
    expect(w[0].since).toBe(Date.parse('2026-12-13T18:30:00Z') / 1000);
    expect(w[0].until).toBe(now.getTime() / 1000);
    expect(w[0].partial).toBe(true);
    expect(w[1].until).toBe(w[0].since);
    expect(w[1].partial).toBe(false);
  });

  it('treats just after midnight Monday IST as the new week', () => {
    const w = growthWindows(new Date('2026-12-20T18:35:00Z'), 1); // Mon 21 Dec, 12:05am IST
    expect(w[0].week).toBe('2026-12-21');
  });
});

describe('parsing and summing', () => {
  it('reads a follow_type breakdown', () => {
    const resp = { data: [{ total_value: { breakdowns: [{ results: [{ dimension_values: ['FOLLOWER'], value: 52 }, { dimension_values: ['NON_FOLLOWER'], value: 80 }] }] } }] };
    expect(parseSplit(resp)).toEqual({ FOLLOWER: 52, NON_FOLLOWER: 80 });
    expect(parseSplit({})).toEqual({});
  });

  it('adds up the last four full weeks and skips the one in progress', () => {
    const g: Growth = {
      at: '2026-12-19T09:30:00Z',
      weeks: [week('2026-12-14', 52, 80, 8675, true), week('2026-12-07', 91, 149, 11119), week('2026-11-30', 88, 122, 10590), week('2026-11-23', 82, 170, 9786), week('2026-11-16', 80, 159, 9130), week('2026-11-09', 65, 138, 3982)],
      last28: { reachFollowers: 8401, reachNew: 36298 },
    };
    const rows = growthRows(g);
    expect(rows[1].net).toBe(-58);
    expect(rows[1].per1000).toBeCloseTo(8.18, 1);
    const s = growthSummary(rows)!;
    expect(s).toMatchObject({ follows: 341, unfollows: 600, net: -259, weeks: 4 });
    expect(followersReachedPct(g, 61_671)).toBeCloseTo(13.6, 1);
  });

  it('copes with missing numbers', () => {
    expect(growthRows(null)).toEqual([]);
    expect(growthSummary(growthRows({ at: '', weeks: [week('2026-12-07', null, null, null)], last28: { reachFollowers: null, reachNew: null } }))).toBeNull();
    expect(readGrowth({ value: 'not json' })).toBeNull();
    expect(readGrowth(null)).toBeNull();
  });

  it('adds a followers-reached target row only when given', () => {
    expect(playbookTargets([], [], '2026-12-19').some((t) => t.label === 'Followers reached')).toBe(false);
    expect(playbookTargets([], [], '2026-12-19', undefined, 13.6).find((t) => t.label === 'Followers reached')).toMatchObject({ shown: '14%' });
  });
});

describe('Thursday carousel test', () => {
  it('makes Thursdays 24 Dec to 14 Jan carousel days, and leaves other Thursdays alone', async () => {
    const { buildWeek } = await import('./week');
    const { defaultSettings } = await import('./settings');
    const thu = (monday: string) => buildWeek(monday, defaultSettings, []).filter((d) => d.weekday === 4).at(-1)!.slot;
    expect(thu('2026-12-21')).toMatchObject({ format: 'carousel', theme: 'Gentle reminders, one on each slide' });
    expect(thu('2027-01-11')?.format).toBe('carousel');
    expect(thu('2026-12-14')?.format).toBe('image');
    expect(thu('2027-01-18')?.format).toBe('image');
    const { planSlot } = await import('./brief');
    expect(planSlot('2026-12-31', defaultSettings)?.format).toBe('carousel');
    expect(planSlot('2027-01-21', defaultSettings, 'image')?.format).toBe('image');
  });

  it('asks for the settling days first, then missing ones, newest first', async () => {
    const { daysToFetch, mergeDays } = await import('../netlify/lib/growth');
    const now = new Date('2026-12-19T12:00:00Z');
    const days = daysToFetch(now, new Set(['2026-12-15']), 6);
    expect(days).toEqual(['2026-12-18', '2026-12-17', '2026-12-16', '2026-12-14', '2026-12-13', '2026-12-12']);
    const merged = mergeDays([{ day: '2026-12-16', follows: 3, unfollows: 1 }, { day: '2026-12-10', follows: 9, unfollows: 2 }], [{ day: '2026-12-16', follows: 12, unfollows: 20 }]);
    expect(merged).toEqual([{ day: '2026-12-16', follows: 12, unfollows: 20 }, { day: '2026-12-10', follows: 9, unfollows: 2 }]);
  });

  it('compares settled carousel Thursdays with reel days and quiet days', async () => {
    const { carouselTest } = await import('./growth');
    const p = (date: string, format: string) => ({ id: date + format, date, format, status: 'posted' }) as never;
    const days = [
      { day: '2026-12-24', follows: 20, unfollows: 18 },
      { day: '2026-12-31', follows: 16, unfollows: 18 },
      { day: '2026-12-23', follows: 12, unfollows: 18 },
      { day: '2026-12-22', follows: 10, unfollows: 18 },
      { day: '2027-01-02', follows: 30, unfollows: 18 }, // not settled on 3 Jan
    ];
    const posts = [p('2026-12-24', 'carousel'), p('2026-12-31', 'carousel'), p('2026-12-23', 'reel'), p('2027-01-02', 'reel')];
    const { groups, ready } = carouselTest(days, posts, '2026-12-24', '2027-01-14', '2027-01-03');
    expect(groups.map((g) => [g.label, g.n, g.avg])).toEqual([
      ['Carousel Thursdays', 2, 18],
      ['Reel days', 0, null],
      ['No post', 0, null],
    ]);
    expect(ready).toBe(false);
    const all = carouselTest(days, posts, '2026-12-21', '2027-01-14', '2027-01-03').groups;
    expect(all[1]).toMatchObject({ n: 1, avg: 12 });
    expect(all[2]).toMatchObject({ n: 1, avg: 10 });
  });
});
