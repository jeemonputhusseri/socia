import { apiFetch } from './api';
import { FoundPhotos, type FoundPhoto } from './contracts';

/** Free photos for a carousel or a single picture, found and fetched through Socia's server. */

/** When a post has no search words of its own. They fit the page. */
const CALM = ['morning light window', 'flowers soft light', 'quiet nature sunrise'];
export const photoTerms = (terms: string[]) => {
  const own = [...new Set(terms.map((t) => t.trim()).filter(Boolean))];
  return own.length ? own : CALM;
};

async function ask(query: string): Promise<Response> {
  const res = await apiFetch(`/api/photos?${query}`).catch(() => {
    throw new Error('No connection. Try again when you are online.');
  });
  if (res.ok) return res;
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? 'That did not work. Try again in a minute.');
}

export const searchPhotos = async (words: string): Promise<FoundPhoto[]> => FoundPhotos.parse(await (await ask(`q=${encodeURIComponent(words)}`)).json()).photos;

export async function fetchPhoto(photo: Pick<FoundPhoto, 'id' | 'file'>): Promise<File> {
  const blob = await (await ask(`file=${encodeURIComponent(photo.file)}`)).blob();
  return new File([blob], `pixabay-${photo.id}.jpg`, { type: blob.type });
}

/** The first ones are on many other pages, so the pick is from this many. */
const WIDE = 24;

/**
 * Pure: one photo for each of `slides`, slide n from search n (and round again), never the same one twice, never one
 * in `not`, one made with AI, or one that shows people or a brand. A slide with nothing that fits is left out.
 */
export function pickPhotos(slides: number[], searches: FoundPhoto[][], not: ReadonlySet<number>, random: () => number = Math.random): Map<number, FoundPhoto> {
  const taken = new Set(not);
  const out = new Map<number, FoundPhoto>();
  for (const i of slides) {
    for (let n = 0; n < searches.length; n++) {
      const fit = searches[(i + n) % searches.length].filter((p) => !p.ai && !p.people && !taken.has(p.id)).slice(0, WIDE);
      if (!fit.length) continue;
      const photo = fit[Math.floor(random() * fit.length)];
      taken.add(photo.id);
      out.set(i, photo);
      break;
    }
  }
  return out;
}

/** The photos that went into finished posts, on this device, so the same one is not used twice by accident. */
const KEY = 'socia.usedPhotos';
export function usedPhotos(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : [];
  } catch {
    return [];
  }
}
export function keepUsedPhotos(ids: number[]): void {
  if (!ids.length) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...ids, ...usedPhotos()])].slice(0, 500)));
  } catch {
    /* only a reminder */
  }
}
