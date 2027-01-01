import { endLines, isAskLine, OLD_FOLLOW_LINES } from './settings';
import type { Settings } from './settings';
import type { CreateResponse } from './contracts';
import { checkCards } from './cards';
import { familyIn } from './family';
import { scoreHook } from './hooks';
import { ownQuote } from './quoteMode';
import { longSentences } from './simple';
import { swapTired, tiredWords } from './tiredWords';

/**
 * The one check before posting. It runs on the phone while you type, over the caption and the text
 * on screen, and gives a handful of results: a "fail" keeps a post from being Ready, a "warn" is
 * only worth a look. Claude's own reading is added to the same card, on a tap.
 * A new rule belongs inside one of these results, never in another panel.
 */
export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  id: string;
  label: string;
  status: CheckStatus;
  /** What to do, in plain words. Empty when it passes. */
  detail: string;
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
// Zero-width characters and non-breaking spaces. The joiner (200D) counts only after a plain letter or
// space: inside an emoji or a Hindi word it belongs there.
const HIDDEN = /[\u200B\u2060\uFEFF\u00A0]|(?<=[A-Za-z\s])[\u200C\u200D]/g;

export function fixLongDashes(text: string): string {
  return text.replace(/(\d)\s*–\s*(?=\d)/g, '$1-').replace(/\s*[—–]\s*(\p{L}?)/gu, (_, next: string) => `. ${next.toUpperCase()}`);
}

export function stripHidden(text: string): string {
  return text.replace(/\u00A0/g, ' ').replace(HIDDEN, '');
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

/** Pure: the words on the picture or video that a reader sees. */
function screenTexts(pkg?: CreateResponse): string[] {
  if (pkg?.kind === 'reel') return pkg.cards.map((c) => c.text);
  if (pkg?.kind === 'image') return [pkg.textOnImage];
  if (pkg?.kind === 'carousel') return pkg.slides.map((s) => s.text);
  return [];
}

/** Lines that must stay as they are: a quote by someone else, and its credit. */
function lockedLines(pkg?: CreateResponse): Set<string> {
  const own = pkg && ownQuote(pkg);
  return new Set(own?.by ? [...own.quote.split('\n'), `~ ${own.by}`].map((l) => l.trim()) : []);
}

const unlocked = (text: string, locked: Set<string>) => (locked.size ? text.split('\n').filter((l) => !locked.has(l.trim())).join('\n') : text);

/** Collects what is wrong for one result; the worst one decides its status. */
class Notes {
  private list: { status: 'warn' | 'fail'; text: string }[] = [];
  add(status: 'warn' | 'fail', when: unknown, text: string) {
    if (when) this.list.push({ status, text });
  }
  result(id: string, label: string): CheckResult {
    const fails = this.list.filter((n) => n.status === 'fail');
    const ordered = [...fails, ...this.list.filter((n) => n.status === 'warn')];
    return { id, label, status: fails.length ? 'fail' : ordered.length ? 'warn' : 'pass', detail: ordered.map((n) => n.text).join(' ') };
  }
}

/** Pure: the check before posting, for a caption and (when there is one) the package it belongs to. */
export function checkPost(text: string, ctx: CheckContext, settings: Settings, pkg?: CreateResponse): CheckResult[] {
  const lower = text.toLowerCase();
  const nonEmpty = lines(text).filter(Boolean);
  const first = nonEmpty[0] ?? '';
  const { limits } = settings;
  const locked = lockedLines(pkg);
  const screen = unlocked(screenTexts(pkg).join('\n'), locked);

  const line = new Notes();
  const len = [...first].length;
  const [min, max] = ctx.lead ? [LEAD_MIN, LEAD_MAX] : [limits.firstLineMin, limits.firstLineMax];
  const emojiFirst = /^\p{Extended_Pictographic}/u.test(first);
  line.add('fail', emojiFirst, 'Starts with an emoji; start with a word.');
  line.add('fail', len > max, `${len} characters; keep it to ${max}.`);
  line.add('warn', !emojiFirst && len < min, `${len} characters; ${min} to ${max} works best.`);
  if (pkg && 'hooks' in pkg) {
    const hook = pkg.hooks.find((h) => nonEmpty.includes(h.line.trim()));
    if (hook) for (const f of scoreHook(hook.line).flags) line.add('warn', true, f);
  }

  // Only lines that are not the ask, the sign-off and follow line, or hashtags count as a greeting ("say
  // good morning to" in the ask is not one; nor is an older follow line left in a draft).
  const greeting = new Notes();
  const fixed = [...endLines(settings, ctx.year), ...OLD_FOLLOW_LINES].map((l) => l.trim().toLowerCase());
  const greetingLines = nonEmpty.map((l) => l.toLowerCase()).filter((l) => !l.startsWith('#') && !isAskLine(l, settings) && !fixed.includes(l));
  const hasGreeting = settings.greetings.some((g) => greetingLines.some((l) => l.includes(g)));
  const hasMood = settings.searchWords.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(text));
  greeting.add('fail', ctx.morning && !hasGreeting, 'Morning posts need a greeting, e.g. "Good morning."');
  greeting.add('warn', ctx.morning && hasGreeting && !lower.includes('good morning'), 'Say "good morning" somewhere: people search it.');
  greeting.add('warn', ctx.morning && !hasMood, `Add a word people search: ${settings.searchWords.join(', ')}.`);

  // The lead line of the caption test ("For everyone who…") looks like a closing line, but is not one.
  const closing = new Notes();
  const asks =
    nonEmpty.slice(ctx.lead ? 1 : 0).filter((l) => !l.startsWith('#') && isAskLine(l, settings)).length + nonEmpty.slice(1).filter((l) => l.endsWith('?')).length;
  closing.add('warn', asks === 0, 'None yet. Add "For anyone who…" or "Save this for…".');
  closing.add('warn', asks > 1, `${asks} of them; keep one.`);

  const words = new Notes();
  const tired = tiredWords(`${unlocked(bodyText(text, settings), locked)}\n${screen}`, settings.stockPhrases);
  words.add('warn', tired.words.length, `Tired or hard: ${tired.words.map((w) => `"${w}"`).join(', ')}. Say it in a plain, fresh way.`);
  for (const p of tired.patterns) words.add('warn', true, `${p.name}: ${p.fix}.`);
  const family = familyIn(`${unlocked(text, locked)}\n${screen}`);
  words.add('warn', family.length, `Mentions family: ${family.map((w) => `"${w}"`).join(', ')}. You asked for posts without that.`);
  words.add('warn', /\bhealing\b/i.test(text) && !ctx.hardDay, '"Healing" is for hard-day posts only.');

  const flow = new Notes();
  const long = longSentences(bodySentences(unlocked(text, locked), settings)).length;
  const variation = sentenceVariation(text, settings);
  flow.add('warn', long, `${long === 1 ? '1 sentence is' : `${long} sentences are`} over 18 words; split ${long === 1 ? 'it' : 'them'}.`);
  flow.add('warn', variation !== null && variation < limits.variationMin, 'The sentences are all about the same length. Put a very short one next to a longer one.');

  const signs = new Notes();
  const emoji = (text.match(EMOJI) ?? []).length;
  const banned = settings.bannedEmoji.filter((e) => text.includes(e));
  signs.add('fail', LONG_DASH.test(unlocked(text, locked)), 'Long dash in the caption; use a full stop.');
  signs.add('fail', banned.length, `Take out ${banned.join(' ')}`);
  signs.add('warn', LONG_DASH.test(screen), 'Long dash in the text on screen.');
  signs.add('warn', emoji < limits.emojiMin || emoji > limits.emojiMax, `${emoji} emoji; ${limits.emojiMin} to ${limits.emojiMax} works best.`);
  signs.add('warn', (text.match(HIDDEN) ?? []).length, 'Hidden characters from a copy and paste.');

  const ending = new Notes();
  const tags = text.match(HASHTAG) ?? [];
  const set = ctx.hashtagSet.map((s) => s.toLowerCase());
  const offSet = tags.filter((t) => !set.includes(t.toLowerCase()));
  const missing = endLines(settings, ctx.year).filter((s) => !text.includes(s));
  const signOff = settings.signOff.map((l) => l.replace('{year}', String(ctx.year)));
  const hardMissing = missing.filter((s) => signOff.includes(s));
  // The sign-off must be there; the follow line (added 19 Dec 2026) only warns, so older drafts still pass.
  ending.add('fail', hardMissing.length, `Sign-off missing: ${hardMissing.join(' / ')}`);
  ending.add('fail', tags.length !== 5, `${tags.length} hashtags; use exactly 5.`);
  ending.add('fail', !/#lifeisbeautiful\b/i.test(text), 'Add #lifeisbeautiful.');
  ending.add('fail', ctx.morning && !/#goodmorning\b/i.test(text), 'Morning posts need #goodmorning.');
  ending.add('fail', lower.includes(settings.oldLine.toLowerCase()), 'Take out the old "we remind you…" line.');
  ending.add('warn', missing.length > hardMissing.length, `Follow line missing: ${missing.filter((s) => !hardMissing.includes(s)).join(' / ')}`);
  ending.add('warn', tags.length === 5 && !(nonEmpty.at(-1) ?? '').split(/\s+/).every((w) => w.startsWith('#')), 'Put the hashtags on the last line.');
  ending.add('warn', tags.length === 5 && offSet.length, `Not in today's set: ${offSet.join(' ')}`);

  const out = [
    line.result('first-line', ctx.lead ? 'Lead line' : 'First line'),
    greeting.result('greeting', 'Greeting'),
    closing.result('closing', 'Closing line'),
    words.result('words', 'Words'),
    flow.result('flow', 'Sentences'),
    signs.result('signs', 'Emoji and signs'),
    ending.result('ending', 'Sign-off and hashtags'),
  ];
  if (pkg?.kind === 'reel') {
    const timing = new Notes();
    for (const issue of checkCards(pkg.cards, pkg.shotPlan.lengthSec)) timing.add('warn', true, issue.message);
    out.push(timing.result('screen', 'Text on screen'));
  }
  return out;
}

/**
 * Pure: the fixes that need no thought, made everywhere a reader sees them: long dashes, hidden
 * characters, banned emoji, and tired words with a sure swap. The closing line, sign-off and
 * hashtags keep their words, and a quote by someone else is never touched.
 */
export function fixEasy(text: string, settings: Settings, pkg?: CreateResponse): { text: string; pkg?: CreateResponse } {
  const locked = lockedLines(pkg);
  const ends = endLines(settings, '').map((s) => s.trim().toLowerCase().slice(0, 12)).filter(Boolean);
  const clean = (l: string) => {
    if (locked.has(l.trim())) return l;
    const plain = fixLongDashes(stripHidden(l));
    const banned = settings.bannedEmoji.filter((e) => plain.includes(e));
    const out = banned.length ? banned.reduce((t, e) => t.split(e).join(''), plain).replace(/[ \t]+(?=[.,!?]|$)/g, '').replace(/ {2,}/g, ' ') : plain;
    const low = out.trim().toLowerCase();
    return !low || low.startsWith('#') || isAskLine(out, settings) || ends.some((e) => low.startsWith(e)) ? out : swapTired(out);
  };
  const all = (t: string) => t.split('\n').map(clean).join('\n');
  if (!pkg || pkg.kind === 'story') return { text: all(text), pkg };
  const next = structuredClone(pkg);
  next.hooks = next.hooks.map((h) => ({ ...h, line: all(h.line) }));
  if (next.kind === 'reel') next.cards = next.cards.map((c) => ({ ...c, text: all(c.text) }));
  if (next.kind === 'image') next.textOnImage = all(next.textOnImage);
  if (next.kind === 'carousel') next.slides = next.slides.map((s) => ({ ...s, text: all(s.text) }));
  return { text: all(text), pkg: next };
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
