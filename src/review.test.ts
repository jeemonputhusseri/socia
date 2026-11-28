import { describe, expect, it } from 'vitest';
import { fortnightReview, isReviewSunday, reviewDue, reviewSunday } from './review';
import { defaultSettings, type Settings } from './settings';
import { addDays } from './dates';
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
    stats: { views, reach: views, shares: views / 20, saves: views / 40 },
    created_at: '',
    updated_at: '',
    deleted_at: null,
    ...extra,
  };
}

const END = '2026-12-13';

describe('when the review appears', () => {
  it('every other Sunday from 13 Dec', () => {
    expect(reviewSunday('2026-12-12')).toBeNull();
    expect(isReviewSunday('2026-12-13')).toBe(true);
    expect(isReviewSunday('2026-12-20')).toBe(false);
    expect(isReviewSunday('2026-12-27')).toBe(true);
    expect(reviewSunday('2026-12-24')).toBe('2026-12-13');
  });

  it('stays for 7 days or until finished', () => {
    expect(reviewDue('2026-12-13', { lastReview: null })).toBe('2026-12-13');
    expect(reviewDue('2026-12-19', { lastReview: null })).toBe('2026-12-13');
    expect(reviewDue('2026-12-20', { lastReview: null })).toBeNull();
    expect(reviewDue('2026-12-15', { lastReview: '2026-12-13' })).toBeNull();
  });
});

describe('the fortnight summary', () => {
  it('counts posts, compares views with the fortnight before and finds the best post', () => {
    const posts = [
      ...[1000, 1200, 1400].map((v, i) => post(addDays(END, -i * 3), v, { firstLine: `line ${v}` })),
      ...[500, 600, 700].map((v, i) => post(addDays(END, -15 - i * 3), v)),
    ];
    const r = fortnightReview(posts, defaultSettings, END);
    expect(r.start).toBe('2026-11-30');
    expect([r.made, r.medianViews, r.prevMedianViews]).toEqual([3, 1200, 600]);
    expect(r.best).toMatchObject({ views: 1400, firstLine: 'line 1400' });
    expect(r.suggestions).toEqual([]); // nothing clear enough to change
  });
});

describe('suggestions, each backed by 5+ posts a side', () => {
  const days = (n: number, from: number) => Array.from({ length: n }, (_, i) => addDays(END, -(from + i * 2)));

  it('suggests the winning ask, and applying it fixes the ask', () => {
    const posts = [...days(6, 0).map((d) => post(d, 2000, { ask: 'save' })), ...days(6, 1).map((d) => post(d, 1000, { ask: 'send' }))];
    const r = fortnightReview(posts, defaultSettings, END);
    const s = r.suggestions.find((x) => x.id === 'ask')!;
    expect(s.text).toBe('Use "Save this for…" on every post for now');
    expect(s.apply(defaultSettings).askMode).toBe('save');
    // Once applied, it isn't suggested again.
    expect(fortnightReview(posts, { ...defaultSettings, askMode: 'save' }, END).suggestions.some((x) => x.id === 'ask')).toBe(false);
  });

  it("suggests swapping the weakest theme's day to the best theme", () => {
    const posts = [
      ...days(6, 0).map((d) => post(d, 3000, { theme: 'Meant for you, trust the journey' })),
      ...days(6, 1).map((d) => post(d, 1000, { theme: 'Remake of a past winner' })),
    ];
    const s = fortnightReview(posts, defaultSettings, END).suggestions.find((x) => x.id === 'theme')!;
    expect(s.text).toBe('Change Wednesday\'s theme from "Remake of a past winner" to "Meant for you, trust the journey"');
    const after: Settings = s.apply(defaultSettings);
    expect(after.slots.find((x) => x.weekday === 3)!.theme).toBe('Meant for you, trust the journey');
    expect(after.slots.find((x) => x.weekday === 1)!.theme).toBe(defaultSettings.slots.find((x) => x.weekday === 1)!.theme);
  });

  it('suggests an evening slot when evenings clearly win', () => {
    const posts = [...days(6, 0).map((d) => post(d, 2500, { time: '19:30' })), ...days(6, 1).map((d) => post(d, 1000))];
    const s = fortnightReview(posts, defaultSettings, END).suggestions.find((x) => x.id === 'time')!;
    expect(s.text).toBe('Try Saturday at 7:30pm for two weeks');
    expect(s.apply(defaultSettings).slots.find((x) => x.weekday === 6)!.time).toBe('19:30');
  });
});
