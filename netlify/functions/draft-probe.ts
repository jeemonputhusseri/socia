import { z } from 'zod';
import { defaultSettings } from '../../src/settings';
import { geminiJson, lastModel } from '../lib/gemini';
import { readDrafts } from '../lib/drafts';

/** TEMPORARY (5 Dec 2026): why reply drafts fail. Sample comments only; delete after. */
const TOKEN = '0c278b49fc04b0661b5df408';
const items = [
  { id: '101', text: 'Good morning 🌸 so true!', username: 'sample_one', post: 'What is meant for you will always find its way.' },
  { id: '102', text: '❤️❤️', username: 'sample_two' },
  { id: '103', text: 'Needed this today, thank you', username: 'sample_three' },
];
const Old = z.object({ drafts: z.array(z.object({ id: z.string(), reply: z.string() })) });

export default async (req: Request): Promise<Response> => {
  const q = new URL(req.url).searchParams;
  if (q.get('t') !== TOKEN) return new Response('Not found', { status: 404 });
  const key = process.env.GEMINI_API_KEY!;
  const system = 'You reply to comments for a good-morning quote page. VOICE RULES:\n' + defaultSettings.voice + '\nReturn only JSON: {"drafts":[{"id":"the comment id","reply":"..."}]}';
  const user = items.map((i) => `id ${i.id} · @${i.username}: ${i.text}`).join('\n');
  const runs: string[] = [];
  for (let n = 0; n < Number(q.get('n') ?? 3); n++) {
    const t = Date.now();
    try {
      const text = await geminiJson(key, system, user, { fast: true, budgetMs: 7000, prefer: q.get('model') ? [q.get('model')!] : undefined });
      let oldOk = false;
      try { oldOk = Old.safeParse(JSON.parse(text)).success; } catch { oldOk = false; }
      const now = readDrafts(text, items);
      runs.push(`${lastModel} ${((Date.now() - t) / 1000).toFixed(1)}s old:${oldOk ? 'ok' : 'WRONG SHAPE'} new:${now ? now.length + ' drafts' : 'FAIL'} raw:${text.slice(0, 90).replace(/\s+/g, ' ')}`);
    } catch (e) {
      runs.push(`${((Date.now() - t) / 1000).toFixed(1)}s ERROR ${(e as Error).message.slice(0, 120)}`);
    }
  }
  return Response.json({ runs });
};

export const config = { path: '/api/draft-probe' };
