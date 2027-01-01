import { z } from 'zod';
import type { FoundPhoto } from '../../src/contracts';
import { askPixabay } from './pixabay';

/**
 * Free photos from Pixabay, for a carousel or a single picture. Its rules (pixabay.com/api/docs and
 * /service/terms, read 1 Jan 2027): as for clips, and a photo goes through our server, never straight into the
 * post from Pixabay's address. Its licence allows a photo with words on it in a post, with no credit; people
 * who can be recognised and brands may need their own yes, so Socia does not pick those by itself.
 */
const HOSTS = ['https://pixabay.com/get/', 'https://cdn.pixabay.com/'];
const ours = (url: string) => HOSTS.some((h) => url.startsWith(h));
/** How much is left of it at 4:5. A usual 2:3 photo gives 853 at the size Pixabay lets everyone have. */
const LEAST = 800;
/** A Netlify answer holds 6 MB. */
const HEAVY = 5_000_000;

const Hit = z.object({
  id: z.number(),
  pageURL: z.string(),
  tags: z.string().default(''),
  user: z.string().default(''),
  webformatURL: z.string(),
  largeImageURL: z.string(),
  /** Only with a key Pixabay has given full access. */
  fullHDURL: z.string().optional(),
  imageWidth: z.number().positive(),
  imageHeight: z.number().positive(),
  /** Not in its documents, so it may be missing. */
  isAiGenerated: z.boolean().optional(),
});

const PEOPLE = /\b(wom[ae]n|m[ae]n|girls?|boys?|child(ren)?|kids?|bab(y|ies)|toddler|people|person|human|portrait|model|face|couple|family|mother|father|bride|groom|lady|selfie|logo|brand|trademark)\b/i;

/** Pure: Pixabay's answer as photos that stay sharp at 4:5, in Pixabay's order. */
export function toPhotos(hits: unknown[]): FoundPhoto[] {
  const out: FoundPhoto[] = [];
  for (const raw of hits) {
    const hit = Hit.safeParse(raw); // one odd photo does not spoil the rest
    if (!hit.success) continue;
    const { id, pageURL, tags, user, webformatURL, largeImageURL, fullHDURL, imageWidth, imageHeight, isAiGenerated } = hit.data;
    const most = fullHDURL ? 1920 : 1280;
    const scale = Math.min(1, most / Math.max(imageWidth, imageHeight));
    if (Math.min(imageWidth, imageHeight * 0.8) * scale < LEAST) continue;
    const file = fullHDURL || largeImageURL;
    if (!pageURL.startsWith('https://pixabay.com/') || !ours(webformatURL) || !ours(file)) continue;
    out.push({ id, page: pageURL, by: user, ai: isAiGenerated ?? /\bai[ -]?(generated|made|art)\b/i.test(tags), people: PEOPLE.test(tags), picture: webformatURL, file });
  }
  return out;
}

export const findPhotos = async (key: string, words: string): Promise<FoundPhoto[]> =>
  toPhotos(await askPixabay('/api/', key, words, { image_type: 'photo', orientation: 'vertical', min_width: String(LEAST), per_page: '100' }));

/** Fetches one photo for the phone, from Pixabay only. */
export async function getPhoto(url: string): Promise<{ bytes: ArrayBuffer; type: string }> {
  if (!ours(url)) throw new Error('That is not a photo from Pixabay.');
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) }).catch(() => null);
  const type = res?.headers.get('content-type')?.split(';')[0] ?? '';
  // Its addresses work for a day.
  if (!res?.ok || (res.url && !ours(res.url)) || !/^image\/(jpeg|png|webp)$/.test(type)) throw new Error('A photo did not come through. Try again, or pick another one.');
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > HEAVY) throw new Error('That photo is too big. Pick another one.');
  return { bytes, type };
}
