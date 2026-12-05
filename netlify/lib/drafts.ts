import { geminiJson } from './gemini';

export interface DraftItem {
  id: string;
  text: string;
  username: string;
  post?: string;
}

function systemPrompt(voice: string): string {
  return [
    'You reply to comments for @life.is.beautiful_._, a faceless good-morning quote page, as the page itself.',
    'VOICE RULES:',
    voice,
    '',
    'Reply rules (from the page playbook):',
    '- Warm and short: one or two short sentences, under 25 words.',
    '- Reply to what they actually said. If they only sent emoji or "good morning", greet them back warmly.',
    '- A comment that reads [sent a GIF or sticker, no words] gets a short warm thank-you, under 10 words.',
    '- Never ask a question. No question marks. End on a warm wish or a thank-you instead.',
    '- Reply in the language the commenter used if it is not English.',
    '- At most one emoji, from 🦋 🤍 🌸 🌿 🍃 ☕ ☀️. No long dashes. No hashtags. No links.',
    '- Never bait ("comment YES", "tag 3 friends"), never sell, never argue. If a comment is rude or spam, reply with an empty string.',
    'Return only JSON: {"drafts":[{"id":"the comment id","reply":"..."}]}',
  ].join('\n');
}

/** Gemini drafts one reply per comment; returns { id, reply } for each comment it answered. */
export async function draftReplies(key: string, voice: string, items: DraftItem[]): Promise<{ id: string; reply: string }[]> {
  // Only the words of each comment go to Gemini, never who wrote it: people's Instagram details stay here.
  const user = items.map((i) => `id ${i.id}${i.post ? ` · on the post "${i.post}"` : ''}: ${i.text}`).join('\n');
  // Lite models first: fast, fine for one-line replies, and their free quota is separate from
  // the one Create uses (tested 5 Dec 2026: 3.1 Flash Lite and flash-lite-latest answer in 1-2s).
  const text = await geminiJson(key, systemPrompt(voice), user, { fast: true, budgetMs: 15000, prefer: ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest'] });
  const out = readDrafts(text, items);
  if (!out) throw new Error('The AI drafts came back in the wrong shape. Try again.');
  return out.map((d) => ({ ...d, reply: dropQuestions(d.reply) }));
}

/** Pure: removes any question sentence the model added anyway, keeping the rest of the reply. */
export function dropQuestions(reply: string): string {
  // Sentences end at . ! ? … or at an emoji followed by a new sentence ("dear 🌸 Coffee or tea?").
  const parts = reply.trim().split(/(?<=[.!?…]|\p{Extended_Pictographic}️?)\s+/u);
  const kept = parts.filter((p) => !p.includes('?'));
  if (!kept.length) return reply.replace(/\?/g, '.').trim();
  return kept.join(' ').trim();
}

/**
 * Pure: reads Gemini's answer in any of the shapes it tends to use ({drafts:[...]}, a bare list,
 * {replies:[...]}, an {id: reply} map, a list of strings in order) and matches it to the comments.
 */
export function readDrafts(text: string, items: DraftItem[]): { id: string; reply: string }[] | null {
  let v: unknown;
  try {
    v = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return null;
  }
  const obj = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  const list = Array.isArray(v) ? v : obj ? (Object.values(obj).find(Array.isArray) as unknown[] | undefined) : undefined;
  const ids = new Set(items.map((i) => i.id));
  const pick = (r: Record<string, unknown>) => String(r.reply ?? r.text ?? r.draft ?? r.message ?? '');
  if (list) {
    const out = list.map((r, n) => {
      if (typeof r === 'string') return { id: items[n]?.id ?? '', reply: r };
      const rec = (r ?? {}) as Record<string, unknown>;
      const id = String(rec.id ?? rec.comment_id ?? rec.commentId ?? '');
      return { id: ids.has(id) ? id : (items[n]?.id ?? ''), reply: pick(rec) };
    });
    return out.filter((d) => d.id && ids.has(d.id));
  }
  if (obj && Object.keys(obj).some((k) => ids.has(k))) {
    return Object.entries(obj)
      .filter(([k]) => ids.has(k))
      .map(([id, r]) => ({ id, reply: typeof r === 'string' ? r : pick((r ?? {}) as Record<string, unknown>) }));
  }
  if (obj && items.length === 1 && (obj.reply || obj.text)) return [{ id: items[0].id, reply: pick(obj) }];
  return null;
}

/**
 * A warm comment for another page's post (outbound engagement): specific to what they posted,
 * never self-promotion. Lite models first, like reply drafts.
 */
export async function draftEngage(key: string, voice: string, page: string, caption?: string): Promise<string> {
  const system = [
    "You write one comment that @life.is.beautiful_._ (a faceless good-morning quote page) leaves on a bigger page's post.",
    'VOICE RULES:',
    voice,
    '',
    'Comment rules:',
    '- Warm, genuine and specific to what the post says; it should read like a person who felt it, not a brand.',
    '- 8 to 20 words. One sentence, two at most. At most one emoji, from 🦋 🤍 🌸 🌿 🍃 ☕ ☀️.',
    '- Never mention our page, never say "check out", "follow", "DM" or "collab", never ask a question.',
    '- No generic praise like "Great post!" or "So true!" on its own; add one thought of our own.',
    '- If no caption is given, write a warm comment that fits a good-morning or gentle-quote post.',
    'Return only JSON: {"comment":"..."}',
  ].join('\n');
  const user = `Page: @${page}\nTheir caption: ${caption?.trim() ? caption.trim().slice(0, 1500) : '(not given)'}`;
  const text = await geminiJson(key, system, user, { fast: true, budgetMs: 15000, prefer: ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest'] });
  let comment = '';
  try {
    const v = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { comment?: string } | string;
    comment = typeof v === 'string' ? v : (v.comment ?? '');
  } catch {
    comment = '';
  }
  if (!comment.trim()) throw new Error('The AI comment came back empty. Try again.');
  return dropQuestions(comment.trim());
}
