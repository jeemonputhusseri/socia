import { z } from 'zod';
import type { FoundClip } from '../../src/contracts';

/**
 * Free clips from Pixabay, for a reel. Its rules (pixabay.com/api/docs, read 31 Dec 2026): a search is kept
 * for 24 hours, people see where the clips come from, and no mass downloads. Its licence allows a reel with
 * words on the clip, with no credit. Pexels is not here: it has paused new API keys.
 */
const HOST = 'https://cdn.pixabay.com/';
/** A reel is 1440 wide (2K); a little less still looks sharp. The least is for clips that have nothing better. */
const SHARP = 1400;
const LEAST = 1000;
/** Too heavy to fetch on a phone. */
const HEAVY = 80_000_000;
const SHORTEST = 3;

const Copy = z.object({ url: z.string(), width: z.number(), height: z.number(), size: z.number(), thumbnail: z.string().default('') });
type Copy = z.infer<typeof Copy>;
const Hit = z.object({
  id: z.number(),
  pageURL: z.string(),
  tags: z.string().default(''),
  duration: z.number(),
  user: z.string().default(''),
  videos: z.object({ large: Copy.optional(), medium: Copy.optional(), small: Copy.optional(), tiny: Copy.optional() }),
});

/** How wide the 9:16 part of a picture is: what is left of it in a reel. */
const reelWidth = (c: Copy) => Math.min(c.width, (c.height * 9) / 16);

/** Pure: Pixabay's answer as clips that suit a reel, the upright ones first, otherwise in Pixabay's order. */
export function toClips(hits: unknown[]): FoundClip[] {
  const out: FoundClip[] = [];
  for (const raw of hits) {
    const hit = Hit.safeParse(raw); // one odd clip does not spoil the rest
    if (!hit.success || hit.data.duration < SHORTEST) continue;
    const { id, pageURL, tags, duration, user, videos } = hit.data;
    // A size Pixabay does not have comes with an empty address.
    const copies = [videos.tiny, videos.small, videos.medium, videos.large].filter((c): c is Copy => !!c && c.url.startsWith(HOST) && c.size > 0);
    const fit = copies.filter((c) => reelWidth(c) >= LEAST && c.size <= HEAVY);
    const worth = (c: Copy) => Math.min(reelWidth(c), SHARP);
    const file = fit.sort((a, b) => worth(b) - worth(a) || a.size - b.size)[0];
    if (!file || !pageURL.startsWith('https://pixabay.com/')) continue;
    out.push({
      id,
      page: pageURL,
      by: user,
      seconds: duration,
      upright: file.height > file.width,
      ai: /\bai[ -]?(generated|made|art)\b/i.test(tags),
      picture: copies.find((c) => c.thumbnail.startsWith(HOST))?.thumbnail ?? '',
      preview: copies[0].url,
      file: file.url,
      bytes: file.size,
    });
  }
  return [...out.filter((c) => c.upright), ...out.filter((c) => !c.upright)];
}

/** Pure: the words as they are searched and kept. Pixabay takes at most 100 characters. */
export const searchWords = (q: string) => q.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 100).trim();

/** Asks Pixabay. Its errors never carry the address, which holds the key. */
export async function findClips(key: string, words: string): Promise<FoundClip[]> {
  // Pixabay cannot ask for upright videos only, so it gives as many as it can and the best are kept.
  const params = new URLSearchParams({ key, q: words, video_type: 'film', safesearch: 'true', per_page: '200' });
  const res = await fetch(`https://pixabay.com/api/videos/?${params}`, { signal: AbortSignal.timeout(9000) }).catch(() => {
    throw new Error('Pixabay did not answer. Try again in a minute.');
  });
  if (res.status === 429) throw new Error('Pixabay needs a short break. Try again in a minute.');
  if (!res.ok) {
    const why = await res.text().catch(() => '');
    throw new Error(/api key/i.test(why) ? 'Pixabay did not accept the key. Check PIXABAY_API_KEY in Netlify.' : `Pixabay could not search (${res.status}). Try other words.`);
  }
  const body = z.object({ hits: z.array(z.unknown()) }).safeParse(await res.json().catch(() => null));
  if (!body.success) throw new Error('Pixabay gave an odd answer. Try again in a minute.');
  return toClips(body.data.hits);
}
