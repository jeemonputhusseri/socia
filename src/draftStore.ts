import { apiFetch, canCallServer } from './api';
import { fetchClip } from './clips';
import { db } from './db';
import { editItem } from './itemStore';
import { readKept, writeKept } from './kept';
import { neverHere, ReelDraft, setRight, type DraftClip } from './reelDraft';

/** Keeps reel drafts (synced, items.ts) and the clips they use (on this device only). */

type Kept = ReelDraft & { deletedAt?: string | null };

/**
 * The days Claude gave to drafts that were here before drafts had a day. They are kept next to the drafts and not
 * written into them: a save here would beat a change from another phone that has not come in yet.
 */
const DAYS = 'draft-days';

/** The drafts, newest first. One this version of the app cannot read is left out, not touched. */
export async function allDrafts(): Promise<ReelDraft[]> {
  const rows = await db.items.where('kind').equals('reel').toArray();
  const days = readKept<Record<string, string>>(DAYS, {});
  return rows
    .filter((r) => !r.deleted_at)
    .flatMap((r) => {
      const read = ReelDraft.safeParse(r.data);
      return read.success ? [read.data.day === undefined && days[read.data.id] ? { ...read.data, day: days[read.data.id] } : read.data] : [];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const saveDraft = (draft: ReelDraft) => editItem<Kept>('reel', draft.id, () => ({ ...draft, deletedAt: null }));

/** Takes in a draft from a link. One that is here already stays as it is: the owner may have changed it. */
export async function takeDraft(draft: ReelDraft): Promise<'new' | 'here'> {
  let news = false;
  await editItem<Kept>('reel', draft.id, (prev) => {
    news = !prev || !!prev.deletedAt;
    return news ? { ...draft, deletedAt: null } : null;
  });
  return news ? 'new' : 'here';
}

export async function removeDraft(draft: ReelDraft): Promise<void> {
  await editItem<Kept>('reel', draft.id, (prev) => (prev ? { ...prev, deletedAt: new Date().toISOString() } : null));
  await clearClips().catch(() => undefined);
}

let asked = 0;
/** Brings in new drafts from Claude, at most every 5 minutes unless `force`. Quiet: without a connection the next look finds them. */
export async function loadDrafts(force = false): Promise<void> {
  if (!canCallServer() || (!force && Date.now() - asked < 5 * 60_000)) return;
  asked = Date.now();
  try {
    const res = await apiFetch('/api/drafts');
    if (!res.ok) throw new Error(String(res.status));
    const { drafts } = (await res.json()) as { drafts?: unknown[] };
    const read = (drafts ?? []).flatMap((d) => {
      const one = ReelDraft.safeParse(d);
      return one.success ? [one.data] : [];
    });
    writeKept(DAYS, Object.fromEntries(read.flatMap((d) => (d.day ? [[d.id, d.day]] : []))), {});
    await db.transaction('rw', db.items, async () => {
      const here = new Map((await db.items.where('kind').equals('reel').toArray()).map((i) => [i.id, i]));
      const add = [...neverHere(read, new Set(here.keys())), ...setRight(read, here)];
      if (add.length) await db.items.bulkPut(add);
    });
  } catch {
    asked = 0;
  }
}

/* ---------- the clips ---------- */

const CACHE = 'socia-reel-clips';
/** Which copy of a free clip was kept: Pixabay has it in several sizes. */
const FROM = 'x-clip-file';
export const clipKey = (clip: DraftClip) => `/reel-clip/${clip.from}/${clip.id}`;

export async function keptClip(clip: DraftClip): Promise<Blob | null> {
  const found = await (await caches.open(CACHE)).match(clipKey(clip));
  return found ? found.blob() : null;
}

/** Keeps a clip on this device. */
export async function keepClip(clip: DraftClip, file: Blob): Promise<void> {
  try {
    await (await caches.open(CACHE)).put(clipKey(clip), new Response(file, { headers: { 'content-type': file.type || 'video/mp4', ...(clip.from === 'pixabay' && { [FROM]: clip.file }) } }));
  } catch {
    throw new Error('This phone has no room for the clip. Free some space and try again.');
  }
}

/** A much smaller copy of the clip than the draft asks for: the draft was given a sharper one since. */
async function tooSmall(kept: Response, clip: DraftClip): Promise<boolean> {
  return clip.from === 'pixabay' && kept.headers.get(FROM) !== clip.file && (await kept.blob()).size < clip.bytes * 0.7;
}

/** Clips in the drafts that this device does not have yet: each once, though two parts may share one. */
export async function missingClips(draft: ReelDraft): Promise<DraftClip[]> {
  const all = new Map(draft.parts.flatMap((p) => (p.clip ? [[clipKey(p.clip), p.clip] as const] : [])));
  const cache = await caches.open(CACHE);
  const out: DraftClip[] = [];
  for (const [key, clip] of all) {
    const kept = await cache.match(key);
    if (!kept || (await tooSmall(kept, clip))) out.push(clip);
  }
  return out;
}

/** Fetches the free clips that are missing. `onBytes` tells how much has come, over all of them. */
export async function getClips(clips: DraftClip[], onBytes: (bytes: number) => void, signal: AbortSignal): Promise<void> {
  let before = 0;
  for (const clip of clips) {
    if (clip.from !== 'pixabay') continue;
    const file = await fetchClip(clip, (n) => onBytes(before + n), signal);
    await keepClip(clip, file);
    before += file.size;
  }
}

/** Lets go of clips that no draft uses any more. */
async function clearClips(): Promise<void> {
  const used = new Set((await allDrafts()).flatMap((d) => d.parts.flatMap((p) => (p.clip ? [clipKey(p.clip)] : []))));
  const cache = await caches.open(CACHE);
  for (const req of await cache.keys()) if (!used.has(new URL(req.url).pathname)) await cache.delete(req);
}
