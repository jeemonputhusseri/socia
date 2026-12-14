/**
 * Which Gemini model to call. Google retires model versions over time, and a retired (or
 * mistyped) name answers 404. When that happens we ask the API which models this key can use
 * and take the newest stable Flash model, remembering it while the function stays warm.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta';
let resolved: string | null = null;

/**
 * The model to call first (from 15 Dec 2026): Gemini 4 Carbon, the newest generation this key
 * can call, and the one Google names as the replacement for Gemini 4 Argon. In a side-by-side
 * test on 15 Dec it wrote the best lines in 10s, while 3.6 and 3.8 Flash timed out at 26s and
 * 3.1 Pro answered "high demand". Backups: Gemini 4 Hydrogen, then the 3.x Flash models.
 * Always a full model with full thinking: never a Lite model, never thinking turned down.
 */
export const DEFAULT_MODEL = 'gemini-4-carbon';
/** After a 404 or a busy answer: the next full models, first choice first; then the ranked rest. */
const PREFERRED = ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-3.8-flash'];

/**
 * Names Google answers with another model (Dec 2026). Calling the alias of a busy model reaches
 * the same busy model, so a backup must be a different real model.
 */
const ROUTED: Record<string, string> = {
  'gemini-3.5-flash': 'gemini-3.6-flash',
  'gemini-3.7-flash': 'gemini-3.8-flash',
  'gemini-2.5-flash': 'gemini-3.5-flash-lite',
  'gemini-2.5-pro': 'gemini-3.8-flash',
  // "latest" is a moving name for the newest Flash, so it is 3.8 itself: as a backup it hit the
  // same slow model (seen on 14 Dec: both "slow" on a one-word test). The backup is 3.6 instead.
  'gemini-flash-latest': 'gemini-3.8-flash',
  // Google answers Argon with a 404 that names Carbon as its replacement (15 Dec 2026).
  'gemini-4-argon': 'gemini-4-carbon',
};
export const realModel = (m: string) => ROUTED[m] ?? m;
const preferredFirst = (names: string[]) =>
  [...PREFERRED.filter((m) => names.includes(m)), ...rankModels(names)].filter((m, i, all) => all.findIndex((x) => realModel(x) === realModel(m)) === i);

/** Models that answered busy lately in this warm function: tried after the others for 10 minutes. */
const busyUntil = new Map<string, number>();
const COOL_MS = 10 * 60 * 1000;
const isCooling = (m: string) => (busyUntil.get(realModel(m)) ?? 0) > Date.now();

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
  return preferredFirst(await listModels(key)).filter((m) => !failed.includes(m)).slice(0, 3);
}

/** Remember a model that worked, for the rest of this warm function. */
export function rememberModel(model: string): void {
  resolved = model;
}

/** The model that gave the last successful answer in this warm function (for logs and checks). */
export let lastModel = '';

/** Gemini answered "busy" (overloaded or rate-limited) rather than "no such model". */
const BUSY = new Set([429, 500, 503]);
/** Status used here for a call we gave up on because time ran out. */
const SLOW = 504;

let listed: string[] | null = null;
/** The model list, fetched once per warm function, within `ms`. */
async function modelsFast(key: string, ms: number): Promise<string[]> {
  if (listed) return listed;
  const timer = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('slow')), ms));
  listed = await Promise.race([listModels(key), timer]);
  return listed;
}

/**
 * After a busy answer: other full models have their own capacity, best first. Never a Lite model
 * (they write worse), never an alias of a model already tried; models busy lately go last.
 */
export async function busyFallbacks(key: string, tried: string[], ms = 2500): Promise<string[]> {
  let names: string[];
  try {
    names = await modelsFast(key, ms);
  } catch {
    names = ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-3.8-flash']; // couldn't list in time: common names
  }
  const done = new Set(tried.map(realModel));
  const fresh = (list: string[]) => list.filter((m) => !done.has(realModel(m))).sort((a, b) => Number(isCooling(a)) - Number(isCooling(b)));
  // preferredFirst and rankModels never include Lite, image, audio or embedding models.
  return fresh(preferredFirst(names))
    .filter((m) => !/lite/i.test(realModel(m)))
    .slice(0, 3);
}

export interface GeminiOptions {
  temperature?: number;
  /** Thinking nearly off. Only for the health check's one-word ping: never for real writing. */
  fast?: boolean;
  /** Kept for old callers; ignored: every real request thinks fully. */
  thinking?: 'low';
  /** Kept for old callers: backups always think as much as the first model now. */
  keepThinking?: boolean;
  /** Give up after this long in total. */
  budgetMs?: number;
  /** Models to try first, in order, before the usual one (each has its own free quota). */
  prefer?: string[];
  /** An image for Gemini to look at with the text (base64, no data: prefix). */
  image?: { mime: string; data: string };
}

/**
 * Gemini 3 and later take a thinking level ("minimal" is nearly off); older Flash takes a token
 * budget. A model that refuses the setting answers 400 and is asked again without it.
 */
export function thinkingFor(model: string, o: GeminiOptions): Record<string, unknown> | undefined {
  // Full thinking (the model's own default) for everything except the health check's ping.
  const level = o.fast ? 'minimal' : undefined;
  if (!level) return undefined;
  if (version(model) >= 3 || /latest/.test(model)) return { thinkingLevel: level };
  if (/^gemini-[\d.]+-flash/.test(model)) return { thinkingBudget: level === 'minimal' ? 0 : 1024 };
  return undefined;
}

async function callModel(key: string, model: string, system: string, user: string, o: GeminiOptions, ms: number): Promise<Response> {
  const generationConfig: Record<string, unknown> = { responseMimeType: 'application/json', temperature: o.temperature ?? 0.8 };
  const thinking = thinkingFor(model, o);
  if (thinking) generationConfig.thinkingConfig = thinking;
  const t0 = Date.now();
  const send = (config: Record<string, unknown>, wait: number) =>
    fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }, ...(o.image ? [{ inline_data: { mime_type: o.image.mime, data: o.image.data } }] : [])] }],
        generationConfig: config,
      }),
      signal: AbortSignal.timeout(Math.round(Math.max(500, wait))), // whole milliseconds only, or it throws
    });
  try {
    const res = await send(generationConfig, ms);
    // Some models refuse "thinking off" (400 invalid argument): ask again without that setting.
    if (res.status === 400 && generationConfig.thinkingConfig) {
      const { thinkingConfig: _, ...plain } = generationConfig;
      return await send(plain, ms - (Date.now() - t0));
    }
    return res;
  } catch {
    return new Response('{}', { status: SLOW });
  }
}

/**
 * One JSON answer from Gemini (the raw JSON string). A retired model (404) switches to the next
 * best one and remembers it; a busy or slow model tries others while time remains. Everything
 * stays inside `budgetMs`, so the function answers with a clear reason instead of timing out.
 * Throws an Error with a plain reason, including Google's own words when it gave some.
 */
export async function geminiJson(key: string, system: string, user: string, opts: GeminiOptions | number = {}): Promise<string> {
  const o: GeminiOptions = typeof opts === 'number' ? { temperature: opts } : opts;
  const total = o.budgetMs ?? 8500;
  // Quick (30-second) calls get one round. Background jobs have minutes: when Google is busy or
  // slow, wait and go round again instead of failing, as long as a full round still fits.
  if (total < 60_000) return geminiRound(key, system, user, o);
  const start = Date.now();
  for (const wait of [...PATIENCE_MS, null]) {
    const left = total - (Date.now() - start);
    try {
      return await geminiRound(key, system, user, { ...o, budgetMs: Math.min(left, ROUND_MS) });
    } catch (e) {
      const retry = /busy|too long|free limit is used up for the moment/i.test((e as Error).message);
      if (!retry || wait == null || total - (Date.now() - start) - wait < MIN_ROUND_MS) throw e;
      console.log(`gemini: ${(e as Error).message} Waiting ${wait / 1000}s, then another round.`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw new Error('Gemini did not answer.');
}

/** Waits between rounds in background jobs (Google's overloads usually pass within a minute). */
export const PATIENCE_MS = [8_000, 20_000, 40_000];
/** The most one round may take, so a slow first round still leaves time for another. */
const ROUND_MS = 100_000;
/** A round needs at least this long to be worth starting (full thinking takes a while). */
const MIN_ROUND_MS = 45_000;

/** One round: the first model, then other full models while time remains. */
async function geminiRound(key: string, system: string, user: string, o: GeminiOptions): Promise<string> {
  const start = Date.now();
  const left = () => (o.budgetMs ?? 8500) - (Date.now() - start);
  // A model that was busy a moment ago goes after the others (it usually still is).
  const queue = [...(o.prefer ?? []), configuredModel()]
    .filter((m) => !/lite/i.test(realModel(m)))
    .filter((m, i, all) => all.indexOf(m) === i)
    .sort((a, b) => Number(isCooling(a)) - Number(isCooling(b)));
  const first = queue[0];
  const tried = [first];
  /** What each model answered, for the error message: "3.6-flash 503, 3.5-flash-lite slow". */
  const outcomes: string[] = [];
  const note = (model: string, status: number) => {
    outcomes.push(`${model.replace(/^gemini-/, '')} ${status === SLOW ? 'slow' : status}`);
    if (BUSY.has(status) || status === SLOW) busyUntil.set(realModel(model), Date.now() + COOL_MS);
  };
  // Never let the first model use all the time: a slow one (usually overloaded) still leaves
  // enough for another model to write the whole answer.
  let res = await callModel(key, first, system, user, o, o.fast ? Math.max(4000, left() * 0.5) : left() * 0.55);
  if (!res.ok) note(first, res.status);
  if (res.status === 404 || res.status === 400 || BUSY.has(res.status) || res.status === SLOW) {
    const busy = res.status !== 404 && res.status !== 400;
    const more = left() > 1500 ? await (busy ? busyFallbacks(key, tried, Math.min(2500, left() - 1000)) : fallbackModels(key, tried)).catch(() => [] as string[]) : [];
    const next = [...queue.slice(1), ...more].filter((m, i, all) => !tried.some((t) => realModel(t) === realModel(m)) && all.indexOf(m) === i).slice(0, 3);
    for (const model of next) {
      if (left() < 1500) break;
      tried.push(model);
      const last = model === next[next.length - 1];
      res = await callModel(key, model, system, user, o, last ? left() : Math.max(3000, left() * 0.6));
      if (!res.ok) note(model, res.status);
      if (res.ok) {
        if (!busy && !o.prefer) rememberModel(model);
        console.log(`gemini: ${first} ${busy ? 'busy' : 'unavailable'}; used ${model}`);
        break;
      }
      // 400 too: this model may not take the request as worded, the next one may.
      if (res.status !== 404 && res.status !== 400 && !BUSY.has(res.status) && res.status !== SLOW) break;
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
    console.log(`gemini: failed; ${outcomes.join(', ')}`);
    const what = outcomes.join(', ');
    if (outcomes.length && outcomes.every((x) => x.endsWith('slow')))
      throw new Error(`Gemini took too long to answer (tried ${tried.length} model${tried.length > 1 ? 's' : ''}: ${what}). Try again in a minute.`);
    if (BUSY.has(res.status) || res.status === SLOW)
      throw new Error(`Gemini is busy right now (Google's servers are overloaded; tried ${tried.length} model${tried.length > 1 ? 's' : ''}: ${what}). Try again in a minute.`);
    throw new Error(`Gemini returned ${res.status}.${reason ? ` Google says: ${reason.slice(0, 220)}` : ''}`);
  }
  lastModel = tried[tried.length - 1];
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
}

/** For the health check: a real tiny request (listing a model doesn't mean it still answers). */
export async function modelStatus(key: string): Promise<{ model: string; ok: boolean; detail: string }> {
  const model = configuredModel();
  const t = Date.now();
  try {
    const text = await geminiJson(key, 'Return only JSON.', 'Return {"ok":true}', { fast: true, budgetMs: 6000 });
    const used = configuredModel();
    return { model: used, ok: true, detail: `answered in ${((Date.now() - t) / 1000).toFixed(1)}s${used !== model ? ` (switched from ${model})` : ''}${text.includes('ok') ? '' : ' (odd reply)'}` };
  } catch (e) {
    return { model, ok: false, detail: (e as Error).message.slice(0, 160) };
  }
}
