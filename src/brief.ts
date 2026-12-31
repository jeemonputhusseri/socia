import type { CreateRequest } from './contracts';
import type { Post } from './db';
import { defaultSettings, endLines, filmDayOf, type Settings } from './settings';
import { daysBetween, todayIST, WEEKDAYS, weekdayOf } from './dates';
import { winningInsights } from './analytics';
import { samePlace, slotsOn, type DaySlot } from './week';
import { festivalOn } from './festivals';
import { pickScene, recentLooks } from './scenes';
import { angleFor, dayWish, overusedWords, searchWordFor } from './fresh';
import { FORMULAS } from './hooks';
import { captionOpenFor, creativeFor, sendToAsk, type LineType } from './creative';
import { lineOf } from './screenText';

/** Builds the request Create sends to /api/create. Shared by Create and Plan my week. */

export type AskKey = 'send' | 'save';
export type Format = 'reel' | 'image' | 'carousel' | 'story';

/** Formats that are feed posts with a caption (everything but story frames). */
export const hasCaption = (f: Format) => f !== 'story';

export type PlanSlot = Pick<DaySlot, 'time' | 'theme' | 'set' | 'format'> & {
  /** The day's second post: the photo or carousel after the reel. */
  second?: boolean;
};

/** Everything planned for a date, in the order it goes out. */
export const planSlots = (date: string, settings: Settings): PlanSlot[] =>
  slotsOn(date, settings).map(({ time, theme, set, format }, n) => ({ time, theme, set, format, ...(n ? { second: true } : {}) }));

/** The plan for a post of this kind on a date; without a kind the day's first post. Nothing on a rest day. */
export function planSlot(date: string, settings: Settings, format?: Format): PlanSlot | undefined {
  const slots = planSlots(date, settings);
  return (format && slots.find((s) => samePlace(date, settings, s.format, format))) || slots[0];
}

/** Slots whose theme is a remake take the next line from the remake bank. */
export const isRemakeTheme = (theme: string | undefined) => /remake/i.test(theme ?? '');

/** A remake day: the remake slot, once a week (Wednesday). Over 412 reels, remakes of winners reached as
 *  many people as new lines did, not more (27 Dec 2026), so Sunday is a new line again. */
export function isRemakeDay(date: string, settings: Settings): boolean {
  const slot = planSlot(date, settings, 'reel');
  if (!slot || slot.format !== 'reel' || festivalOn(date)) return false;
  return isRemakeTheme(slot.theme);
}

/** Remake-bank lines no post has used yet, in the bank's order. */
export function nextRemakes(posts: Post[], settings: Settings, n = 8): Settings['remakeBank'] {
  const used = new Set(posts.filter((p) => !p.deleted_at && p.remakeOf).map((p) => p.remakeOf!.trim().toLowerCase()));
  return (settings.remakeBank ?? []).filter((r) => !used.has(r.line.trim().toLowerCase())).slice(0, n);
}

export function hashtagsFor(date: string, settings: Settings, format?: Format): string[] {
  const set = planSlot(date, settings, format)?.set ?? 'sat';
  return settings.hashtagSets[set] ?? defaultSettings.hashtagSets[set];
}

/**
 * The ask for the next post: the fixed one if the 2-week review set one, otherwise whichever
 * was used less in the last 14 days (future posts count too), so the test stays balanced.
 */
export function nextAsk(posts: Post[], today: string, mode: Settings['askMode'] = 'send', format?: Format): AskKey {
  if (format === 'carousel') return 'save'; // carousels are kept and revisited
  if (mode === 'send' || mode === 'save') return mode;
  // The test: count what really went out in the last 14 days, plus what is planned from today on.
  // Missed days and old drafts don't count.
  const recent = posts.filter((p) => !p.deleted_at && p.ask && daysBetween(p.date, today) <= 14 && (p.status === 'posted' || p.date >= today));
  const sends = recent.filter((p) => p.ask === 'send').length;
  const saves = recent.filter((p) => p.ask === 'save').length;
  return sends > saves ? 'save' : 'send';
}

/** The ask's wording for a date: rotates through the variants so no two days in a row read the same. */
export function askLine(settings: Settings, ask: AskKey, date: string, morning = true): string {
  const list = settings.askVariants?.[ask]?.filter((l) => l.trim() && (morning || !/morning|start|coffee/i.test(l))) ?? [];
  if (!list.length) return settings.asks[ask];
  return list[Math.abs(daysBetween('2026-01-01', date)) % list.length];
}

export function greetingFor(date: string, morning = true): string {
  if (!morning) return `Good evening. ${dayWish(date)} 🌿`;
  const fest = festivalOn(date);
  if (fest) return `Good morning, and ${fest.greeting} to you and yours ☀️`;
  const weekday = weekdayOf(date);
  return `Good morning. ${dayWish(date)} ${weekday === 1 ? '☕' : '☀️'}`;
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
  /** Subjects already picked earlier in the same Plan my week run. */
  extraScenes?: string[];
  /** Thought or wish, when the creator picks one (else the day's rotation). */
  lineType?: LineType;
  /** My quote: the creator's own line, used word for word (reels and images). */
  quote?: string;
  quoteBy?: string;
}

export function buildRequest({ format, date, settings, posts, ask, idea, remakeOf, extraFirstLines = [], extraScenes = [], lineType, quote, quoteBy }: BriefInput): CreateRequest {
  // My quote applies to reels and single images; the quote leads, so no remake, angle or formula.
  const q = (format === 'reel' || format === 'image') && quote?.trim() ? quote.trim() : undefined;
  if (q) remakeOf = undefined;
  const looks = recentLooks(posts, date);
  const slot = planSlot(date, settings, format);
  // A festival is the day's first post; the evening photo stays an ordinary one.
  const fest = slot?.second ? undefined : festivalOn(date);
  // What went out: the words on the picture when known (what people saw), and the caption's first line.
  // Newest first: the list sent is the last 30, and posts come from the database in id order.
  const recent = [...posts].filter((p) => !p.deleted_at && p.firstLine).sort((a, b) => a.date.localeCompare(b.date)).flatMap((p) => (p.screenText && lineOf(p) !== p.firstLine ? [lineOf(p)!, p.firstLine!] : [p.firstLine!]));
  const time = slot?.time ?? '07:00';
  const morning = time < '12:00';
  const c = creativeFor(date, { ask, morning, format });
  return {
    format,
    date,
    weekday: WEEKDAYS[weekdayOf(date)],
    time: slot?.time ?? '07:00',
    // A festival takes over the day's theme: a warm, sendable greeting, still in the page voice.
    theme: fest ? `${fest.name} greeting (warm and sendable, still calm, no sales tone)` : slot?.theme ?? 'Calm morning',
    greeting: greetingFor(date, morning),
    hashtags: hashtagsFor(date, settings, format),
    idea: idea || (fest ? fest.idea : undefined),
    remakeOf: remakeOf || undefined,
    ask: c.sendTo ? sendToAsk(c.sendTo) : askLine(settings, ask, date, morning),
    sendTo: c.sendTo,
    // Festivals are always a wish; stories have no quote line.
    lineType: format === 'story' || q ? undefined : fest ? 'wish' : (lineType ?? (morning ? c.lineType : 'thought')), // the wish is a morning wish
    captionStyle: c.captionStyle,
    captionOpen: captionOpenFor(date, format),
    lightMood: c.lightMood,
    coverGreeting: c.coverGreeting,
    hindiLine: !!fest && format !== 'story',
    voice: settings.voice,
    captionTemplate: settings.captionTemplate,
    signOff: endLines(settings, '{year}'),
    avoid: [...settings.bannedEmoji, ...settings.stockPhrases],
    recentFirstLines: [...recent, ...extraFirstLines].slice(-30),
    scene: format === 'story' ? undefined : fest ? fest.idea : pickScene(slot?.theme ?? '', looks, date, extraScenes, settings.sceneBank?.length ? settings.sceneBank : undefined, recentLooks(posts, date, 6, true)),
    recentLooks: [...extraScenes, ...looks].slice(0, 20),
    insights: winningInsights(posts, todayIST()),
    promptTemplate: settings.promptTemplate,
    negativePrompt: settings.negativePrompt,
    // One search word per post, the least used lately (it used to offer the same three every time).
    searchWords: (() => {
      const w = searchWordFor(date, posts, settings.searchWords);
      return w ? [w] : settings.searchWords;
    })(),
    detail: format === 'story' || fest ? undefined : c.detail,
    formula: format === 'story' || remakeOf || q ? undefined : FORMULAS[c.formula % FORMULAS.length].name,
    // Fresh content: one message from a long rotation (your idea, a remake or a festival leads
    // instead), and the words recent captions lean on, rested for this post.
    angle: idea || remakeOf || fest || q ? undefined : angleFor(date),
    restWords: overusedWords(posts, date, settings.searchWords, endLines(settings, '{year}')),
    quote: q,
    quoteBy: q && quoteBy?.trim() ? quoteBy.trim() : undefined,
    // One reel a week is filmed on the phone (Friday): real footage reads as original.
    filmIt: format === 'reel' && !fest && weekdayOf(date) === filmDayOf(settings) ? true : undefined,
  };
}
