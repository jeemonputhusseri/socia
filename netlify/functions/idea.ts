import { z } from 'zod';
import { authError, json } from '../lib/http';
import { geminiJson } from '../lib/gemini';

/**
 * POST /api/idea {image: data URL, note?}: Gemini looks at an image for the idea bank and says
 * what is in it: any quote word for word, the idea it could become, and the visual. The image is
 * not stored anywhere; only the words come back.
 */
const Body = z.object({
  image: z.string().regex(/^data:image\/(jpeg|png|webp);base64,/).max(4_000_000),
  note: z.string().max(500).optional(),
});
const Out = z.object({ quote: z.string().default(''), idea: z.string(), visual: z.string().default('') });

export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return json({ error: 'Send one image (JPEG, PNG or WebP).' }, 400);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not set.' }, 500);

  const [, mime, data] = /^data:(image\/[a-z]+);base64,(.*)$/s.exec(body.data.image)!;
  const system = [
    'You help @life.is.beautiful_._, a calm, faceless good-morning quote page, keep an idea bank.',
    'Look at the image. If it contains a quote or other text, copy it word for word into "quote" (empty if none).',
    'Then write "idea": one sentence on the post it could inspire for this page (the feeling and the angle; never copy someone else’s post).',
    'And "visual": the subject, setting, light and colours in a few words.',
    'Return only JSON: {"quote":"...","idea":"...","visual":"..."}',
  ].join('\n');
  const user = body.data.note ? `The creator's note: ${body.data.note}` : 'No note.';
  try {
    const text = await geminiJson(key, system, user, { fast: true, budgetMs: 20000, image: { mime, data } });
    const out = Out.safeParse(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')));
    if (!out.success) return json({ error: 'Gemini could not read this image. Try another, or type the idea.' }, 502);
    return json(out.data);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
};

export const config = { path: '/api/idea' };
