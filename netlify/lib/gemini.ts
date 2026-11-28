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
 * The best text model for Create: the newest stable "gemini-N-flash", else a dated or
 * "-latest" Flash, else "gemini-flash-latest", else any plain Flash, else any Gemini. Pure.
 */
export function bestFlash(names: string[]): string | null {
  const byVersion = (list: string[]) => [...list].sort((a, b) => version(b) - version(a))[0];
  const stable = names.filter((n) => /^gemini-\d+(?:\.\d+)?-flash$/.test(n));
  if (stable.length) return byVersion(stable);
  const flashish = names.filter((n) => /^gemini-\d+(?:\.\d+)?-flash(?:-\d{3}|-latest|-preview[\w-]*)?$/.test(n) && !SPECIAL.test(n));
  if (flashish.length) return byVersion(flashish);
  if (names.includes('gemini-flash-latest')) return 'gemini-flash-latest';
  const anyFlash = names.filter((n) => n.includes('flash') && !SPECIAL.test(n));
  if (anyFlash.length) return byVersion(anyFlash);
  return names.find((n) => n.startsWith('gemini-') && !SPECIAL.test(n)) ?? null;
}

/** After a 404: find a model that exists and remember it. Returns null if none is better. */
export async function recoverModel(key: string, failed: string): Promise<string | null> {
  const pick = bestFlash(await listModels(key));
  if (!pick || pick === failed) return null;
  resolved = pick;
  return pick;
}

/** For the health check: is the configured model there, and what would be used instead? */
export async function modelStatus(key: string): Promise<{ model: string; ok: boolean; fallback?: string | null }> {
  const model = configuredModel();
  const res = await fetch(`${API}/models/${encodeURIComponent(model)}`, { headers: { 'x-goog-api-key': key } });
  if (res.ok) return { model, ok: true };
  if (res.status !== 404) return { model, ok: false };
  return { model, ok: false, fallback: bestFlash(await listModels(key)) };
}
