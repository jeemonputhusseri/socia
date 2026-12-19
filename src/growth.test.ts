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
