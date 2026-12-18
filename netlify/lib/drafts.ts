import { geminiJson } from './gemini';
import { SIMPLE_ENGLISH } from '../../src/simple';

export interface DraftItem {
  id: string;
  text: string;
  username: string;
  post?: string;
}

/** Phrases that read like a brand's support desk, not a person. Drafts using one are redone. */
export const BUSINESSY = [
  'thank you for your kind words',
  'thanks for your kind words',
  'thank you for your support',
  'thanks for your support',
  'thank you for sharing',
  'thanks for sharing',
  'thank you for watching',
  'thanks for watching',
  'thank you for the love',
  'thank you so much for',
  'we appreciate',
  'i appreciate',
  'appreciate it',
  'appreciate your',
  'means a lot',
  'means the world',
  'glad you enjoyed',
  'glad you liked',
  'glad it resonated',
  'happy you enjoyed',
  'resonated with you',
  'resonates with you',
  'stay tuned',
  'stay blessed',
  'have a blessed day',
  'wishing you a wonderful day',
  'wishing you a beautiful day',
  'have a wonderful day',
  'have a great day',
  'kind words',
  'your support',
  'our page',
  'our community',
  'feel free',
  'valuable',
  'absolutely',
  'truly',
];

function systemPrompt(voice: string, recent: string[]): string {
  return [
    'You reply to comments for @life.is.beautiful_._, a small good-morning quote page, as the person who runs it.',
    'VOICE RULES:',
    voice,
    '',
    ...SIMPLE_ENGLISH,
    '',
    'How the replies should sound:',
    '- Like a real person answering on their phone: casual, warm, a little personal. Not a brand, not customer support, not a greeting card.',
    '- Every reply does two things, in this order:',
    '  1) RESPOND to what they said. Pick up their own words or feeling and answer it: agree, share a tiny bit of your morning, or react to the detail they gave. A reply that could sit under any comment is wrong.',
    '  2) ENCOURAGE them. Give them a small lift for their day, spoken to "you": a line that makes them feel seen, stronger or cheered on. Tie it to what they said or to the post.',
    '- Length: 8 to 20 words, one or two short sentences.',
    '- Match their mood. Happy comment: cheer with them. Tired, sad or hard-day comment: be gentle first, then a soft lift ("One small step today is enough. I am cheering for you 🤍"). Someone who says the post helped: tell them they deserve it, and lift them further.',
    '- Encourage in fresh, specific words, never stock wishes. Bad: "Have a great day". Good: "Your coffee and your smile have this Monday handled ☕".',
    '- Speak as "I", never "we" or "our page". Never thank people for "kind words", "support" or "sharing", and never say "means a lot", "glad you enjoyed", "resonates", "stay blessed" or "have a wonderful day".',
    '- A thank-you is fine sometimes, but never the whole reply, and not in most replies.',
    '- If they only sent emoji or "good morning", return the greeting warmly and add a short lift for their day ("Good morning ☀️ May today be kind to you"), different each time.',
    '- A comment that reads [sent a GIF or sticker, no words] gets a short warm line with a lift (5 to 10 words).',
    '- Examples of the shape (do not copy the words):',
    '  comment "Needed this today 🙏" → "So happy it found you today. You are doing better than you think 🤍"',
    '  comment "Good morning dear" → "Good morning ☀️ I hope your tea is hot and your day is light."',
    '  comment "Monday again 😩" → "Same here, I needed two coffees ☕ You will handle this week just fine."',
    '  comment "Very true. Life is hard sometimes" → "It really is. Be gentle with yourself today. Better days are coming 🌿"',
    '- Never ask a question. No question marks.',
    "- Reply in the commenter's language if it is not English, in the same casual tone.",
    '- Emoji: about half the replies have one, the rest none. Only from 🦋 🤍 🌸 🌿 🍃 ☕ ☀️. No long dashes, no hashtags, no links, no names or @handles.',
    '- Never bait ("comment YES", "tag 3 friends"), never sell, never argue. If a comment is rude or spam, reply with an empty string.',
    '',
    'NO REPEATS:',
    '- In this batch, no two replies may start with the same word, and no two may end the same way.',
    '- Do not use the openings, endings or stock phrases of my recent replies below. Find new words.',
    ...(recent.length ? ['', 'MY RECENT REPLIES (do not echo these):', ...recent.map((r) => `- ${r}`)] : []),
    '',
    'Return only JSON: {"drafts":[{"id":"the comment id","reply":"..."}]}',
  ].join('\n');
}

/** Pure: lower-case words of a reply, without emoji or punctuation. */
function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Pure: which drafts to redo, and why. A draft is redone when it uses a businessy phrase, opens
 * with the same two words as another draft or a recent reply, or ends with the same three words.
 * Short replies (under three words) only count when they are word for word the same.
 */
export function needsRedo(drafts: { id: string; reply: string }[], recent: string[] = []): Map<string, string> {
  const out = new Map<string, string>();
  const seenStart = new Set<string>();
  const seenEnd = new Set<string>();
  const seenWhole = new Set<string>();
  const note = (w: string[]) => {
    if (!w.length) return;
    seenWhole.add(w.join(' '));
    if (w.length >= 3) {
      seenStart.add(w.slice(0, 2).join(' '));
      seenEnd.add(w.slice(-3).join(' '));
    }
  };
  recent.forEach((r) => note(words(r)));
  for (const d of drafts) {
    if (!d.reply.trim()) continue;
    const w = words(d.reply);
    const low = ` ${w.join(' ')} `;
    const phrase = BUSINESSY.find((p) => low.includes(` ${p} `));
    if (phrase) out.set(d.id, `sounds like a brand ("${phrase}")`);
    else if (w.length && seenWhole.has(w.join(' '))) out.set(d.id, 'same as another reply');
    else if (w.length >= 3 && seenStart.has(w.slice(0, 2).join(' '))) out.set(d.id, `opens like another reply ("${w.slice(0, 2).join(' ')}")`);
    else if (w.length >= 3 && seenEnd.has(w.slice(-3).join(' '))) out.set(d.id, `ends like another reply ("${w.slice(-3).join(' ')}")`);
    note(w);
  }
  return out;
}

/** Gemini drafts one reply per comment; returns { id, reply } for each comment it answered. */
export async function draftReplies(key: string, voice: string, items: DraftItem[], recent: string[] = [], budgetMs = 22000): Promise<{ id: string; reply: string }[]> {
  const start = Date.now();
  // Only the words of each comment go to Gemini, never who wrote it: people's Instagram details stay here.
  const line = (i: DraftItem) => `id ${i.id}${i.post ? ` · on the post "${i.post}"` : ''}: ${i.text}`;
  // The best model with full thinking, like Create (normally in a background job, so time is no issue).
  const opts = { temperature: 1 };
  const text = await geminiJson(key, systemPrompt(voice, recent), items.map(line).join('\n'), { ...opts, budgetMs: Math.round(budgetMs * 0.65) });
  const read = readDrafts(text, items);
  if (!read) throw new Error('The AI drafts came back in the wrong shape. Try again.');
  let out = read.map((d) => ({ ...d, reply: dropQuestions(d.reply) }));

  // One more pass for drafts that sound like a brand or repeat another reply, if time allows.
  const redo = needsRedo(out, recent);
  const left = budgetMs - (Date.now() - start);
  if (redo.size && left > 6000) {
    const keep = out.filter((d) => !redo.has(d.id)).map((d) => d.reply);
    const again = items.filter((i) => redo.has(i.id));
    const user = [
      ...again.map((i) => `${line(i)}\n  (first draft "${out.find((d) => d.id === i.id)?.reply}" was rejected: ${redo.get(i.id)})`),
      '',
      'Already used, so open and end differently from these too:',
      ...keep.map((r) => `- ${r}`),
    ].join('\n');
    try {
      const fixed = readDrafts(await geminiJson(key, systemPrompt(voice, recent), user, { ...opts, budgetMs: left - 1000 }), again) ?? [];
      const byId = new Map(fixed.filter((d) => d.reply.trim()).map((d) => [d.id, dropQuestions(d.reply)]));
      out = out.map((d) => (byId.has(d.id) ? { ...d, reply: byId.get(d.id)! } : d));
    } catch {
      /* keep the first drafts: you edit before sending anyway */
    }
  }
  return out;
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
 * Three warm comments for another page's post (outbound engagement), each a different kind, so you
 * pick the one that sounds like you: specific to what they posted (their caption or a screenshot),
 * never self-promotion. The best model with full thinking, like reply drafts.
 */
export async function draftEngage(key: string, voice: string, page: string, caption?: string, budgetMs = 24000, image?: string): Promise<string[]> {
  const system = [
    "You write three different comments that @life.is.beautiful_._ (a faceless good-morning quote page) could leave on a bigger page's post.",
    'VOICE RULES:',
    voice,
    '',
    ...SIMPLE_ENGLISH,
    '',
    'Comment rules:',
    '- Warm, genuine and specific to what the post says; it should read like a person who felt it, not a brand.',
    '- 8 to 20 words. One sentence, two at most. At most one emoji, from 🦋 🤍 🌸 🌿 🍃 ☕ ☀️.',
    '- Never mention our page, never say "check out", "follow", "DM" or "collab", never ask a question.',
    '- No generic praise like "Great post!" or "So true!" on its own; add one thought of our own.',
    '- If a screenshot is given, read the words on it: that is their post. Comment on what it says.',
    '- If neither caption nor screenshot is given, write warm comments that fit a good-morning or gentle-quote post.',
    '- The three must differ: 1) what the words made you feel or remember, 2) a small thought that adds to theirs, 3) a short warm one (under 10 words). Never the same opening word twice.',
    'Return only JSON: {"comments":["...","...","..."]}',
  ].join('\n');
  const user = `Page: @${page}\nTheir caption: ${caption?.trim() ? caption.trim().slice(0, 1500) : '(not given)'}${image ? '\nA screenshot of their post is attached.' : ''}`;
  const pic = image ? /^data:(image\/[a-z]+);base64,(.*)$/s.exec(image) : null;
  const text = await geminiJson(key, system, user, { temperature: 1, budgetMs, image: pic ? { mime: pic[1], data: pic[2] } : undefined });
  const options = parseEngage(text);
  if (!options.length) throw new Error('The AI comments came back empty. Try again.');
  return options;
}

/** Pure: the comments in the model's answer, questions dropped, empty and repeated ones left out. */
export function parseEngage(text: string): string[] {
  let list: unknown[] = [];
  try {
    const v = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { comments?: unknown[]; comment?: string } | string;
    list = typeof v === 'string' ? [v] : Array.isArray(v.comments) ? v.comments : v.comment ? [v.comment] : [];
  } catch {
    list = [];
  }
  const out = list.map((c) => (typeof c === 'string' ? dropQuestions(c.trim()) : '')).filter(Boolean);
  return [...new Set(out)].slice(0, 3);
}
