import type { CreateRequest } from './contracts';
import type { Post } from './db';
import type { DayKey, Settings, Slot } from './settings';
import { daysBetween, todayIST, WEEKDAYS, weekdayOf } from './dates';
import { winningInsights } from './analytics';
import { IMAGE_THEME, isImageThursday } from './week';

/** Builds the request Create sends to /api/create. Shared by Create and Plan my week. */

export type AskKey = 'send' | 'save';
export type Format = 'reel' | 'image' | 'carousel' | 'story';

/** Formats that are feed posts with a caption (everything but story frames). */
export const hasCaption = (f: Format) => f !== 'story';

export function slotFor(date: string, settings: Settings): Slot | undefined {
  return settings.slots.find((s) => s.weekday === weekdayOf(date));
}

export interface PlanSlot {
  time: string;
  theme: string;
  set: DayKey;
  /** The planned format: a reel slot, or the every-other-Thursday image. */
  format: 'reel' | 'image';
}

/** The plan for a date: its reel slot, an image Thursday, or nothing (a rest day). */
export function planSlot(date: string, settings: Settings): PlanSlot | undefined {
  const s = slotFor(date, settings);
  if (s) return { time: s.time, theme: s.theme, set: s.set, format: 'reel' };
  if (weekdayOf(date) === 4 && isImageThursday(date, settings)) return { time: settings.imageThursday.time, theme: IMAGE_THEME, set: 'sun', format: 'image' };
  return undefined;
}

export function hashtagsFor(date: string, settings: Settings): string[] {
  const set: DayKey = planSlot(date, settings)?.set ?? 'sat';
  return settings.hashtagSets[set];
}

/**
 * The ask for the next post: the fixed one if the 2-week review set one, otherwise whichever
 * was used less in the last 14 days (future posts count too), so the test stays balanced.
 */
export function nextAsk(posts: Post[], today: string, mode: Settings['askMode'] = 'alternate'): AskKey {
  if (mode === 'send' || mode === 'save') return mode;
  const recent = posts.filter((p) => !p.deleted_at && daysBetween(p.date, today) <= 14);
  const sends = recent.filter((p) => p.ask === 'send').length;
  const saves = recent.filter((p) => p.ask === 'save').length;
  return sends > saves ? 'save' : 'send';
}

export function greetingFor(date: string): string {
  const weekday = weekdayOf(date);
  return `Good morning. Wishing you a gentle ${WEEKDAYS[weekday]} ${weekday === 1 ? '☕' : '☀️'}`;
}

export interface BriefInput {
  format: Format;
  date: string;
  settings: Settings;
  posts: Post[];
  ask: AskKey;
  idea?: string;
  remakeOf?: string;
  /** First lines written earlier in the same batch, so the week doesn't repeat itself. */
  extraFirstLines?: string[];
}

export function buildRequest({ format, date, settings, posts, ask, idea, remakeOf, extraFirstLines = [] }: BriefInput): CreateRequest {
  const slot = planSlot(date, settings);
  const recent = posts.filter((p) => !p.deleted_at && p.firstLine).map((p) => p.firstLine!);
  return {
    format,
    date,
    weekday: WEEKDAYS[weekdayOf(date)],
    time: slot?.time ?? '07:00',
    theme: slot?.theme ?? 'Calm morning',
    greeting: greetingFor(date),
    hashtags: hashtagsFor(date, settings),
    idea: idea || undefined,
    remakeOf: remakeOf || undefined,
    ask: settings.asks[ask],
    voice: settings.voice,
    captionTemplate: settings.captionTemplate,
    signOff: settings.signOff,
    avoid: [...settings.bannedEmoji, ...settings.stockPhrases],
    recentFirstLines: [...recent, ...extraFirstLines].slice(-30),
    insights: winningInsights(posts, todayIST()),
    promptTemplate: settings.promptTemplate,
    negativePrompt: settings.negativePrompt,
  };
}
