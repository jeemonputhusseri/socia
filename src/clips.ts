import { apiFetch } from './api';
import { FoundClips, type FoundClip } from './contracts';

/** Free clips for a reel: searched through Socia's server, then fetched by the phone straight from Pixabay. */

/** More than this and each clip is on screen for under two seconds. */
export const MOST_CLIPS = 5;

export async function searchClips(words: string): Promise<FoundClip[]> {
  const res = await apiFetch(`/api/clips?q=${encodeURIComponent(words)}`).catch(() => {
    throw new Error('No connection. Try again when you are online.');
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? 'The search did not work. Try again in a minute.');
  return FoundClips.parse(body).clips;
}

/** Fetches a clip whole, so it can go in the reel. `onBytes` tells how much has come so far. */
export async function fetchClip(clip: Pick<FoundClip, 'id' | 'file'>, onBytes: (bytes: number) => void, signal: AbortSignal): Promise<File> {
  const res = await fetch(clip.file, { signal, referrerPolicy: 'no-referrer' });
  if (!res.ok || !res.body) throw new Error('A clip did not come through. Try again, or pick another one.');
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    bytes += value.length;
    onBytes(bytes);
  }
  return new File(parts, `pixabay-${clip.id}.mp4`, { type: 'video/mp4' });
}

/** The clips that went into a finished reel, on this device, so the same one is not used twice by accident. */
const KEY = 'socia.usedClips';
export function usedClips(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : [];
  } catch {
    return [];
  }
}
export function keepUsed(ids: number[]): void {
  if (!ids.length) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...ids, ...usedClips()])].slice(0, 500)));
  } catch {
    /* only a reminder */
  }
}

/** Pure: "12 MB". */
export const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;
