import type { Settings } from './settings';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  fix?: (text: string) => string;
}

export interface CheckContext {
  morning: boolean;
  hashtagSet: string[];
  hardDay: boolean;
  year: number;
}

const EMOJI = /\p{Extended_Pictographic}/gu;
const HASHTAG = /#[\p{L}\p{N}_]+/gu;
const LONG_DASH = /[—–]/;
const HIDDEN = /[​-‍⁠﻿ ]/g;

export function fixLongDashes(text: string): string {
  return text.replace(/\s*[—–]\s*/g, '. ');
}

export function stripHidden(text: string): string {
  return text.replace(/ /g, ' ').replace(HIDDEN, '');
}

function lines(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim());
}

/** Sentences of the caption body: no sign-off lines, no hashtag line. */
function bodySentences(text: string, settings: Settings): string[] {
  const signOff = settings.signOff.map((s) => s.replace('{year}', '').trim().toLowerCase());
  const body = lines(text)
    .filter((l) => l && !l.startsWith('#') && !signOff.some((s) => s && l.toLowerCase().startsWith(s.slice(0, 12))))
    .join('\n');
  return body
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.replace(EMOJI, '').trim().split(/\s+/).filter(Boolean).length > 0);
}

/** Coefficient of variation of sentence word counts: how much sentence length varies. */
export function sentenceVariation(text: string, settings: Settings): number | null {
  const counts = bodySentences(text, settings).map((s) => s.replace(EMOJI, '').trim().split(/\s+/).filter(Boolean).length);
  if (counts.length < 3) return null;
  const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
  const sd = Math.sqrt(counts.reduce((a, b) => a + (b - mean) ** 2, 0) / counts.length);
  return mean ? sd / mean : null;
}

export function checkCaption(raw: string, ctx: CheckContext, settings: Settings): CheckResult[] {
  const text = raw;
  const lower = text.toLowerCase();
  const all = lines(text);
  const nonEmpty = all.filter(Boolean);
  const first = nonEmpty[0] ?? '';
  const { limits } = settings;
  const r: CheckResult[] = [];

  // First line
  const startsWithEmoji = /^\p{Extended_Pictographic}/u.test(first);
  const len = [...first].length;
  r.push({
    id: 'first-line',
    label: 'First line',
    status: startsWithEmoji || len > limits.firstLineMax ? 'fail' : len < limits.firstLineMin ? 'warn' : 'pass',
    detail: startsWithEmoji ? 'Starts with an emoji; start with a word.' : `${len} characters (aim for ${limits.firstLineMin} to ${limits.firstLineMax}).`,
  });

  // Hashtags: exactly 5, at the end, from the day's set
  const tags = text.match(HASHTAG) ?? [];
  const lastLine = nonEmpty[nonEmpty.length - 1] ?? '';
  const lastIsTags = lastLine.split(/\s+/).every((w) => w.startsWith('#'));
  const offSet = tags.filter((t) => !ctx.hashtagSet.map((s) => s.toLowerCase()).includes(t.toLowerCase()));
  r.push({
    id: 'hashtags',
    label: 'Hashtags',
    status: tags.length !== 5 ? 'fail' : !lastIsTags || offSet.length ? 'warn' : 'pass',
    detail:
      tags.length !== 5
        ? `${tags.length} hashtags; use exactly 5.`
        : !lastIsTags
          ? 'Put the hashtags on the last line.'
          : offSet.length
            ? `Not in today's set: ${offSet.join(' ')}`
            : "5 tags from today's set.",
  });

  // Brand tags
  const hasLib = /#lifeisbeautiful\b/i.test(text);
  const hasGm = /#goodmorning\b/i.test(text);
  r.push({
    id: 'brand-tags',
    label: 'Brand tags',
    status: !hasLib || (ctx.morning && !hasGm) ? 'fail' : 'pass',
    detail: !hasLib ? 'Add #lifeisbeautiful.' : ctx.morning && !hasGm ? 'Morning posts need #goodmorning.' : 'Present.',
  });

  // Long dashes
  r.push({
    id: 'long-dash',
    label: 'Long dashes',
    status: LONG_DASH.test(text) ? 'fail' : 'pass',
    detail: LONG_DASH.test(text) ? 'Replace long dashes with a full stop.' : 'None.',
    fix: LONG_DASH.test(text) ? fixLongDashes : undefined,
  });

  // Banned emoji
  const banned = settings.bannedEmoji.filter((e) => text.includes(e));
  r.push({
    id: 'banned-emoji',
    label: 'Banned emoji',
    status: banned.length ? 'fail' : 'pass',
    detail: banned.length ? `Remove ${banned.join(' ')}` : 'None.',
  });

  // Emoji count (body only, sign-off emoji included as the reader sees them)
  const emojiCount = (text.match(EMOJI) ?? []).length;
  r.push({
    id: 'emoji-count',
    label: 'Emoji count',
    status: emojiCount < limits.emojiMin || emojiCount > limits.emojiMax ? 'warn' : 'pass',
    detail: `${emojiCount} (aim for ${limits.emojiMin} to ${limits.emojiMax}).`,
  });

  // Greeting
  // Only lines that are not the ask or hashtags count ("say good morning to" in the ask is not a greeting)
  const greetingLines = nonEmpty
    .map((l) => l.toLowerCase())
    .filter((l) => !l.startsWith('#') && !settings.askPhrases.some((p) => l.includes(p)));
  const hasGreeting = settings.greetings.some((g) => greetingLines.some((l) => l.includes(g)));
  r.push({
    id: 'greeting',
    label: 'Greeting',
    status: ctx.morning && !hasGreeting ? 'fail' : 'pass',
    detail: hasGreeting ? 'Has a day greeting.' : ctx.morning ? 'Morning posts need a greeting, e.g. "Good morning."' : 'Not needed.',
  });

  // One ask
  const askHits = settings.askPhrases.filter((p) => lower.includes(p));
  const uniqueAsks = askHits.filter((p) => !askHits.some((q) => q !== p && q.includes(p)));
  const questions = nonEmpty.slice(1).filter((l) => l.endsWith('?')).length;
  const asks = uniqueAsks.length + questions;
  r.push({
    id: 'one-ask',
    label: 'One ask',
    status: asks === 1 ? 'pass' : 'warn',
    detail: asks === 0 ? 'No ask. Add "Send this to…" or "Save this for…".' : asks === 1 ? 'One ask.' : `${asks} asks; keep one.`,
  });

  // Search words
  const hasGmWords = lower.includes('good morning');
  const hasMood = settings.searchWords.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(text));
  r.push({
    id: 'search-words',
    label: 'Search words',
    status: ctx.morning && (!hasGmWords || !hasMood) ? 'warn' : 'pass',
    detail: hasGmWords && hasMood ? 'Has "good morning" and a mood word.' : `Add "good morning" and one of ${settings.searchWords.join(', ')}.`,
  });

  // Healing only on hard days
  const healing = /\bhealing\b/i.test(text);
  r.push({
    id: 'healing',
    label: 'Healing words',
    status: healing && !ctx.hardDay ? 'warn' : 'pass',
    detail: healing && !ctx.hardDay ? '"Healing" is for hard-day posts only.' : 'Fine.',
  });

  // Sign-off
  const missing = settings.signOff
    .map((s) => s.replace('{year}', String(ctx.year)))
    .filter((s) => !text.includes(s));
  r.push({
    id: 'sign-off',
    label: 'Sign-off',
    status: missing.length ? 'fail' : 'pass',
    detail: missing.length ? `Missing: ${missing.join(' / ')}` : 'Complete.',
  });

  // Old line
  const old = lower.includes(settings.oldLine.toLowerCase());
  r.push({ id: 'old-line', label: 'Old line', status: old ? 'fail' : 'pass', detail: old ? 'Remove the old "we remind you…" line.' : 'Gone.' });

  // Sentence variety
  const variation = sentenceVariation(text, settings);
  r.push({
    id: 'variety',
    label: 'Sentence variety',
    status: variation !== null && variation < limits.variationMin ? 'warn' : 'pass',
    detail: variation === null ? 'Too short to judge.' : `Variation ${variation.toFixed(2)} (aim for ${limits.variationMin} or more).`,
  });

  // Stock phrases
  const stock = settings.stockPhrases.filter((p) => lower.includes(p.toLowerCase()));
  r.push({
    id: 'stock',
    label: 'Stock phrases',
    status: stock.length ? 'warn' : 'pass',
    detail: stock.length ? `Reads machine-written: ${stock.join(', ')}` : 'None.',
  });

  // Hidden characters
  const hidden = (text.match(HIDDEN) ?? []).length;
  r.push({
    id: 'hidden',
    label: 'Hidden characters',
    status: hidden ? 'warn' : 'pass',
    detail: hidden ? `${hidden} hidden or non-breaking characters.` : 'None.',
    fix: hidden ? stripHidden : undefined,
  });

  return r;
}

export function summarise(results: CheckResult[]): { fails: number; warns: number } {
  return {
    fails: results.filter((x) => x.status === 'fail').length,
    warns: results.filter((x) => x.status === 'warn').length,
  };
}

/** Body from the AI + the fixed sign-off + the day's hashtags. */
export function composeCaption(body: string, settings: Settings, hashtags: string[], year: number): string {
  const signOff = settings.signOff.map((s) => s.replace('{year}', String(year))).join('\n');
  return `${body.trim()}\n\n${signOff}\n\n${hashtags.join(' ')}`;
}
