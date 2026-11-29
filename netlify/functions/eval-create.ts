import { ReelPackage } from '../../src/contracts';
import { defaultSettings } from '../../src/settings';
import { buildRequest, hashtagsFor } from '../../src/brief';
import { checkCaption, composeCaption } from '../../src/check';
import { scoreHook } from '../../src/hooks';
import { systemPrompt, reelPrompt } from './create';

/**
 * TEMPORARY (model comparison, 29 Nov 2026): runs the real reel Create prompt on one model and
 * scores the result with Socia's own checks. Guarded by a one-off token; delete after the test.
 */
const TOKEN = '4e6de827a313c0024f5abc74';

export default async (req: Request): Promise<Response> => {
  const q = new URL(req.url).searchParams;
  if (q.get('t') !== TOKEN) return new Response('Not found', { status: 404 });
  const key = process.env.GEMINI_API_KEY!;
  const model = q.get('model') ?? 'gemini-3.6-flash';
  const think = q.get('think') ?? 'default';
  const date = q.get('date') ?? '2026-12-02';

  const brief = buildRequest({ format: 'reel', date, settings: defaultSettings, posts: [], ask: 'send' });
  const generationConfig: Record<string, unknown> = { responseMimeType: 'application/json', temperature: 0.9 };
  if (think === 'off') generationConfig.thinkingConfig = { thinkingBudget: 0 };
  if (think === 'low') generationConfig.thinkingConfig = { thinkingBudget: 1024 };

  const t = Date.now();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt(brief) }] }, contents: [{ role: 'user', parts: [{ text: reelPrompt(brief) }] }], generationConfig }),
    signal: AbortSignal.timeout(Number(q.get('max') ?? 25) * 1000),
  }).catch((e) => new Response(String(e), { status: 599 }));
  const seconds = ((Date.now() - t) / 1000).toFixed(1);
  if (!res.ok) return Response.json({ model, think, status: res.status, seconds });

  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  let pkg: ReelPackage | null = null;
  try {
    const r = ReelPackage.safeParse(JSON.parse(text));
    pkg = r.success ? r.data : null;
  } catch {
    /* not JSON */
  }
  if (!pkg) return Response.json({ model, think, status: 200, seconds, schemaOk: false });

  const caption = composeCaption(pkg.caption, defaultSettings, hashtagsFor(date, defaultSettings), 2026);
  const results = checkCaption(caption, { morning: true, hashtagSet: hashtagsFor(date, defaultSettings), hardDay: false, year: 2026 }, defaultSettings);
  return Response.json({
    model,
    think,
    seconds,
    schemaOk: true,
    fails: results.filter((r) => r.status === 'fail').map((r) => `${r.id}: ${r.detail}`),
    warns: results.filter((r) => r.status === 'warn').map((r) => `${r.id}: ${r.detail}`),
    hooks: pkg.hooks.map((h) => `${scoreHook(h.line).score} ${h.line}`),
    caption,
  });
};

export const config = { path: '/api/eval-create' };
