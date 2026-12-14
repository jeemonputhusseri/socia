import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { geminiJson } from './gemini';
import { Ig } from './instagram';
import { loadToken } from './pull';
import { picture } from './postedReview';

/** POST body: which posts to read the on-screen words of (Instagram media ids). */
export const ScreenTextRequest = z.object({ screenText: z.object({ ids: z.array(z.string().regex(/^\d+$/)).min(1).max(8) }) });

/** Pure: the instruction for reading the words on a post's cover. */
export const SCREEN_TEXT_PROMPT = [
  'This is the cover (first frame) of an Instagram post from a quote page.',
  'Copy the main words written ON the picture exactly as they appear: the quote or message, in reading order, with its own line breaks.',
  'Leave out: a separate small greeting line ("Good morning", "Happy Sunday"), usernames or @handles, logos, watermarks and app buttons.',
  'Fix nothing and add nothing. If there are no words on the picture, return an empty string.',
  'Return only JSON: {"text":"the words","greeting":"the small greeting line, or empty"}',
].join('\n');

/** Pure: the reply as clean text ('' when none). */
export function parseScreenText(raw: string): string {
  try {
    const v = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { text?: unknown };
    const text = typeof v.text === 'string' ? v.text : '';
    return text
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n')
      .slice(0, 300);
  } catch {
    return '';
  }
}

/** The cover's address: a reel's thumbnail, a photo itself, or a carousel's first picture. */
async function coverUrl(ig: Ig, id: string): Promise<string | null> {
  const m = await ig.get(id, { fields: 'media_type,thumbnail_url,media_url,children{media_type,media_url,thumbnail_url}' });
  if (m.media_type === 'VIDEO') return m.thumbnail_url ?? null;
  if (m.media_type === 'CAROUSEL_ALBUM') {
    const first = m.children?.data?.[0];
    return (first?.media_type === 'VIDEO' ? first?.thumbnail_url : first?.media_url) ?? m.media_url ?? null;
  }
  return m.media_url ?? m.thumbnail_url ?? null;
}

/**
 * Reads the words on each post's cover with Gemini (the best model, full thinking), because the
 * quote on the picture is what people see, while the caption can say something else.
 * Returns id -> words; '' when the picture has none; a post that failed is left out (tried later).
 */
export async function readScreenText(key: string, db: SupabaseClient<any, 'socia'>, ids: string[], budgetMs: number): Promise<Record<string, string>> {
  const started = Date.now();
  const ig = await Ig.connect((await loadToken(db)).token);
  const out: Record<string, string> = {};
  let next = 0;
  const worker = async () => {
    while (next < ids.length && Date.now() - started < budgetMs - 20_000) {
      const id = ids[next++];
      try {
        const image = await picture(await coverUrl(ig, id));
        if (!image) continue;
        const raw = await geminiJson(key, 'You read text on images exactly.', SCREEN_TEXT_PROMPT, { image, temperature: 0, budgetMs: Math.min(60_000, budgetMs - (Date.now() - started)) });
        out[id] = parseScreenText(raw);
      } catch {
        /* this one is tried again on a later check */
      }
    }
  };
  await Promise.all(Array.from({ length: 3 }, worker));
  return out;
}
