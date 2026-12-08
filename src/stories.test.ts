import { describe, expect, it } from 'vitest';
import { storyDays, storyFrames, storySummary } from './stories';
import { reconcile, type IgMediaRow } from './stats';
import { parseNavigation } from '../netlify/lib/instagram';

const row = (id: string, at: string, n: Partial<IgMediaRow>): IgMediaRow => ({
  id,
  posted_at: at,
  media_type: 'IMAGE',
  product_type: 'STORY',
  permalink: null,
  first_line: null,
  views: null,
  reach: null,
  likes: null,
  comments: null,
  shares: null,
  saves: null,
  insights_at: at,
  replies: null,
  ...n,
});

const media = [
  // 9 Dec IST: three stories, 200 reached the first, 120 the last
  row('a', '2026-12-09T01:35:00+0000', { reach: 200, views: 230, exits: 20, taps_forward: 30, replies: 2 }),
  row('b', '2026-12-09T01:36:00+0000', { reach: 160, views: 170, exits: 15, taps_forward: 25, replies: 0 }),
  row('c', '2026-12-09T01:37:00+0000', { reach: 120, views: 125, exits: 10, taps_forward: 5, replies: 1, follows: 2 }),
  // 8 Dec IST: one story
  row('d', '2026-12-08T01:35:00+0000', { reach: 180, views: 190, exits: 25, replies: 0 }),
  // a reel: never a story
  { ...row('r', '2026-12-09T01:30:00+0000', { reach: 900, views: 2000 }), product_type: 'REELS', media_type: 'VIDEO', first_line: 'A reel line' },
];

describe('storyDays', () => {
  it('groups by IST day and reads how many stayed to the last story', () => {
    const days = storyDays(storyFrames(media));
    expect(days.map((d) => d.date)).toEqual(['2026-12-09', '2026-12-08']);
    const d = days[0];
    expect(d.frames.map((f) => f.id)).toEqual(['a', 'b', 'c']);
    expect(d.reach).toBe(200);
    expect(d.views).toBe(525);
    expect(d.replies).toBe(3);
    expect(d.exits).toBe(45);
    expect(d.follows).toBe(2);
    expect(d.kept).toBeCloseTo(0.6);
    expect(days[1].kept).toBeNull(); // one story: nothing to keep
  });
});

describe('storySummary', () => {
  it('sums the period against followers', () => {
    const s = storySummary(storyDays(storyFrames(media)), '2026-12-01', '2026-12-09', 1000);
    expect(s.days).toBe(2);
    expect(s.frames).toBe(4);
    expect(s.reach).toBe(190); // median of 200 and 180
    expect(s.reachOfFollowers).toBeCloseTo(0.19);
    expect(s.replies).toBe(3);
    expect(s.exitsPer100).toBeCloseTo((70 / 715) * 100);
    expect(s.kept).toBeCloseTo(0.6);
    expect(s.best?.date).toBe('2026-12-09');
    expect(s.detailed).toBe(true);
  });
});

describe('reconcile', () => {
  it('never turns a story into a post', () => {
    const out = reconcile([], media);
    expect(out.map((p) => p.igId)).toEqual(['r']);
  });
});

describe('parseNavigation', () => {
  it('reads taps forward and back, exits and swipes from the breakdown', () => {
    const resp = {
      data: [
        {
          name: 'navigation',
          total_value: {
            value: 90,
            breakdowns: [
              {
                dimension_keys: ['story_navigation_action_type'],
                results: [
                  { dimension_values: ['TAP_FORWARD'], value: 50 },
                  { dimension_values: ['TAP_BACK'], value: 6 },
                  { dimension_values: ['TAP_EXIT'], value: 30 },
                  { dimension_values: ['SWIPE_FORWARD'], value: 4 },
                  { dimension_values: ['AUTOMATIC_FORWARD'], value: 70 },
                ],
              },
            ],
          },
        },
      ],
    };
    expect(parseNavigation(resp)).toEqual({ taps_forward: 50, taps_back: 6, exits: 30, swipes_forward: 4 });
  });
});
