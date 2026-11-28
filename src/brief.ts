import type { CreateRequest } from './contracts';
import type { Post } from './db';
import type { DayKey, Settings, Slot } from './settings';
import { daysBetween, todayIST, WEEKDAYS, weekdayOf } from './dates';
import { winningInsights } from './analytics';

/** Builds the request Create sends to /api/create. Shared by Create and Plan my week. */

export type AskKey = 'send' | 'save';
export type Format = 'reel' | 'story';

export function slotFor(date: string, settings: Settings): Slot | undefined {
  return settings.slots.find((s) => s.weekday === weekdayOf(date));
}

export function hashtagsFor(date: string, settings: Settings): string[] {
  const set: DayKey = slotFor(date, settings)?.set ?? 'sat';
  return settings.hashtagSets[set];
}

/** Whichever ask was used less in the last 14 days (future posts count too). */
export function nextAsk(posts: Post[], today: string): AskKey {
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
  const slot = slotFor(date, settings);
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
