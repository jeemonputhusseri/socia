import type { Post } from './db';
import type { Settings } from './settings';
import { addDays, daysBetween, WEEKDAYS } from './dates';
import { comparisons, measured, median, per100, plannedSlots, topAndBottom, type Group } from './analytics';
import { lineOf } from './screenText';

/**
 * The 2-week review: on alternate Sundays, a summary of the fortnight and up to three changes
 * backed by your own numbers (which ask, a weak theme, an evening slot). Applying one updates Settings.
 */

/** The first review Sunday; after that, every 14 days. */
export const REVIEW_ANCHOR = '2026-12-13';

/** The latest review Sunday on or before `date`, or null before the first one. */
export function reviewSunday(date: string): string | null {
  const gap = daysBetween(REVIEW_ANCHOR, date);
  if (gap < 0) return null;
  return addDays(REVIEW_ANCHOR, gap - (gap % 14));
}

export const isReviewSunday = (date: string) => reviewSunday(date) === date;

/** The review waiting for you: shown for 7 days from its Sunday, until you finish it. */
export function reviewDue(today: string, settings: Pick<Settings, 'lastReview'>): string | null {
  const sunday = reviewSunday(today);
  if (!sunday || daysBetween(sunday, today) > 6 || settings.lastReview === sunday) return null;
  return sunday;
}

export interface Suggestion {
  id: 'ask' | 'theme' | 'time' | 'evening';
  text: string;
  why: string;
  apply: (s: Settings) => Settings;
}

export interface Review {
  start: string;
  end: string;
  made: number;
  planned: number;
  medianViews: number | null;
  prevMedianViews: number | null;
  sharesPer100: number | null;
  prevSharesPer100: number | null;
  best: { firstLine?: string; views: number; date: string } | null;
  suggestions: Suggestion[];
}

const enough = (gs: Group[]) => gs.filter((g) => g.enough && g.lift != null);
const x = (n: number) => `${n.toFixed(1)}×`;

export function fortnightReview(posts: Post[], settings: Settings, end: string): Review {
  const live = posts.filter((p) => !p.deleted_at);
  const start = addDays(end, -13);
  const cur = measured(live, start, end);
  const prev = measured(live, addDays(end, -27), addDays(end, -14));
  const shares = (ms: typeof cur) => median(ms.map((m) => per100(m.shares, m.reach)).filter((n): n is number => n != null));
  const top = topAndBottom(cur, 1).top[0];

  // Suggestions look at 90 days: two weeks is too few posts to compare fairly.
  const comps = comparisons(measured(live, addDays(end, -89), end));
  const byTitle = (t: string) => comps.find((c) => c.title === t)!;
  const suggestions: Suggestion[] = [];

  // Which ask, judged on what the ask changes: shares per 1,000 views (views mostly follow the hook).
  const window90 = measured(live, addDays(end, -89), end).filter((m) => m.post.format !== 'carousel');
  const sharesBy = (k: 'send' | 'save') =>
    window90.filter((m) => m.post.ask === k && m.shares != null && m.views > 0).map((m) => (m.shares! / m.views) * 1000);
  const [sendRate, saveRate] = [sharesBy('send'), sharesBy('save')];
  if (sendRate.length >= 5 && saveRate.length >= 5) {
    const ratio = median(sendRate)! / median(saveRate)!;
    const key = ratio >= 1.25 ? 'send' : ratio <= 0.8 ? 'save' : null;
    if (key && settings.askMode !== key) {
      const [win, lose] = key === 'send' ? ['For someone…', 'Save this for…'] : ['Save this for…', 'For someone…'];
      const r = key === 'send' ? ratio : 1 / ratio;
      suggestions.push({
        id: 'ask',
        text: `Use "${win}" on every post for now`,
        why: `It gets ${x(r)} the shares per 1,000 views of "${lose}" across ${sendRate.length + saveRate.length} posts.`,
        apply: (s) => ({ ...s, askMode: key }),
      });
    }
  }

  const theme = byTitle('Theme');
  const themes = enough(theme.groups);
  if (theme.ready && themes.length >= 2) {
    const sorted = [...themes].sort((a, b) => b.lift! - a.lift!);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    const slot = settings.slots.find((s) => s.theme === worst.label);
    if (slot && worst.lift! <= 0.8 && best.label !== worst.label) {
      suggestions.push({
        id: 'theme',
        text: `Change ${WEEKDAYS[slot.weekday]}'s theme from "${worst.label}" to "${best.label}"`,
        why: `"${worst.label}" runs at ${x(worst.lift!)} your usual; "${best.label}" at ${x(best.lift!)}.`,
        apply: (s) => ({ ...s, slots: s.slots.map((x2) => (x2.weekday === slot.weekday ? { ...x2, theme: best.label } : x2)) }),
      });
    }
  }

  // The playbook's time test (weeks 3 to 6): 6:30am vs 7:00am, 4 reels each.
  const recent90 = measured(live, addDays(end, -89), end);
  const early = recent90.filter((m) => m.post.time >= '06:00' && m.post.time < '06:45');
  const seven = recent90.filter((m) => m.post.time >= '06:45' && m.post.time <= '07:15');
  const morningSlots = settings.slots.filter((s) => s.time < '12:00');
  const atEarly = settings.slots.filter((s) => s.time === '06:30');
  if (early.length === 0 && seven.length >= 8 && atEarly.length === 0) {
    const pick = [1, 6].map((d) => morningSlots.find((s) => s.weekday === d)).filter((s): s is (typeof morningSlots)[number] => !!s);
    if (pick.length) {
      suggestions.push({
        id: 'time',
        text: `Test 6:30am on ${pick.map((s) => WEEKDAYS[s.weekday]).join(' and ')} for two weeks`,
        why: '7:00am is proven, but 6am and 8am posts did slightly better on small samples. Four reels at 6:30 settle it.',
        apply: (s) => ({ ...s, slots: s.slots.map((x2) => (pick.some((p) => p.weekday === x2.weekday) ? { ...x2, time: '06:30' } : x2)) }),
      });
    }
  } else if (early.length >= 4 && seven.length >= 4) {
    const ratio = median(early.map((m) => m.views))! / median(seven.map((m) => m.views))!;
    if (ratio >= 1.15 && morningSlots.some((s) => s.time !== '06:30')) {
      suggestions.push({
        id: 'time',
        text: 'Move every morning slot to 6:30am',
        why: `6:30am posts got ${x(ratio)} the views of 7:00am ones (${early.length} vs ${seven.length} posts).`,
        apply: (s) => ({ ...s, slots: s.slots.map((x2) => (x2.time < '12:00' ? { ...x2, time: '06:30' } : x2)) }),
      });
    } else if (ratio <= 0.87 && atEarly.length) {
      suggestions.push({
        id: 'time',
        text: 'Move the 6:30am slots back to 7:00am',
        why: `6:30am posts got only ${x(ratio)} the views of 7:00am ones (${early.length} vs ${seven.length} posts).`,
        apply: (s) => ({ ...s, slots: s.slots.map((x2) => (x2.time === '06:30' ? { ...x2, time: '07:00' } : x2)) }),
      });
    }
  }

  // An evening slot only while shares stay above 20 per 1,000 views (the playbook's condition).
  const per1k = median(
    recent90.filter((m) => m.post.date > addDays(end, -30)).map((m) => (m.shares != null && m.views ? (m.shares / m.views) * 1000 : null)).filter((n): n is number => n != null),
  );
  const time = byTitle('Posting time');
  const evening = time.groups.find((g) => g.label === 'Evening' && g.enough);
  const morning = time.groups.find((g) => g.label === 'Morning' && g.enough);
  if (per1k != null && per1k >= 20 && time.ready && evening?.lift != null && morning?.lift != null && evening.lift >= 1.2 && evening.lift > morning.lift) {
    // Try the evening on the weakest theme's day (only if one really trails), else Saturday, else the last slot.
    const low = themes.length >= 2 ? [...themes].sort((a, b) => a.lift! - b.lift!)[0] : null;
    const weakest = low && low.lift! < 1 ? low.label : null;
    const slot =
      settings.slots.find((s) => s.theme === weakest && s.time < '12:00') ??
      settings.slots.find((s) => s.weekday === 6 && s.time < '12:00') ??
      [...settings.slots].reverse().find((s) => s.time < '12:00');
    if (slot) {
      suggestions.push({
        id: 'evening',
        text: `Try ${WEEKDAYS[slot.weekday]} at 7:30pm for two weeks`,
        why: `Evening posts run at ${x(evening.lift)} your usual, mornings at ${x(morning.lift)}.`,
        apply: (s) => ({ ...s, slots: s.slots.map((x2) => (x2.weekday === slot.weekday ? { ...x2, time: '19:30' } : x2)) }),
      });
    }
  }

  return {
    start,
    end,
    made: live.filter((p) => p.format !== 'story' && p.status === 'posted' && p.date >= start && p.date <= end).length,
    planned: plannedSlots(settings, start, end),
    medianViews: median(cur.map((m) => m.views)),
    prevMedianViews: median(prev.map((m) => m.views)),
    sharesPer100: shares(cur),
    prevSharesPer100: shares(prev),
    best: top ? { firstLine: lineOf(top.post), views: top.views, date: top.post.date } : null,
    suggestions: suggestions.slice(0, 3),
  };
}

/* ---------- weekly recap (the Sundays between reviews) ---------- */

export interface WeeklyRecap {
  start: string;
  end: string;
  made: number;
  planned: number;
  medianViews: number | null;
  prevMedianViews: number | null;
  sharesPer1000: number | null;
  watchSeconds: number | null;
  best: { firstLine?: string; views: number } | null;
}

/** The Sunday whose week to recap, shown Sunday and Monday on weeks without a 2-week review. */
export function recapDue(today: string): string | null {
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
  const sunday = wd === 0 ? today : wd === 1 ? addDays(today, -1) : null;
  if (!sunday || reviewSunday(sunday) === sunday) return null;
  return sunday;
}

/** Numbers only, no suggestions: one week is too few posts to change anything on. Pure. */
export function weeklyRecap(posts: Post[], settings: Settings, end: string): WeeklyRecap {
  const live = posts.filter((p) => !p.deleted_at);
  const start = addDays(end, -6);
  const cur = measured(live, start, end);
  const prev = measured(live, addDays(end, -13), addDays(end, -7));
  const made = live.filter((p) => p.format !== 'story' && p.status === 'posted' && p.date >= start && p.date <= end).length;
  const per1k = cur.map((m) => (m.shares != null && m.views ? (m.shares / m.views) * 1000 : null)).filter((n): n is number => n != null);
  const watch = cur.map((m) => m.post.stats?.watchMs).filter((n): n is number => n != null);
  const top = [...cur].sort((a, b) => b.views - a.views)[0];
  return {
    start,
    end,
    made,
    planned: plannedSlots(settings, start, end),
    medianViews: median(cur.map((m) => m.views)),
    prevMedianViews: median(prev.map((m) => m.views)),
    sharesPer1000: median(per1k),
    watchSeconds: watch.length ? median(watch)! / 1000 : null,
    best: top ? { firstLine: lineOf(top.post), views: top.views } : null,
  };
}
