import type { CreateResponse } from './contracts';

/**
 * The words on the video, the photo or slide 1 are the caption's quote line, but they are saved apart from
 * it. These keep the two together when the line changes.
 */

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const sameLine = (a: string, b: string) => !!plain(a) && plain(a) === plain(b);

const textOf = (pkg: CreateResponse) =>
  pkg.kind === 'reel' ? (pkg.cards[0]?.text ?? '') : pkg.kind === 'image' ? pkg.textOnImage : pkg.kind === 'carousel' ? (pkg.slides[0]?.text ?? '') : '';
/** The credit under someone else's quote ("~ Rumi"), with its line break. */
const creditOf = (text: string) => /\s*\n~ .+$/.exec(text)?.[0] ?? '';

/** Pure: the line on the video, photo or slide 1, without a credit. */
export const coverLine = (pkg: CreateResponse) => textOf(pkg).slice(0, textOf(pkg).length - creditOf(textOf(pkg)).length);

/** Pure: the package with another line there. A credit stays, unless it is a different quote. */
export function withCover<T extends CreateResponse>(pkg: T, line: string, otherQuote = false): T {
  const text = line + (otherQuote ? '' : creditOf(textOf(pkg)));
  const next = structuredClone(pkg) as CreateResponse;
  if (next.kind === 'reel' && next.cards[0]) next.cards[0].text = text;
  if (next.kind === 'image') next.textOnImage = text;
  if (next.kind === 'carousel' && next.slides[0]) next.slides[0].text = text;
  return next as T;
}

/** Pure: which caption line is the quote: the one on the cover, else one of the hooks, else the first. */
export function quoteAt(pkg: CreateResponse, caption: string): number {
  const lines = caption.split('\n');
  const hooks = 'hooks' in pkg ? pkg.hooks.map((h) => h.line) : [];
  const on = lines.findIndex((l) => sameLine(l, coverLine(pkg)));
  if (on >= 0) return on;
  const hook = lines.findIndex((l) => hooks.some((h) => sameLine(h, l)));
  return hook >= 0 ? hook : lines.findIndex((l) => l.trim());
}

/**
 * Pure: another hook is picked: the cover takes it too. Words you wrote there yourself (neither a hook nor
 * the caption's line) stay, and so does a credited quote.
 */
export function coverFollows<T extends CreateResponse>(pkg: T, caption: string, line: string): T {
  if (!('hooks' in pkg) || creditOf(textOf(pkg))) return pkg;
  const now = coverLine(pkg);
  const linked = pkg.hooks.some((h) => sameLine(h.line, now)) || caption.split('\n').some((l) => sameLine(l, now));
  return linked ? withCover(pkg, line) : pkg;
}

/** Pure: the caption's quote, when the cover still says something else; null when they agree. */
export function newerLine(pkg: CreateResponse, caption: string): string | null {
  if (!('hooks' in pkg) || !caption.trim()) return null;
  const now = coverLine(pkg);
  const lines = caption.split('\n');
  if (lines.some((l) => sameLine(l, now)) || sameLine(lines.slice(0, now.split('\n').length).join(' '), now)) return null;
  // A reel's cover is always the quote. A photo or a first slide may have its own words, unless they are an old hook.
  if (pkg.kind !== 'reel' && !pkg.hooks.some((h) => sameLine(h.line, now))) return null;
  return lines[quoteAt(pkg, caption)]?.trim() || null;
}
