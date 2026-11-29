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

/** Gemini answered "busy" (overloaded or rate-limited) rather than "no such model". */
const BUSY = new Set([429, 500, 503]);

/** After a busy answer: other models have their own capacity. Best first, Lite models last. */
export async function busyFallbacks(key: string, tried: string[]): Promise<string[]> {
  const names = await listModels(key);
  const lite = names
    .filter((n) => /^gemini-\d+(?:\.\d+)?-flash-lite$/.test(n))
    .sort((a, b) => version(b) - version(a));
  return [...rankModels(names), ...lite].filter((m, i, all) => !tried.includes(m) && all.indexOf(m) === i).slice(0, 2);
}

async function callModel(key: string, model: string, system: string, user: string, temperature: number): Promise<Response> {
  return fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { responseMimeType: 'application/json', temperature },
    }),
  });
}

/**
 * One JSON answer from Gemini (the raw JSON string). A retired model (404) switches to the next
 * best one and remembers it; a busy model (429, 500, 503) tries up to two others for this call.
 * Throws an Error with a plain reason, including Google's own words when it gave some.
 */
export async function geminiJson(key: string, system: string, user: string, temperature = 0.8): Promise<string> {
  const first = configuredModel();
  const tried = [first];
  let res = await callModel(key, first, system, user, temperature);
  if (res.status === 404 || BUSY.has(res.status)) {
    const busy = res.status !== 404;
    const next = await (busy ? busyFallbacks(key, tried) : fallbackModels(key, tried)).catch(() => [] as string[]);
    for (const model of next) {
      tried.push(model);
      res = await callModel(key, model, system, user, temperature);
      if (res.ok) {
        if (!busy) rememberModel(model);
        console.log(`gemini: ${first} ${busy ? 'busy' : 'unavailable'}; used ${model}`);
        break;
      }
      if (res.status !== 404 && !BUSY.has(res.status)) break;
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
    if (res.status === 429) throw new Error("Gemini's free limit is used up for the moment. Try again in a minute; if it keeps happening, it resets tomorrow.");
    if (BUSY.has(res.status)) throw new Error(`Gemini is busy right now (Google's servers are overloaded; tried ${tried.length} model${tried.length > 1 ? 's' : ''}). Try again in a minute.`);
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
