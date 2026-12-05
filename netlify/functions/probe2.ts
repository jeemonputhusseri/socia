import { defaultSettings } from '../../src/settings';
import { buildRequest } from '../../src/brief';
import { ReelPackage } from '../../src/contracts';
import { checkCaption, composeCaption } from '../../src/check';
import { geminiJson, lastModel } from '../lib/gemini';
import { draftEngage } from '../lib/drafts';
import { reelPrompt, systemPrompt } from './create';

/** TEMPORARY (5 Dec 2026): try outbound comments and the new Create rules. Delete after. */
const TOKEN = '47672efebcd20b7a2b242341';

export default async (req: Request): Promise<Response> => {
  const q = new URL(req.url).searchParams;
  if (q.get('t') !== TOKEN) return new Response('Not found', { status: 404 });
  const key = process.env.GEMINI_API_KEY!;
  if (q.get('engage')) {
    try {
      return Response.json({ comment: await draftEngage(key, defaultSettings.voice, q.get('engage')!, q.get('caption') ?? undefined), model: lastModel });
    } catch (e) {
      return Response.json({ error: (e as Error).message });
    }
  }
  const date = q.get('date') ?? '2026-12-06';
  const b = buildRequest({ format: 'reel', date, settings: defaultSettings, posts: [], ask: 'send' });
  const t = Date.now();
  try {
    const pkg = ReelPackage.parse(JSON.parse(await geminiJson(key, systemPrompt(b), reelPrompt(b), { temperature: 0.9, budgetMs: 24000 })));
    const caption = composeCaption(pkg.caption, defaultSettings, b.hashtags, 2026);
    const res = checkCaption(caption, { morning: true, hashtagSet: b.hashtags, hardDay: false, year: 2026 }, defaultSettings);
    return Response.json({ seconds: ((Date.now() - t) / 1000).toFixed(1), model: lastModel, sendTo: b.sendTo, style: b.captionStyle, mood: b.lightMood, greeting: b.coverGreeting, hindi: b.hindiLine, cards: pkg.cards.map((c) => c.text), prompt: pkg.prompts[0]?.prompt.slice(0, 220), caption, fails: res.filter((r) => r.status === 'fail').map((r) => r.id), warns: res.filter((r) => r.status === 'warn').map((r) => r.id) });
  } catch (e) {
    return Response.json({ error: (e as Error).message.slice(0, 200) });
  }
};

export const config = { path: '/api/probe2' };
