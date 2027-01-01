import type { FoundClip, ReelPackage } from './contracts';
import type { Post } from './db';
import { allDrafts, keepClip, saveDraft } from './draftStore';
import { newId } from './db';
import { draftIdOf, LETTERS, PART, ReelDraft, type DraftClip, type DraftLine, type DraftPart } from './reelDraft';
import { greetingSize, loadReelFonts, REEL, setQuote } from './reelVideo';

/** Opens a post's reel in the editor for reel drafts: its words, caption and day go along, and the clips you picked. */

/** A clip picked on the post's own screen. */
export interface PickedClip {
  url: string;
  start: number;
  /** How long it is. */
  seconds: number;
  from?: FoundClip;
}

/** Most of a reel's parts are this long at most; the editor's own slider ends here too. */
const LONGEST = 10;
/** The first line is on the cover. The others come in after it, this far apart. */
const APART = 0.5;

/** Pure: one part for each set of words, and for each clip. Words without a clip wait for one; a clip without words has none. */
export function partsFor(pkg: Pick<ReelPackage, 'cards' | 'greeting'>, clips: (Pick<PickedClip, 'start' | 'seconds'> & { clip: DraftClip })[], set: (text: string) => { size: number; lines: string[] }): DraftPart[] {
  return Array.from({ length: Math.max(pkg.cards.length, clips.length, 1) }, (_, i): DraftPart => {
    const card = pkg.cards[i];
    const mine = clips[i];
    const { size, lines } = set(card?.text ?? '');
    // The editor holds eight lines. What is over goes on the last one.
    const rows = lines.length > 7 ? [...lines.slice(0, 6), lines.slice(6).join(' ')] : lines;
    const out: Omit<DraftLine, 'at' | 'move'>[] = rows.map((text) => ({ text: text.slice(0, 200), letters: 'bold', size }));
    const greeting = i === 0 ? pkg.greeting?.trim() : '';
    if (greeting) out.push({ text: greeting, letters: 'script', size: greetingSize(size) });
    const wanted = card ? card.to - card.from : 3;
    const seconds = Math.max(PART.shortest, Math.min(LONGEST, wanted, mine ? mine.seconds - mine.start : LONGEST));
    return {
      id: `p${i + 1}`,
      clip: mine?.clip ?? null,
      start: mine?.start ?? 0,
      seconds: Math.round(seconds * 10) / 10,
      speed: 1,
      lines: out.map((l, n) => ({ ...l, at: Math.min(n * APART, seconds / 3), move: 'rise' })),
      place: 0.32,
      shade: 0,
      shadow: 'strong',
    };
  });
}

/** Gives the id of the post's draft. One that is there already stays as you left it, but for the caption, which belongs to the post. */
export async function draftOfPost(post: Pick<Post, 'id' | 'date'>, pkg: ReelPackage, caption: string, clips: PickedClip[]): Promise<string> {
  const id = draftIdOf(post.id);
  const had = (await allDrafts()).find((d) => d.id === id);
  if (had) {
    if (had.caption !== caption || had.day !== post.date) await saveDraft({ ...had, caption, day: post.date });
    return id;
  }
  const mine = [];
  for (const c of clips) {
    const clip: DraftClip = c.from ? { from: 'pixabay', id: c.from.id, page: c.from.page, by: c.from.by, ai: c.from.ai, file: c.from.file, bytes: c.from.bytes } : { from: 'phone', id: newId(), name: '' };
    await keepClip(clip, await (await fetch(c.url)).blob());
    mine.push({ clip, start: c.start, seconds: c.seconds });
  }
  await loadReelFonts();
  const ctx = document.createElement('canvas').getContext('2d')!;
  const parts = partsFor(pkg, mine, (text) =>
    setQuote(text, REEL.width - 220, (s, px) => {
      ctx.font = LETTERS.bold.font.replace('{}', String(px));
      return ctx.measureText(s).width;
    }),
  );
  await saveDraft(
    ReelDraft.parse({ id, title: pkg.cards[0]?.text.split('\n')[0].trim().slice(0, 100) || 'Your reel', parts, caption, day: post.date, tune: true, createdAt: new Date().toISOString() }),
  );
  return id;
}
