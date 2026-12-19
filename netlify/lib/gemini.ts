import type { AiOptions } from './ai';

/**
 * Gemini, the backup. Claude writes for Socia from 19 Dec 2026 (see ai.ts); Gemini answers only
 * when Claude fails and GEMINI_API_KEY is set. One model, one call within the time given: no
 * model hunting and no waiting rounds, so a failure comes back fast with a plain reason.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta';

/** The model (GEMINI_MODEL can name another, e.g. when Google retires this one). */
export const DEFAULT_MODEL = 'gemini-4-carbon';
export const configuredModel = () => process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

/** Pure: Gemini's failure in plain words. */
export function geminiReason(status: number, model: string, google = ''): string {
  if (status === 429) return "Gemini's free limit is used up for the moment. Try again in a minute; if it keeps happening, it resets tomorrow.";
  if (status === 404) return `Gemini has no model "${model}" any more. Set GEMINI_MODEL in Netlify to a current one.`;
  if (status >= 500) return "Gemini is busy right now (Google's servers are overloaded). Try again in a minute.";
  return `Gemini returned ${status}.${google ? ` Google says: ${google.slice(0, 220)}` : ''}`;
}

/** One JSON answer from Gemini (the raw text), within `budgetMs`. Throws an Error with a plain reason. */
export async function geminiJson(key: string, system: string, user: string, o: AiOptions = {}): Promise<string> {
  const model = configuredModel();
  let res: Response;
  try {
    res = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }, ...(o.image ? [{ inline_data: { mime_type: o.image.mime, data: o.image.data } }] : [])] }],
        generationConfig: { responseMimeType: 'application/json', temperature: o.temperature ?? 0.8 },
      }),
      signal: AbortSignal.timeout(Math.max(1000, Math.round(o.budgetMs ?? 8500))), // whole milliseconds only
    });
  } catch {
    throw new Error('Gemini took too long to answer. Try again in a minute.');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    let google = '';
    try {
      google = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? '';
    } catch {
      /* not JSON */
    }
    throw new Error(geminiReason(res.status, model, google));
  }
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
}

/** For the health check: a real tiny request (a listed model doesn't mean it still answers). */
export async function modelStatus(key: string): Promise<{ model: string; ok: boolean; detail: string }> {
  const model = configuredModel();
  const t = Date.now();
  try {
    const text = await geminiJson(key, 'Return only JSON.', 'Return {"ok":true}', { budgetMs: 8000 });
    return { model, ok: true, detail: `answered in ${((Date.now() - t) / 1000).toFixed(1)}s${text.includes('ok') ? '' : ' (odd reply)'}` };
  } catch (e) {
    return { model, ok: false, detail: (e as Error).message.slice(0, 160) };
  }
}
