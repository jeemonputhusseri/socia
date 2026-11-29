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
    // Judged on shares per 1,000 views, not views: here Save posts get fewer views but more shares.
    const posts = [
      ...days(6, 0).map((d) => post(d, 1000, { ask: 'save', stats: { views: 1000, reach: 1000, shares: 30 } })),
      ...days(6, 1).map((d) => post(d, 2000, { ask: 'send', stats: { views: 2000, reach: 2000, shares: 20 } })),
    ];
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

  it('suggests an evening slot when evenings clearly win and shares stay above 20 per 1,000', () => {
    const posts = [...days(6, 0).map((d) => post(d, 2500, { time: '19:30' })), ...days(6, 1).map((d) => post(d, 1000))];
    const s = fortnightReview(posts, defaultSettings, END).suggestions.find((x) => x.id === 'evening')!;
    expect(s.text).toBe('Try Saturday at 7:30pm for two weeks');
    expect(s.apply(defaultSettings).slots.find((x) => x.weekday === 6)!.time).toBe('19:30');
  });

  it('holds back the evening slot while shares are under 20 per 1,000 views', () => {
    const low = (p: Post) => ({ ...p, stats: { ...p.stats, shares: (p.stats!.views! * 10) / 1000 } }); // 10 per 1,000
    const posts = [...days(6, 0).map((d) => post(d, 2500, { time: '19:30' })), ...days(6, 1).map((d) => post(d, 1000))].map(low);
    expect(fortnightReview(posts, defaultSettings, END).suggestions.some((x) => x.id === 'evening')).toBe(false);
  });
});

describe('the 6:30am test (playbook weeks 3 to 6)', () => {
  const at = (n: number, time: string, views: number, from: number) => Array.from({ length: n }, (_, i) => post(addDays(END, -(from + i * 3)), views, { time }));

  it('suggests testing 6:30 on Monday and Saturday once 7:00 has 8+ posts', () => {
    const s = fortnightReview(at(8, '07:00', 1000, 0), defaultSettings, END).suggestions.find((x) => x.id === 'time')!;
    expect(s.text).toBe('Test 6:30am on Monday and Saturday for two weeks');
    const after = s.apply(defaultSettings);
    expect(after.slots.filter((x) => x.time === '06:30').map((x) => x.weekday).sort()).toEqual([1, 6]);
  });

  it('then moves everything to 6:30 if it clearly wins, or back to 7:00 if it loses', () => {
    const tested = { ...defaultSettings, slots: defaultSettings.slots.map((x) => (x.weekday === 1 || x.weekday === 6 ? { ...x, time: '06:30' } : x)) };
    const win = fortnightReview([...at(4, '06:30', 1500, 0), ...at(4, '07:00', 1000, 1)], tested, END).suggestions.find((x) => x.id === 'time')!;
    expect(win.text).toBe('Move every morning slot to 6:30am');
    const lose = fortnightReview([...at(4, '06:30', 700, 0), ...at(4, '07:00', 1000, 1)], tested, END).suggestions.find((x) => x.id === 'time')!;
    expect(lose.text).toBe('Move the 6:30am slots back to 7:00am');
    expect(lose.apply(tested).slots.every((x) => x.time === '07:00')).toBe(true);
  });
});
