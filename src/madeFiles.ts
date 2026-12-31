import type { Post } from './db';
import type { ReelDraft } from './reelDraft';
import { madeKey } from './made';

/** The finished videos and pictures, kept on this phone so leaving the page does not lose them. Nothing is uploaded. */
const CACHE = 'socia-made';
/** A reel is 10 to 30 MB: the newest few are enough. */
export const KEEP = 5;

interface Note {
  words: string;
  names: string[];
  type: string;
  facts: string;
  bare: boolean;
  at: number;
}
export interface MadeFiles {
  files: File[];
  facts: string;
  /** Made without words, to finish in Edits. */
  bare: boolean;
  /** The words on it (made.ts). When the post has other words now, it has to be made again. */
  words: string;
}

const noteUrl = (id: string) => `/made/${encodeURIComponent(id)}`;
const fileUrl = (id: string, n: number) => `${noteUrl(id)}/${n}`;
type Of = Pick<Post, 'id' | 'pkg'> | ReelDraft;

/** Pure: which notes go when only the newest `most` stay. */
export const tooMany = (notes: { url: string; at: number }[], most = KEEP): string[] => [...notes].sort((a, b) => b.at - a.at).slice(most).map((n) => n.url);

async function drop(cache: Cache, note: string): Promise<void> {
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (path === note || path.startsWith(`${note}/`)) await cache.delete(req);
  }
}

/** Keeps them in place of the ones this post had. False when the phone has no room: then only this screen has them. */
export async function keepFiles(of: Of, files: File[], facts = '', bare = false): Promise<boolean> {
  const [id, words] = madeKey(of);
  try {
    const cache = await caches.open(CACHE);
    await drop(cache, noteUrl(id));
    for (const [n, f] of files.entries()) await cache.put(fileUrl(id, n), new Response(f));
    // The note comes last: without it, half a set is as good as none.
    await cache.put(noteUrl(id), Response.json({ words, names: files.map((f) => f.name), type: files[0]?.type ?? '', facts, bare, at: Date.now() } satisfies Note));
    const notes: { url: string; at: number }[] = [];
    for (const req of await cache.keys()) {
      const url = new URL(req.url).pathname;
      if (url.split('/').length === 3) notes.push({ url, at: ((await (await cache.match(req))!.json()) as Note).at });
    }
    for (const url of tooMany(notes)) await drop(cache, url);
    return true;
  } catch {
    return false;
  }
}

export async function keptFiles(of: Of): Promise<MadeFiles | null> {
  const [id] = madeKey(of);
  try {
    const cache = await caches.open(CACHE);
    const note = (await (await cache.match(noteUrl(id)))?.json()) as Note | undefined;
    if (!note) return null;
    const files: File[] = [];
    for (const [n, name] of note.names.entries()) {
      const found = await cache.match(fileUrl(id, n));
      if (!found) return null;
      files.push(new File([await found.blob()], name, { type: note.type }));
    }
    return { files, facts: note.facts, bare: note.bare, words: note.words };
  } catch {
    return null;
  }
}
