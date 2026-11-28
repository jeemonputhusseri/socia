import type { Post } from './db';
import type { Settings } from './settings';
import { addDays, daysBetween, WEEKDAYS } from './dates';
import { comparisons, measured, median, per100, plannedSlots, topAndBottom, type Group } from './analytics';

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
  id: 'ask' | 'theme' | 'time';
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

  const ask = byTitle('Ask');
  const asks = enough(ask.groups);
  if (ask.ready && asks.length === 2) {
    const [win, lose] = [...asks].sort((a, b) => b.lift! - a.lift!);
    const key = win.label.startsWith('Send') ? 'send' : 'save';
    if (win.lift! / lose.lift! >= 1.25 && settings.askMode !== key) {
      suggestions.push({
        id: 'ask',
        text: `Use "${win.label}" on every post for now`,
        why: `It gets ${x(win.lift! / lose.lift!)} the views of "${lose.label}" across ${win.n + lose.n} posts.`,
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

  const time = byTitle('Posting time');
  const evening = time.groups.find((g) => g.label === 'Evening' && g.enough);
  const morning = time.groups.find((g) => g.label === 'Morning' && g.enough);
  if (time.ready && evening?.lift != null && morning?.lift != null && evening.lift >= 1.2 && evening.lift > morning.lift) {
    // Try the evening on the weakest theme's day (only if one really trails), else Saturday, else the last slot.
    const low = themes.length >= 2 ? [...themes].sort((a, b) => a.lift! - b.lift!)[0] : null;
    const weakest = low && low.lift! < 1 ? low.label : null;
    const slot =
      settings.slots.find((s) => s.theme === weakest && s.time < '12:00') ??
      settings.slots.find((s) => s.weekday === 6 && s.time < '12:00') ??
      [...settings.slots].reverse().find((s) => s.time < '12:00');
    if (slot) {
      suggestions.push({
        id: 'time',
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
    best: top ? { firstLine: top.post.firstLine, views: top.views, date: top.post.date } : null,
    suggestions: suggestions.slice(0, 3),
  };
}
