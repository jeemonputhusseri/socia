import { familyIn } from './family';
import { editItem } from './itemStore';

/**
 * The idea bank: anything that might become a post. Text, a few random words, a link, or an
 * image that Gemini read. Each idea is saved and synced on its own (items.ts), so ideas added on
 * two devices at once both survive. A deleted idea keeps a `deletedAt` so the delete syncs.
 */
export interface Idea {
  id: string;
  /** The idea in words: what you typed, or what Gemini read from an image. */
  text: string;
  /** Your own note, if any. */
  note?: string;
  /** A link shared in (Instagram can't be read by apps, so this is kept for you to open). */
  link?: string;
  source: 'text' | 'image' | 'share';
  /** The image's thumbnail is kept on the device that added it (see thumbFor). */
  hasImage?: boolean;
  createdAt: string;
  updatedAt: string;
  /** Set once a post is written from it. */
  usedAt?: string;
  usedOn?: string;
  deletedAt?: string;
}

const now = () => new Date().toISOString();
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `i${Date.now()}${Math.random().toString(36).slice(2, 8)}`);

/** Pure: one list from two, keeping each idea's latest version; deleted ones older than 30 days drop out. */
export function mergeIdeas(a: Idea[] = [], b: Idea[] = [], at = Date.now()): Idea[] {
  const byId = new Map<string, Idea>();
  for (const i of [...a, ...b]) {
    const have = byId.get(i.id);
    if (!have || i.updatedAt > have.updatedAt) byId.set(i.id, i);
  }
  return [...byId.values()]
    .filter((i) => !i.deletedAt || at - Date.parse(i.deletedAt) < 30 * 86_400_000)
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt));
}

/** The ready-made ideas about family stay saved but are not shown or used (family.ts). Ideas you added yourself always are. */
const hidden = (i: Idea) => /^(viral|mine)-/.test(i.id) && familyIn(`${i.text} ${i.note ?? ''}`).length > 0;

export const liveIdeas = (ideas: Idea[] = []) => ideas.filter((i) => !i.deletedAt && !hidden(i));
export const unusedIdeas = (ideas: Idea[] = []) => liveIdeas(ideas).filter((i) => !i.usedAt);

export async function addIdea(i: Omit<Idea, 'id' | 'createdAt' | 'updatedAt'>): Promise<Idea> {
  const idea: Idea = { ...i, id: newId(), createdAt: now(), updatedAt: now() };
  await editItem<Idea>('idea', idea.id, () => idea);
  return idea;
}

export async function updateIdea(id: string, patch: Partial<Idea>): Promise<void> {
  await editItem<Idea>('idea', id, (i) => (i ? { ...i, ...patch, updatedAt: now() } : null));
}

export const deleteIdea = (id: string) => {
  dropThumb(id);
  return updateIdea(id, { deletedAt: now() });
};

export const markUsed = (id: string, date: string) => updateIdea(id, { usedAt: now(), usedOn: date });

/* ---------- thumbnails, on this device only ---------- */

const THUMB = (id: string) => `socia.idea.${id}`;

export function thumbFor(id: string): string | null {
  try {
    return localStorage.getItem(THUMB(id));
  } catch {
    return null;
  }
}

export function keepThumb(id: string, dataUrl: string): void {
  try {
    localStorage.setItem(THUMB(id), dataUrl);
  } catch {
    /* storage full: the idea still has its text */
  }
}

function dropThumb(id: string): void {
  try {
    localStorage.removeItem(THUMB(id));
  } catch {
    /* nothing kept */
  }
}

/** Shrinks an image to a JPEG data URL no wider or taller than `max` pixels. */
export async function shrinkImage(file: Blob, max: number, quality = 0.75): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}
