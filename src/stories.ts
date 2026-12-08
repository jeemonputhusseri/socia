import { useEffect, useState } from 'react';
import type { IgMediaRow } from './stats';
import { daysBetween } from './dates';

/**
 * Stories and their numbers. Instagram only reports a story while it is live (24 hours), so the
 * pull reads them three times a day and keeps the last numbers it saw. A day's stories are read
 * together: how many people saw the first one, and how many stayed to the last.
 */
export interface StoryFrame {
  id: string;
  date: string;
  time: string;
  type: 'photo' | 'video';
  views: number | null;
  reach: number | null;
  replies: number | null;
  shares: number | null;
  follows: number | null;
  profileVisits: number | null;
  tapsForward: number | null;
  tapsBack: number | null;
  exits: number | null;
  /** Whether the replies / taps columns exist yet (0005_stories.sql). */
  detailed: boolean;
  permalink: string | null;
  at: string | null;
}

export interface StoryDay {
  date: string;
  frames: StoryFrame[];
  /** People who saw the day's first story (the most of any frame). */
  reach: number | null;
  views: number;
  replies: number | null;
  shares: number;
  follows: number;
  exits: number | null;
  tapsForward: number | null;
  tapsBack: number | null;
  /** Share of the first story's viewers who reached the last one (2+ stories only). */
  kept: number | null;
}

const ist = (iso: string) => {
  const d = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
};

export function storyFrames(media: IgMediaRow[]): StoryFrame[] {
  return media
    .filter((m) => m.product_type === 'STORY')
    .map((m) => {
      const { date, time } = ist(m.posted_at);
      return {
        id: m.id,
        date,
        time,
        type: m.media_type === 'VIDEO' ? 'video' : 'photo',
        views: m.views,
        reach: m.reach,
        replies: m.replies ?? null,
        shares: m.shares,
        follows: m.follows ?? null,
        profileVisits: m.profile_visits ?? null,
        tapsForward: m.taps_forward ?? null,
        tapsBack: m.taps_back ?? null,
        exits: m.exits ?? null,
        detailed: 'replies' in m,
        permalink: m.permalink,
        at: m.insights_at,
      } satisfies StoryFrame;
    });
}

const sum = (xs: (number | null)[]) => (xs.some((x) => x != null) ? xs.reduce<number>((a, x) => a + (x ?? 0), 0) : null);

/** Stories grouped by IST day, newest day first; frames in the order they went up. */
export function storyDays(frames: StoryFrame[]): StoryDay[] {
  const byDate = new Map<string, StoryFrame[]>();
  for (const f of frames) byDate.set(f.date, [...(byDate.get(f.date) ?? []), f]);
  return [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => {
      const fs = [...list].sort((a, b) => a.time.localeCompare(b.time));
      const reaches = fs.map((f) => f.reach).filter((r): r is number => r != null);
      const first = fs[0].reach;
      const last = fs[fs.length - 1].reach;
      return {
        date,
        frames: fs,
        reach: reaches.length ? Math.max(...reaches) : null,
        views: fs.reduce((a, f) => a + (f.views ?? 0), 0),
        replies: sum(fs.map((f) => f.replies)),
        shares: fs.reduce((a, f) => a + (f.shares ?? 0), 0),
        follows: fs.reduce((a, f) => a + (f.follows ?? 0), 0),
        exits: sum(fs.map((f) => f.exits)),
        tapsForward: sum(fs.map((f) => f.tapsForward)),
        tapsBack: sum(fs.map((f) => f.tapsBack)),
        kept: fs.length > 1 && first && last != null ? Math.min(1, last / first) : null,
      };
    });
}

export interface StorySummary {
  days: number;
  frames: number;
  /** Median people reached per story day. */
  reach: number | null;
  /** That reach as a share of followers. */
  reachOfFollowers: number | null;
  replies: number | null;
  follows: number;
  /** Exits per 100 story views. */
  exitsPer100: number | null;
  /** Median share kept from first to last story, on days with 2+ stories. */
  kept: number | null;
  best: StoryDay | null;
  /** Whether replies and taps are being stored (0005 has run). */
  detailed: boolean;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Story days between `from` and `to` (inclusive), summed up. */
export function storySummary(days: StoryDay[], from: string, to: string, followers: number | null): StorySummary {
  const inRange = days.filter((d) => daysBetween(from, d.date) >= 0 && daysBetween(d.date, to) >= 0);
  const reach = median(inRange.map((d) => d.reach).filter((r): r is number => r != null));
  const views = inRange.reduce((a, d) => a + d.views, 0);
  const exits = sum(inRange.map((d) => d.exits));
  const frames = inRange.flatMap((d) => d.frames);
  return {
    days: inRange.length,
    frames: frames.length,
    reach,
    reachOfFollowers: reach != null && followers ? reach / followers : null,
    replies: sum(inRange.map((d) => d.replies)),
    follows: inRange.reduce((a, d) => a + d.follows, 0),
    exitsPer100: exits != null && views ? (exits / views) * 100 : null,
    kept: median(inRange.map((d) => d.kept).filter((k): k is number => k != null)),
    best: [...inRange].sort((a, b) => (b.reach ?? -1) - (a.reach ?? -1))[0] ?? null,
    detailed: frames.some((f) => f.detailed),
  };
}

/* ---------- kept on this device ---------- */

const KEY = 'socia.stories';
const EVENT = 'socia:stories';

/** Called after each stats sync: stories are few, so the device keeps all of them. */
export function saveStories(media: IgMediaRow[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(storyFrames(media)));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* not kept; shown again after the next sync */
  }
}

export function loadStories(): StoryFrame[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as StoryFrame[];
  } catch {
    return [];
  }
}

/** Story days on this device, updated when a sync brings new numbers. */
export function useStoryDays(): StoryDay[] {
  const [frames, setFrames] = useState<StoryFrame[]>(loadStories);
  useEffect(() => {
    const on = () => setFrames(loadStories());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return storyDays(frames);
}
