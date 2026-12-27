import type { CreateResponse, ReviewFix } from './contracts';

/**
 * Pure: puts one review fix into the package or caption by finding its exact text. A caption fix
 * looks in the caption first; anything else looks in the package first. A hook changes everywhere it
 * shows: the hook list, the cover and the caption's own line. Returns applied: false when the text isn't there any more
 * (you edited it since), and nothing changes.
 */
export function applyFix(pkg: CreateResponse, caption: string, fix: ReviewFix): { pkg: CreateResponse; caption: string; applied: boolean } {
  const inCaption = caption.includes(fix.find);
  const next = structuredClone(pkg) as unknown;
  let found = false;

  /** Replaces the first string in the package that holds the text. */
  const walk = (node: unknown): unknown => {
    if (found) return node;
    if (typeof node === 'string') {
      if (!node.includes(fix.find)) return node;
      found = true;
      return node.replace(fix.find, () => fix.replace);
    }
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      for (const k of Object.keys(o)) {
        if (k === 'kind') continue;
        o[k] = walk(o[k]);
        if (found) break;
      }
      return o;
    }
    return node;
  };

  const captionFirst = /caption/i.test(fix.where);
  const isHook = /hook|cover/i.test(fix.where);
  if (isHook && 'hooks' in pkg) {
    const put = (s: string) => s.replace(fix.find, () => fix.replace);
    const line = pkg.hooks.find((h) => h.line.includes(fix.find))?.line;
    if (line && !line.includes('\n')) {
      const swap = (s: string) => s.split('\n').map((l) => (l.trim() === line.trim() ? put(l) : l)).join('\n');
      const out = structuredClone(pkg);
      out.hooks = out.hooks.map((h) => ({ ...h, line: swap(h.line) }));
      if (out.kind === 'reel') out.cards = out.cards.map((c) => ({ ...c, text: swap(c.text) }));
      if (out.kind === 'image') out.textOnImage = swap(out.textOnImage);
      if (out.kind === 'carousel') out.slides = out.slides.map((s) => ({ ...s, text: swap(s.text) }));
      return { pkg: out, caption: swap(caption), applied: true };
    }
  }
  if (captionFirst && inCaption) return { pkg, caption: caption.replace(fix.find, () => fix.replace), applied: true };

  const changed = walk(next) as CreateResponse;
  if (found) {
    return { pkg: changed, caption, applied: true };
  }
  if (inCaption) return { pkg, caption: caption.replace(fix.find, () => fix.replace), applied: true };
  return { pkg, caption, applied: false };
}
