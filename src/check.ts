import { endLines, isAskLine, OLD_FOLLOW_LINES } from './settings';
import type { Settings } from './settings';
import { SLOP_STRUCTURES, SLOP_TERMS } from './slop';
import { clichesIn } from './cliches';
import { hardWordsIn, longSentences } from './simple';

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
  /** The caption test: the first line is a short lead line, the quote comes after it. */
  lead?: boolean;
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
  const signOff = endLines(settings, '').map((s) => s.trim().toLowerCase());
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

/** The caption test's lead line: short, so it shows whole under a reel before "… more". */
export const LEAD_MIN = 15;
export const LEAD_MAX = 50;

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
  const [min, max] = ctx.lead ? [LEAD_MIN, LEAD_MAX] : [limits.firstLineMin, limits.firstLineMax];
  r.push({
    id: 'first-line',
    label: ctx.lead ? 'Lead line (caption test)' : 'First line',
    status: startsWithEmoji || len > max ? 'fail' : len < min ? 'warn' : 'pass',
    detail: startsWithEmoji ? 'Starts with an emoji; start with a word.' : `${len} characters (aim for ${min} to ${max}${ctx.lead ? '; the quote goes on the next line' : ''}).`,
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
  // Only lines that are not the ask, the sign-off and follow line, or hashtags count ("say good morning
  // to" in the ask, or "Good morning and life quotes" in the follow line, is not a greeting; nor is an
  // older follow line left in a draft).
  const fixed = [...endLines(settings, ctx.year), ...OLD_FOLLOW_LINES].map((l) => l.trim().toLowerCase());
  const greetingLines = nonEmpty
    .map((l) => l.toLowerCase())
    .filter((l) => !l.startsWith('#') && !isAskLine(l, settings) && !fixed.includes(l.trim()));
  const hasGreeting = settings.greetings.some((g) => greetingLines.some((l) => l.includes(g)));
  r.push({
    id: 'greeting',
    label: 'Greeting',
    status: ctx.morning && !hasGreeting ? 'fail' : 'pass',
    detail: hasGreeting ? 'Has a day greeting.' : ctx.morning ? 'Morning posts need a greeting, e.g. "Good morning."' : 'Not needed.',
  });

  // One ask
  const askLines = nonEmpty.filter((l) => !l.startsWith('#') && isAskLine(l, settings)).length;
  const questions = nonEmpty.slice(1).filter((l) => l.endsWith('?')).length;
  const asks = askLines + questions;
  r.push({
    id: 'one-ask',
    label: 'One ask',
    status: asks === 1 ? 'pass' : 'warn',
    detail: asks === 0 ? 'No closing line. Add "For anyone who…" or "Save this for…".' : asks === 1 ? 'One ask.' : `${asks} asks; keep one.`,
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
  // The sign-off must be there; the follow line (added 19 Dec 2026) only warns, so older drafts still pass.
  const ends = endLines(settings, ctx.year);
  const signLines = settings.signOff.map((l) => l.replace('{year}', String(ctx.year)));
  const missing = ends.filter((s) => !text.includes(s));
  const hardMissing = missing.filter((s) => signLines.includes(s));
  r.push({
    id: 'sign-off',
    label: 'Sign-off',
    status: hardMissing.length ? 'fail' : missing.length ? 'warn' : 'pass',
    detail: missing.length ? `Missing: ${missing.join(' / ')}` : 'Complete.',
  });

  // Old line
  const old = lower.includes(settings.oldLine.toLowerCase());
  r.push({ id: 'old-line', label: 'Old line', status: old ? 'fail' : 'pass', detail: old ? 'Remove the old "we remind you…" line.' : 'Gone.' });

  // Simple English: hard words and long sentences lose readers who speak English as a second language
  const hard = hardWordsIn(text);
  const long = longSentences(bodySentences(text, settings));
  r.push({
    id: 'simple-words',
    label: 'Simple words',
    status: hard.length || long.length ? 'warn' : 'pass',
    detail: [
      hard.length ? `Use a plainer word for: ${hard.join(', ')}.` : '',
      long.length ? `${long.length} sentence${long.length > 1 ? 's are' : ' is'} over 18 words: split ${long.length > 1 ? 'them' : 'it'}.` : '',
    ].filter(Boolean).join(' ') || 'Easy to read.',
  });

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

  // Quote-page clichés: the line reads like every other page
  const worn = clichesIn(text);
  r.push({
    id: 'cliches',
    label: 'Clichés',
    status: worn.length ? 'warn' : 'pass',
    detail: worn.length ? `Seen on every quote page: ${worn.map((c) => `"${c}"`).join(', ')}. Say it with something the reader can see.` : 'None.',
  });

  // AI-sounding words and patterns (from the instagram-agent plugin), body only
  const ai = aiTells(text, settings);
  r.push({
    id: 'ai-words',
    label: 'AI-sounding words',
    status: ai.terms.length || ai.patterns.length ? 'warn' : 'pass',
    detail:
      ai.terms.length || ai.patterns.length
        ? [ai.terms.length ? `Swap: ${ai.terms.map((t) => `"${t.find}" → "${t.replace}"`).join(', ')}` : '', ...ai.patterns.map((p) => `${p.name}: ${p.fix}`)]
            .filter(Boolean)
            .join(' ')
        : 'None.',
    fix: ai.terms.length ? (t) => replaceTerms(t, ai.terms) : undefined,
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

/* ---------- AI-sounding words (ported list in ./slop.ts) ---------- */

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const termRx = (find: string, flags = 'i') => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRx(find).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, `${flags}u`);
// "Hashtag wall (5+)" contradicts this page's own rule of exactly five hashtags.
const PATTERNS = SLOP_STRUCTURES.filter((s) => s.id !== 'hashtag-wall').map((s) => ({ ...s, rx: new RegExp(s.source, s.flags) }));
const TERMS = SLOP_TERMS.map((t) => ({ ...t, rx: termRx(t.find) }));

/** The caption body only: no ask line, no sign-off, no hashtags. */
function bodyText(text: string, settings: Settings): string {
  const signOff = endLines(settings, '').map((s) => s.trim().toLowerCase());
  return lines(text)
    .filter((l) => {
      const low = l.toLowerCase();
      return l && !l.startsWith('#') && !isAskLine(l, settings) && !signOff.some((s) => s && low.startsWith(s.slice(0, 12)));
    })
    .join('\n');
}

export function aiTells(text: string, settings: Settings) {
  const body = bodyText(text, settings);
  // Longest first, so "delve into" wins over "delve".
  const terms = TERMS.filter((t) => t.rx.test(body)).sort((a, b) => b.find.length - a.find.length);
  const kept = terms.filter((t, i) => !terms.slice(0, i).some((longer) => longer.find.toLowerCase().includes(t.find.toLowerCase())));
  const patterns = PATTERNS.filter((p) => p.rx.test(body));
  return { terms: kept.map(({ find, replace }) => ({ find, replace })), patterns: patterns.map(({ id, name, fix }) => ({ id, name, fix })) };
}

export function replaceTerms(text: string, terms: { find: string; replace: string }[]): string {
  return terms.reduce((t, { find, replace }) => t.replace(termRx(find, 'gi'), (m) => (m[0] === m[0].toUpperCase() ? replace.charAt(0).toUpperCase() + replace.slice(1) : replace)), text);
}

export function summarise(results: CheckResult[]): { fails: number; warns: number } {
  return {
    fails: results.filter((x) => x.status === 'fail').length,
    warns: results.filter((x) => x.status === 'warn').length,
  };
}

/** Body from the AI + the fixed sign-off and follow line + the day's hashtags. */
export function composeCaption(body: string, settings: Settings, hashtags: string[], year: number): string {
  // The sign-off, then the follow line (Settings), then the hashtags.
  return `${body.trim()}\n\n${endLines(settings, year).join('\n')}\n\n${hashtags.join(' ')}`;
}
