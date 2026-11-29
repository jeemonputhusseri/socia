/**
 * Which Gemini model to call. Google retires model versions over time, and a retired (or
 * mistyped) name answers 404. When that happens we ask the API which models this key can use
 * and take the newest stable Flash model, remembering it while the function stays warm.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta';
let resolved: string | null = null;

export const DEFAULT_MODEL = 'gemini-2.5-flash';

/** The model to try first: one found earlier in this warm function, else GEMINI_MODEL, else the default. */
export function configuredModel(): string {
  return resolved ?? (process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL);
}

/** Model ids (without "models/") this key may call generateContent on. */
export async function listModels(key: string): Promise<string[]> {
  const names: string[] = [];
  let page = '';
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${API}/models?pageSize=200${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, { headers: { 'x-goog-api-key': key } });
    if (!res.ok) throw new Error(`Listing Gemini models failed (${res.status}). Check GEMINI_API_KEY.`);
    const body = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
    for (const m of body.models ?? []) {
      if (m.supportedGenerationMethods?.includes('generateContent')) names.push(m.name.replace(/^models\//, ''));
    }
    if (!body.nextPageToken) break;
    page = body.nextPageToken;
  }
  return names;
}

const version = (name: string) => Number(/^gemini-(\d+(?:\.\d+)?)/.exec(name)?.[1] ?? 0);
const SPECIAL = /lite|image|tts|audio|live|thinking|exp|embedding|vision|learnlm|nano/i;

/**
 * Text models for Create, best first: stable "gemini-N-flash" (newest first), then dated,
 * "-latest" or preview Flash, then "gemini-flash-latest", then any plain Flash, then any
 * other Gemini text model. Never lite, image, tts, live or embedding models. Pure.
 */
export function rankModels(names: string[]): string[] {
  const byVersion = (list: string[]) => [...list].sort((a, b) => version(b) - version(a));
  const out: string[] = [];
  const add = (list: string[]) => list.forEach((n) => !out.includes(n) && out.push(n));
  add(byVersion(names.filter((n) => /^gemini-\d+(?:\.\d+)?-flash$/.test(n))));
  add(byVersion(names.filter((n) => /^gemini-\d+(?:\.\d+)?-flash(?:-\d{3}|-latest|-preview[\w-]*)?$/.test(n) && !SPECIAL.test(n))));
  if (names.includes('gemini-flash-latest')) add(['gemini-flash-latest']);
  add(byVersion(names.filter((n) => n.includes('flash') && !SPECIAL.test(n))));
  add(byVersion(names.filter((n) => n.startsWith('gemini-') && !SPECIAL.test(n))));
  return out;
}

export const bestFlash = (names: string[]): string | null => rankModels(names)[0] ?? null;

/** After a 404: the other models worth trying, best first (the failed ones left out). */
export async function fallbackModels(key: string, failed: string[]): Promise<string[]> {
  return rankModels(await listModels(key)).filter((m) => !failed.includes(m)).slice(0, 3);
}

/** Remember a model that worked, for the rest of this warm function. */
export function rememberModel(model: string): void {
  resolved = model;
}

/**
 * One JSON answer from Gemini, with the same 404 recovery as Create. Throws an Error whose
 * message carries Google's own reason. `text` is the raw JSON string.
 */
export async function geminiJson(key: string, system: string, user: string, temperature = 0.8): Promise<string> {
  const call = async (model: string) =>
    fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { responseMimeType: 'application/json', temperature },
      }),
    });
  const first = configuredModel();
  let res = await call(first);
  if (res.status === 404) {
    for (const next of await fallbackModels(key, [first]).catch(() => [] as string[])) {
      res = await call(next);
      if (res.status !== 404) {
        if (res.ok) rememberModel(next);
        break;
      }
    }
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    let reason = '';
    try {
      reason = (JSON.parse(detail) as { error?: { message?: string } }).error?.message ?? '';
    } catch {
      /* not JSON */
    }
    throw new Error(`Gemini returned ${res.status}.${reason ? ` Google says: ${reason.slice(0, 220)}` : ''}`);
  }
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
}

/** For the health check: is the configured model there, and what would be used instead? */
export async function modelStatus(key: string): Promise<{ model: string; ok: boolean; fallback?: string | null }> {
  const model = configuredModel();
  const res = await fetch(`${API}/models/${encodeURIComponent(model)}`, { headers: { 'x-goog-api-key': key } });
  if (res.ok) return { model, ok: true };
  if (res.status !== 404) return { model, ok: false };
  return { model, ok: false, fallback: bestFlash(await listModels(key)) };
}
