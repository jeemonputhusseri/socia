import { newId } from './db';
import { allDrafts, saveDraft } from './draftStore';
import { ReelDraft, type DraftLine } from './reelDraft';

/** A reel draft the owner starts on the phone, from nothing. The others come from Claude, or from a post (postDraft.ts). */

const OWN = 'own-';
const NAMELESS = 'New reel';
export const isOwn = (id: string) => id.startsWith(OWN);

/** Pure: one part with one empty line, on no day. Socia picks its look once it has a clip. */
export const emptyDraft = (id: string, now: string): ReelDraft =>
  ReelDraft.parse({
    id: `${OWN}${id}`,
    title: NAMELESS,
    parts: [{ id: 'p1', clip: null, seconds: 6, lines: [{ text: '', letters: 'bold', size: 90 }], place: 0.32, shadow: 'strong' }],
    day: null,
    tune: true,
    createdAt: now,
  });

const words = (d: Pick<ReelDraft, 'parts'>) => d.parts.flatMap((p) => p.lines.map((l) => l.text.trim())).filter(Boolean);

/** Pure: started and then left as it was. */
export const untouched = (d: ReelDraft) => isOwn(d.id) && !words(d).length && !d.parts.some((p) => p.clip) && !d.caption.trim();

/** Pure: a draft of your own is called by the words of its first part. */
export function named(d: ReelDraft): ReelDraft {
  if (!isOwn(d.id)) return d;
  const first = d.parts.find((p) => p.lines.some((l) => l.text.trim()));
  const title = (first ? words({ parts: [first] }).join(' ') : '').slice(0, 100).trim() || NAMELESS;
  return title === d.title ? d : { ...d, title };
}

/** Starts one and gives its id. One that was started and left empty is used again, so they do not pile up. */
export async function startDraft(): Promise<string> {
  const had = (await allDrafts()).find(untouched);
  if (had) return had.id;
  const draft = emptyDraft(newId(), new Date().toISOString());
  await saveDraft(draft);
  return draft.id;
}

/** Most lines a part can have. */
export const MOST_LINES = 8;
/** Each new line comes in this long after the one before it. */
const APART = 0.5;

/** Pure: one long line as several, at the size that fits. `room` is how many lines there may be. No word is lost. */
export function breakLine(line: DraftLine, seconds: number, room: number, set: (text: string) => { size: number; lines: string[] }): DraftLine[] {
  const { size, lines } = set(line.text.trim());
  const rows = lines.length > room ? [...lines.slice(0, room - 1), lines.slice(room - 1).join(' ')] : lines;
  return rows.map((text, i) => ({ ...line, text, size: Math.min(size, line.size), at: Math.max(line.at, Math.min(line.at + i * APART, seconds / 3)) }));
}
