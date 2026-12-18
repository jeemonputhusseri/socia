import type { CreateResponse } from './contracts';
import { scoreHook } from './hooks';
import { hardWordsIn, longSentences } from './simple';
import { clichesIn } from './cliches';

/**
 * "My quote" on Create (17 Dec 2026): the creator types the line; it is rated at once on the
 * device, Gemini can give a second opinion, and the post is written around it word for word.
 * Only reels and single images (a carousel is a list of wishes, a story has no quote line).
 */

export interface QuotePoint {
  ok: boolean;
  label: string;
  detail: string;
}

export interface QuoteRating {
  score: number;
  verdict: 'Strong' | 'Good' | 'Needs work';
  points: QuotePoint[];
  /** A recent first line this one is too close to. */
  similarTo?: string;
}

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

/** Pure: an instant rating for a line the creator typed, from the page's own rules. */
export function rateQuote(quote: string, recentLines: string[] = []): QuoteRating {
  const q = quote.trim();
  const hook = scoreHook(q);
  const hard = hardWordsIn(q);
  const long = longSentences(q.split(/(?<=[.!?])\s+/), 15);
  const worn = clichesIn(q);
  const similarTo = recentLines.find((r) => lineOverlap(r, q) >= 0.6);
  const score = Math.max(0, Math.min(100, Math.round(hook.score - Math.min(hard.length * 8, 16) - (long.length ? 10 : 0) - Math.min(worn.length * 10, 20) - (similarTo ? 15 : 0))));
  const points: QuotePoint[] = [
    ...hook.checks.map((c) => ({ ok: c.score >= 70, label: c.name, detail: c.detail })),
    ...hook.flags.map((f) => ({ ok: false, label: 'Watch', detail: f })),
    {
      ok: !hard.length && !long.length,
      label: 'Simple words',
      detail: hard.length ? `Use a plainer word for: ${hard.join(', ')}.` : long.length ? 'A sentence is over 15 words: split it.' : 'Easy for everyone to read.',
    },
    { ok: !worn.length, label: 'Fresh words', detail: worn.length ? `Worn phrase: ${worn.map((w) => `"${w}"`).join(', ')}. People scroll past it.` : 'No worn quote-page phrases.' },
    { ok: !similarTo, label: 'New for your page', detail: similarTo ? `Close to a recent post: "${similarTo}"` : 'Not like anything you posted lately.' },
  ];
  return { score, verdict: score >= 75 ? 'Strong' : score >= 55 ? 'Good' : 'Needs work', points, similarTo };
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
  const hooks = [{ line: q, why: 'Your own line, kept word for word.' }, ...spares];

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
