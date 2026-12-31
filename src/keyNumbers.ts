import { useSyncExternalStore } from 'react';
import type { Post } from './db';
import { addDays, mondayOf } from './dates';
import type { Settings } from './settings';
import { slotsOn } from './week';

/** The few numbers on top of Plan. Everything else is on Numbers. */
export interface KeyNumbers {
  followers: number | null;
  /** Against about a week ago; null until there are counts that far apart. */
  followerChange: number | null;
  /** Views so far of what went out in the last 7 days, and how many posts that is. */
  views: number;
  posts: number;
  /** Since Monday, out of the week's plan. */
  reels: { made: number; planned: number };
  photos: { made: number; planned: number };
}

type Account = { day: string; followers: number | null }[];

export function keyNumbers(posts: Post[], account: Account, settings: Settings, today: string): KeyNumbers {
  const out = posts.filter((p) => !p.deleted_at && p.format !== 'story' && p.status === 'posted' && p.date <= today);
  const counts = account.filter((a) => a.followers != null && a.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  const last = counts.at(-1);
  // The count of a week before, or the nearest one up to three days older (a pull can miss a day).
  const before = last && counts.filter((a) => a.day <= addDays(last.day, -7) && a.day >= addDays(last.day, -10)).at(-1);
  const recent = out.filter((p) => p.date > addDays(today, -7));
  const monday = mondayOf(today);
  const week = out.filter((p) => p.date >= monday);
  const slots = Array.from({ length: 7 }, (_, i) => slotsOn(addDays(monday, i), settings)).flat();
  const reelSlots = slots.filter((s) => s.format === 'reel').length;
  const reels = week.filter((p) => p.format === 'reel').length;
  return {
    followers: last?.followers ?? null,
    followerChange: last && before ? last.followers! - before.followers! : null,
    views: recent.reduce((n, p) => n + (p.stats?.views ?? 0), 0),
    posts: recent.length,
    reels: { made: reels, planned: reelSlots },
    photos: { made: week.length - reels, planned: slots.length - reelSlots },
  };
}

/* ---------- the follower counts, as this device last heard them ---------- */

const KEY = 'socia.followers';
let kept: string | null | undefined;
const listeners = new Set<() => void>();
const read = () => {
  if (kept === undefined) {
    try {
      kept = localStorage.getItem(KEY);
    } catch {
      kept = null;
    }
  }
  return kept;
};

/** Called with each answer from the server; only the last two weeks are needed. */
export function keepFollowers(account: Account): void {
  kept = JSON.stringify([...account].sort((a, b) => a.day.localeCompare(b.day)).slice(-15));
  try {
    localStorage.setItem(KEY, kept);
  } catch {
    /* no room: it shows while the app is open */
  }
  listeners.forEach((l) => l());
}

export function useFollowers(): Account {
  const text = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
  );
  try {
    const list = JSON.parse(text ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
