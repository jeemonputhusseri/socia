import type { CreateResponse } from './contracts';
import { scoreHook } from './hooks';
import type { CheckResult } from './check';
import { longSentences } from './simple';
import { tiredWords } from './tiredWords';

/**
 * "My quote" on Create (17 Dec 2026): the creator types the line; it is rated at once on the
 * device, Gemini can give a second opinion, and the post is written around it word for word.
 * Only reels and single images (a carousel is a list of wishes, a story has no quote line).
 */

const STOP = new Set(['the', 'and', 'that', 'this', 'with', 'your', 'you', 'are', 'for', 'not', 'will', 'have', 'has', 'was', 'what', 'when', 'from', 'into', 'just', 'even', 'they', 'them', 'their', 'there', 'than', 'then', 'only', 'more', 'some', 'every', 'does', 'today', 'morning', 'good']);
const content = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\s']/gu, ' ').split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)));

/** Pure: how much two lines share, 0 to 1 (shared meaningful words over the shorter line's). */
export function lineOverlap(a: string, b: string): number {
  const x = content(a);
  const y = content(b);
  if (x.size < 2 || y.size < 2) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / Math.min(x.size, y.size);
}

/**
 * Pure: the same kind of check as before posting (check.ts), for a line you are still typing. A quote
 * by someone else keeps its words, so only its length and whether it is new are looked at.
 */
export function checkQuote(quote: string, recentLines: string[] = [], by = ''): CheckResult[] {
  const q = quote.trim();
  const hook = scoreHook(q);
  const weak = hook.checks.filter((c) => (c.name === 'Length' || (!by.trim() && c.name === 'Opening')) && c.score < 70).map((c) => `${c.detail}.`.replace(/\.\.$/, '.'));
  const tired = tiredWords(by.trim() ? '' : q);
  const long = !by.trim() && longSentences(q.split(/(?<=[.!?])\s+/), 15).length > 0;
  const similarTo = recentLines.find((r) => lineOverlap(r, q) >= 0.6);
  const result = (id: string, label: string, notes: string[]): CheckResult => ({ id, label, status: notes.length ? 'warn' : 'pass', detail: notes.join(' ') });
  return [
    result('first-line', 'First line', [...weak, ...hook.flags]),
    result('words', 'Words', [
      ...(tired.words.length ? [`Tired or hard: ${tired.words.map((w) => `"${w}"`).join(', ')}. Say it in a plain, fresh way.`] : []),
      ...(long ? ['A sentence is over 15 words; split it.'] : []),
    ]),
    result('new', 'New for your page', similarTo ? [`Close to a recent post: "${similarTo}"`] : []),
  ];
}

const OWN_LINE = 'Your own line, kept word for word.';

/** Pure: the creator's own line in a package written around it (and its author, if someone else's). */
export function ownQuote(pkg: CreateResponse): { quote: string; by?: string } | undefined {
  if (!('hooks' in pkg) || pkg.hooks[0]?.why !== OWN_LINE) return undefined;
  const cover = pkg.kind === 'reel' ? (pkg.cards[0]?.text ?? '') : pkg.kind === 'image' ? pkg.textOnImage : '';
  return { quote: pkg.hooks[0].line, by: /\n~ (.+)$/.exec(cover.trim())?.[1].trim() };
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Pure: puts the creator's quote back exactly as typed wherever the line shows (hook 1, the cover,
 * the text on the photo, the caption's first line), whatever Gemini did with it, and the credit
 * under it when it is someone else's quote. With `lead` (the caption test) a lead line Gemini wrote
 * stays first and the quote goes right after it. Other formats come back unchanged.
 */
export function lockQuote<T extends CreateResponse>(pkg: T, quote: string, by?: string, lead = false): T {
  if (pkg.kind !== 'reel' && pkg.kind !== 'image') return pkg;
  const q = quote.trim();
  if (!q) return pkg;
  const credit = by?.trim() ? `~ ${by.trim()}` : '';
  const cover = credit ? `${q}\n${credit}` : q;
  const spares = pkg.hooks.filter((h) => norm(h.line) !== norm(q)).slice(0, 2);
  const hooks = [{ line: q, why: OWN_LINE }, ...spares];

  const lines = pkg.caption.split('\n');
  const first = lines.findIndex((l) => l.trim());
  // The quote leads; any other copy of it (or of the credit) later in the caption goes.
  const said = norm(pkg.hooks[0]?.line ?? q); // Gemini's version of the quote, if it changed it
  const rest = (first < 0 ? [] : lines.slice(first + 1)).filter((l) => norm(l) !== norm(q) && norm(l) !== said && (!credit || norm(l) !== norm(credit)));
  const before = first < 0 ? [] : lines.slice(0, first);
  const leadLine = lead && first >= 0 && norm(lines[first]) !== norm(q) ? lines[first].trim() : '';
  let caption: string;
  if (leadLine) {
    const body = rest.slice(rest.findIndex((l) => l.trim()) >= 0 ? rest.findIndex((l) => l.trim()) : rest.length);
    caption = [...before, leadLine, '', q, ...(credit ? [credit] : []), ...(body.length ? ['', ...body] : [])].join('\n');
  } else {
    caption = [...before, q, ...(credit ? [credit] : []), ...rest].join('\n');
  }

  if (pkg.kind === 'reel') {
    const [c0, ...more] = pkg.cards;
    const cards = [{ ...c0, text: cover }, ...more.filter((c) => norm(c.text) !== norm(q))];
    return { ...pkg, hooks, cards, caption };
  }
  return { ...pkg, hooks, textOnImage: cover, caption };
}

/** Pure: everything a reader sees except the creator's own quote (for the cliché rewrite, which must not touch it). */
export function withoutQuote(text: string, quote?: string): string {
  return quote?.trim() ? text.split(quote.trim()).join(' ') : text;
}
