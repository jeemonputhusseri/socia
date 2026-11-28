import { describe, expect, it } from 'vitest';
import {
  comparisons,
  followerSeries,
  insights,
  lineLengthOf,
  measured,
  median,
  overview,
  per100,
  plannedSlots,
  slotOf,
  topAndBottom,
  winningInsights,
} from './analytics';
import { defaultSettings } from './settings';
import type { Post } from './db';

let seq = 0;
function post(date: string, views: number, extra: Partial<Post> = {}): Post {
  return {
    id: `p${seq++}`,
    date,
    time: '07:00',
    format: 'reel',
    theme: 'Coffee and a new week',
    status: 'posted',
    ask: 'send',
    firstLine: 'A gentle line that is comfortably over forty characters long.',
    stats: { views, reach: views, shares: views / 10, saves: views / 20 },
    created_at: '',
    updated_at: '',
    deleted_at: null,
    ...extra,
  };
}

describe('basics', () => {
  it('median and per-100', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(per100(5, 200)).toBe(2.5);
    expect(per100(5, 0)).toBeNull();
  });
  it('slots and line lengths', () => {
    expect([slotOf('07:00'), slotOf('13:30'), slotOf('19:30')]).toEqual(['Morning', 'Afternoon', 'Evening']);
    expect(lineLengthOf('short')).toBe('Under 40 characters');
    expect(lineLengthOf(undefined)).toBeNull();
  });
});

describe('measured', () => {
  it('keeps feed posts with views in the range, oldest first', () => {
    const posts = [post('2026-11-20', 10), post('2026-11-10', 20), post('2026-10-01', 30), post('2026-11-15', 40, { format: 'story' }), post('2026-11-16', 0, { stats: {} })];
    expect(measured(posts, '2026-11-01', '2026-11-30').map((m) => m.views)).toEqual([20, 10]);
  });
});

describe('overview', () => {
  it('counts planned slots: 5 reels a week plus image Thursdays', () => {
    expect(plannedSlots(defaultSettings, '2026-11-30', '2026-12-06')).toBe(5);
    expect(plannedSlots(defaultSettings, '2026-12-07', '2026-12-13')).toBe(6); // Thu 10 Dec is an image Thursday
  });
  it('follower change needs two days', () => {
    const acct = [
      { day: '2026-11-27', followers: 61_800 },
      { day: '2026-11-29', followers: 61_950 },
      { day: '2026-11-28', followers: null },
    ];
    expect(followerSeries(acct, '2026-11-01', '2026-11-30').map((a) => a.day)).toEqual(['2026-11-27', '2026-11-29']);
    const o = overview([], [], acct, defaultSettings, '2026-11-01', '2026-11-30');
    expect([o.followers, o.followerChange]).toEqual([61_950, 150]);
    expect(overview([], [], acct.slice(0, 1), defaultSettings, '2026-11-01', '2026-11-30').followerChange).toBeNull();
  });
});

describe('topAndBottom', () => {
  it('never shows a post in both lists', () => {
    const items = measured([1, 2, 3, 4, 5, 6, 7].map((v, i) => post(`2026-11-0${i + 1}`, v * 100)), '2026-11-01', '2026-11-30');
    const { top, bottom } = topAndBottom(items);
    expect(top.map((m) => m.views)).toEqual([700, 600, 500, 400, 300]);
    expect(bottom.map((m) => m.views)).toEqual([100, 200]);
  });
});

describe('comparisons and insights', () => {
  // 6 morning posts at ~1000 views, 6 evening posts at ~400.
  const posts = [
    ...[900, 1000, 1100, 1000, 950, 1050].map((v, i) => post(`2026-11-${10 + i}`, v)),
    ...[400, 380, 420, 410, 390, 400].map((v, i) => post(`2026-11-${20 + i}`, v, { time: '19:30', ask: 'save' })),
  ];
  const comps = comparisons(measured(posts, '2026-11-01', '2026-11-30'));

  it('says "too few" until both sides have 5 posts', () => {
    const few = comparisons(measured(posts.slice(0, 7), '2026-11-01', '2026-11-30'));
    expect(few.find((c) => c.title === 'Posting time')!.ready).toBe(false);
    expect(comps.find((c) => c.title === 'Posting time')!.ready).toBe(true);
  });

  it('turns clear differences into plain sentences, strongest first', () => {
    const cards = insights(comps);
    // usual = median of all 12 = 655; mornings 1000 / 655, evenings 400 / 655
    expect(cards.map((c) => c.text)).toContain('Morning posts: 1.5× your usual across 6 posts');
    expect(cards.map((c) => c.text)).toContain('Evening posts: 0.6× your usual across 6 posts');
    expect(cards.find((c) => c.text.startsWith('Evening'))!.tone).toBe('warn');
  });

  it('leaves Untagged posts out of the theme and ask comparisons', () => {
    const untagged = posts.map((p) => ({ ...p, theme: 'Untagged', ask: undefined }));
    const c = comparisons(measured(untagged, '2026-11-01', '2026-11-30'));
    expect(c.find((x) => x.title === 'Theme')!.groups).toHaveLength(0);
    expect(c.find((x) => x.title === 'Posting time')!.ready).toBe(true);
  });

  it('gives Create only the winners', () => {
    expect(winningInsights(posts, '2026-11-30').every((t) => !t.startsWith('Evening'))).toBe(true);
  });
});
