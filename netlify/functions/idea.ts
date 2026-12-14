import { z } from 'zod';
import { authError, json } from '../lib/http';
import { geminiJson } from '../lib/gemini';
import { fetchPreview, isMetaSite } from '../lib/linkPreview';
import { fail } from '../lib/problems';

/**
 * POST /api/idea, for the idea bank. Gemini says what is in it: any quote word for word, the
 * idea it could become, and the visual. Nothing is stored here; only the words come back.
 *   {image: data URL, note?}  an image you added or shared
 *   {link, note?}             a public web page's link preview (never Instagram or Facebook pages)
 */
const FromImage = z.object({
  image: z.string().regex(/^data:image\/(jpeg|png|webp);base64,/).max(4_000_000),
  note: z.string().max(500).optional(),
});
const FromLink = z.object({ link: z.string().url().max(2000), note: z.string().max(500).optional() });
const Out = z.object({ quote: z.string().default(''), idea: z.string(), visual: z.string().default('') });

const SYSTEM = [
  'You help @life.is.beautiful_._, a calm, faceless good-morning quote page, keep an idea bank.',
  'You get an image, a post caption, or both. If there is a quote or other text, copy it word for word into "quote" (empty if none).',
  'Then write "idea": one sentence on the post it could inspire for this page (the feeling and the angle; never copy someone else’s post).',
  'And "visual": the subject, setting, light and colours in a few words (empty if there is no image).',
  'Return only JSON: {"quote":"...","idea":"...","visual":"..."}',
].join('\n');

async function ask(key: string, user: string, image?: { mime: string; data: string }) {
  const text = await geminiJson(key, SYSTEM, user, { budgetMs: 25000, image });
  const out = Out.safeParse(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')));
  if (!out.success) throw new Error('Gemini could not read this. Try another, or type the idea.');
  return out.data;
}

export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const raw = await req.json().catch(() => null);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not set.' }, 500);
  const note = (raw as { note?: string } | null)?.note;
  const noteLine = note ? `The creator's note: ${note}` : 'No note.';

  try {
    const img = FromImage.safeParse(raw);
    if (img.success) {
      const [, mime, data] = /^data:(image\/[a-z]+);base64,(.*)$/s.exec(img.data.image)!;
      return json(await ask(key, noteLine, { mime, data }));
    }
    const link = FromLink.safeParse(raw);
    if (!link.success) return json({ error: 'Send an image or a link.' }, 400);
    if (isMetaSite(link.data.link)) {
      return json({ readable: false, reason: 'instagram', error: 'Instagram doesn’t let apps read its posts. Saved the link; share a screenshot to capture the words.' }, 200);
    }
    const p = await fetchPreview(link.data.link);
    if (!p) return json({ readable: false, error: 'This link has no public preview Socia can read. Open it and add a note.' }, 200);
    const out = await ask(key, [`Post caption: ${p.caption || p.description || p.title}`, `Title: ${p.title}`, noteLine].join('\n'), p.image);
    return json({ ...out, readable: true, thumb: p.image ? `data:${p.image.mime};base64,${p.image.data}` : undefined });
  } catch (e) {
    return fail('Idea', (e as Error).message);
  }
};

export const config = { path: '/api/idea' };
