import { listModels } from '../lib/gemini';
import { json } from '../lib/http';

/** TEMPORARY (15 Dec 2026): which Gemini text models this key can call, and what answers. No user data. Remove after use. */
export default async (req: Request): Promise<Response> => {
  const only = new URL(req.url).searchParams.get('m');
  const info = new URL(req.url).searchParams.get('info');
  if (info && process.env.GEMINI_API_KEY) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(info)}`, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY } });
    return json(await r.json());
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'no key' }, 500);
  const names = (await listModels(key)).filter((n) => /^gemini-/.test(n) && !/image|tts|audio|live|embedding|nano/i.test(n));
  const test = only && names.includes(only) ? [only] : [];
  const tries = await Promise.all(
    test.map(async (m) => {
      const t = Date.now();
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: ok' }] }] }),
          signal: AbortSignal.timeout(26000),
        });
        const body = (await res.json().catch(() => ({}))) as { modelVersion?: string; error?: { message?: string }; usageMetadata?: { thoughtsTokenCount?: number } };
        return { model: m, status: res.status, answeredBy: body.modelVersion ?? null, seconds: (Date.now() - t) / 1000, thoughts: body.usageMetadata?.thoughtsTokenCount ?? null, error: body.error?.message?.slice(0, 200) ?? null };
      } catch (e) {
        return { model: m, status: 0, answeredBy: null, seconds: (Date.now() - t) / 1000, error: (e as Error).name };
      }
    }),
  );
  return json({ models: names, tries });
};

export const config = { path: '/api/probe-models' };
