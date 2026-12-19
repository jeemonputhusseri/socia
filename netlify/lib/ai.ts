import Anthropic from '@anthropic-ai/sdk';
import { geminiJson } from './gemini';

/** Options for one AI answer. */
export interface AiOptions {
  /** Gemini only (Claude Opus 5.5 takes no temperature). */
  temperature?: number;
  /** Least thinking, for the health check's ping only. */
  fast?: boolean;
  /** Give up after this long in total. */
  budgetMs?: number;
  /** A picture to look at with the text (base64, no data: prefix). */
  image?: { mime: string; data: string };
}

/**
 * Every AI job in Socia (packages, reviews, comment replies, Ask, ideas, reading covers) comes
 * through here. Claude writes (from 19 Dec 2026: Gemini's free tier kept answering "busy" or
 * timing out); Gemini is the backup when Claude fails and GEMINI_API_KEY is still set.
 */

/** The model (ANTHROPIC_MODEL can name another). Always the full model: the voice work needs it. */
export const CLAUDE_MODEL = 'claude-opus-5-5';
export const claudeModel = () => process.env.ANTHROPIC_MODEL?.trim() || CLAUDE_MODEL;

/** Which AI wrote the last answer in this warm function ("claude-opus-5-5" or "gemini"), for logs. */
export let lastProvider = '';

/** A plain reason when no AI can be called, else null. */
export function aiMissing(): string | null {
  if (process.env.ANTHROPIC_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim()) return null;
  return 'No AI key is set. Add ANTHROPIC_API_KEY in Netlify (Site configuration, then Environment variables).';
}

/**
 * Pure: how hard Claude thinks, from the time it has. Quick answers inside the 30-second limit
 * think lightly; background jobs (minutes) think fully.
 */
export function effortFor(ms: number): 'low' | 'medium' | 'high' {
  return ms >= 120_000 ? 'high' : ms >= 45_000 ? 'medium' : 'low';
}

const JSON_RULE = 'Answer with one JSON value only, exactly in the shape asked for: no words before or after it, no code fences.';

/** Pure: the JSON in a reply, without code fences or stray words around it. */
export function cleanJson(text: string): string {
  const t = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  const start = t.search(/[[{]/);
  const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  return start >= 0 && end > start ? t.slice(start, end + 1) : t;
}

/** Picture types Claude reads. Anything else goes to Gemini. */
const CLAUDE_IMAGES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;
type ClaudeImage = (typeof CLAUDE_IMAGES)[number];
const claudeReads = (mime: string): mime is ClaudeImage => (CLAUDE_IMAGES as readonly string[]).includes(mime);

/** A client per call: cheap, and a changed key is picked up at once. */
const anthropic = (key: string) => new Anthropic({ apiKey: key, maxRetries: 0 });

/** Statuses worth one more try: rate limit, server errors, overloaded. */
const RETRY = new Set([429, 500, 502, 503, 504, 529]);

/** Pure: Claude's error in plain words. */
export function claudeReason(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Claude refused the key. Check ANTHROPIC_API_KEY in Netlify.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This Anthropic key may not use the model. Check the key in the Anthropic Console.';
  if (e instanceof Anthropic.RateLimitError) return 'Claude is rate-limited for the moment. Try again in a minute.';
  if (e instanceof Anthropic.APIError) {
    const msg = e.message ?? '';
    if (/credit balance/i.test(msg)) return 'The Anthropic account is out of credit. Add some in the Anthropic Console, under Billing.';
    if (e.status === 529 || (e.status ?? 0) >= 500) return 'Claude is overloaded right now. Try again in a minute.';
    return `Claude returned ${e.status ?? 'an error'}: ${msg.slice(0, 200)}`;
  }
  const msg = (e as Error)?.message ?? String(e);
  if (/abort|timed? ?out/i.test(msg)) return 'Claude took too long to answer. Try again in a minute.';
  return msg.slice(0, 200);
}

/** One JSON answer from Claude, within the time given. */
export async function claudeJson(key: string, system: string, user: string, o: AiOptions = {}): Promise<string> {
  const budget = o.budgetMs ?? 25_000;
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (o.image) {
    if (!claudeReads(o.image.mime)) throw new Error(`Claude can't read ${o.image.mime} pictures.`);
    content.push({ type: 'image', source: { type: 'base64', media_type: o.image.mime, data: o.image.data } });
  }
  content.push({ type: 'text', text: user });
  const msg = await anthropic(key)
    .beta.messages.stream(
      {
        model: claudeModel(),
        max_tokens: 16000,
        // A declined request runs again on the model Anthropic recommends for that case.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: o.fast ? 'low' : effortFor(budget) },
        // The system prompt (voice and rules) repeats across a Plan my week run: cache it.
        system: [{ type: 'text', text: `${system}\n\n${JSON_RULE}`, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content }],
      },
      { signal: AbortSignal.timeout(Math.max(1000, Math.round(budget))), maxRetries: 0 },
    )
    .finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error('Claude declined to write this one.');
  if (msg.stop_reason === 'max_tokens') throw new Error('Claude ran out of room for the answer.');
  const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  if (!text.trim()) throw new Error('Claude gave an empty answer.');
  return cleanJson(text);
}

/** Claude, with one more try after a busy answer when there is time for it. */
async function claudeRound(key: string, system: string, user: string, o: AiOptions): Promise<string> {
  const start = Date.now();
  const budget = o.budgetMs ?? 25_000;
  try {
    return await claudeJson(key, system, user, o);
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? (e.status ?? 0) : 0;
    const left = budget - (Date.now() - start) - 3000;
    if (!RETRY.has(status) || left < Math.min(20_000, budget / 2)) throw new Error(claudeReason(e));
    console.log(`ai: Claude ${status}; trying once more`);
    await new Promise((r) => setTimeout(r, 3000));
    try {
      return await claudeJson(key, system, user, { ...o, budgetMs: left });
    } catch (e2) {
      throw new Error(claudeReason(e2));
    }
  }
}

/**
 * One JSON answer (the raw JSON string): Claude first, Gemini if Claude fails and its key is set.
 * Everything stays inside `budgetMs`. Throws an Error with a plain reason.
 */
export async function aiJson(system: string, user: string, o: AiOptions = {}): Promise<string> {
  const start = Date.now();
  const budget = o.budgetMs ?? 8500;
  const claudeKey = process.env.ANTHROPIC_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  let claudeError = '';
  if (claudeKey && (!o.image || claudeReads(o.image.mime))) {
    try {
      // Leave Gemini a share of the time only when it is there to use it.
      const out = await claudeRound(claudeKey, system, user, { ...o, budgetMs: geminiKey ? Math.round(budget * 0.85) : budget });
      lastProvider = claudeModel();
      return out;
    } catch (e) {
      claudeError = (e as Error).message;
      if (!geminiKey) throw e;
      console.log(`ai: ${claudeError} Trying Gemini.`);
    }
  }
  if (!geminiKey) throw new Error(aiMissing() ?? "This picture type can't be read without GEMINI_API_KEY.");
  const left = budget - (Date.now() - start);
  if (claudeError && left < 4000) throw new Error(claudeError);
  try {
    const out = await geminiJson(geminiKey, system, user, { ...o, budgetMs: left });
    lastProvider = 'gemini';
    return out;
  } catch (e) {
    throw new Error(claudeError ? `${claudeError} (Gemini, the backup, failed too: ${(e as Error).message})` : (e as Error).message);
  }
}
