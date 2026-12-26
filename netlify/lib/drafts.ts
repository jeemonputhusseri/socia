import { aiJson } from './ai';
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

/** The tone of every comment Socia drafts (user's rule, 26 Dec 2026: earlier drafts read childish). */
const GROWN_UP = [
  '- Written by a kind, wise adult for adults, mostly 35 to 44 years old: positive, sincere and calm. Simple words, but a thought worth reading.',
  '- Never childish, cute or gushing: no baby talk, no jokes about coffee or tea, no cheerleading ("you got this", "cheering for you", "yay"), no exclamation marks in a row.',
  '- Never describe or count what they sent. No "three hearts", "yellow hearts", "those flowers", "the sticker you sent", "your emoji". Answer the feeling, not the symbols.',
];

/** A draft that talks about the emoji or sticker itself ("three yellow hearts") instead of answering. */
const NUMBER = '(?:two|three|four|five|six|seven|eight|nine|ten|\\d+)';
const COLOUR = '(?:yellow|red|blue|green|white|pink|purple|orange|black|golden)';
const ABOUT_SYMBOLS = new RegExp(
  [
    '\\b(?:emojis?|stickers?|gifs?)\\b',
    `\\b${NUMBER} (?:\\w+ )?(?:hearts|flowers|roses|smiles|smileys)\\b`,
    `\\b${COLOUR} hearts?\\b`,
    '\\b(?:hearts?|flowers?|roses?|smileys?) you (?:sent|left|shared)\\b',
  ].join('|'),
  'i',
);
export const describesSymbols = (reply: string) => ABOUT_SYMBOLS.test(reply);

const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f]+/gu;
const SAD = /[😢😭😞😔💔😩😫😓😥☹🙁😟😣😖😪]/u;
const UNKIND = /[👎😡😠🤬🤮🤢🖕💩🙄]/u;

/**
 * Pure: a comment as the AI should see it. A comment with no words becomes its mood, and repeated
 * emoji become one, so there is nothing to count or describe. Unkind emoji are left as they are
 * (the AI leaves those without a reply).
 */
export function forAi(text: string): string {
  const t = text.trim();
  if (!t || t === '[sent a GIF or sticker, no words]') return '[no words, a warm reaction]';
  const wordless = !/[\p{L}\p{N}]/u.test(t) && /\p{Extended_Pictographic}/u.test(t);
  if (wordless && !UNKIND.test(t)) return SAD.test(t) ? '[no words, a sad or deeply moved reaction]' : '[no words, a warm reaction]';
  return t.replace(EMOJI, (run) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(run)][0].segment);
}

function systemPrompt(voice: string, recent: string[]): string {
  return [
    'You reply to comments for @life.is.beautiful_._, a small good-morning quote page, as the person who runs it.',
    'VOICE RULES:',
    voice,
    '',
    ...SIMPLE_ENGLISH,
    '',
    'How the replies should sound:',
    ...GROWN_UP,
    '- Like a thoughtful person answering, never a brand or customer support.',
    '- Every reply does two things, in this order:',
    '  1) RESPOND to what they mean. Answer the thought or feeling behind their words. When they wrote real words, a reply that could sit under any comment is wrong.',
    '  2) LEAVE THEM SOMETHING WORTH KEEPING. One true, hopeful thought spoken to "you", tied to what they said or to the message of the post.',
    '- Length: 8 to 22 words, one or two short sentences.',
    '- Match their mood. Happy comment: share the gladness calmly. Tired, sad or hard-day comment: be gentle first, then a quiet hope. Someone who says the post helped: be glad with them, and add to the thought.',
    '- Speak as "I", never "we" or "our page". Do not make up facts about your own day or life. Never thank people for "kind words", "support" or "sharing", and never say "means a lot", "glad you enjoyed", "resonates", "stay blessed" or "have a wonderful day".',
    '- A thank-you is fine sometimes, but never the whole reply, and not in most replies.',
    '- If they only said "good morning", return the greeting and add one short good wish, different each time.',
    '- A line in square brackets like [no words, a warm reaction] means they sent only emoji, a GIF or a sticker. Do not mention that. Write one warm line (5 to 12 words) that carries the message of the post a little further.',
    '- Examples of the shape (do not copy the words):',
    '  comment "Needed this today 🙏" → "I am glad it reached you today. Trust yourself, you have come through hard days before 🤍"',
    '  comment "Good morning dear" → "Good morning. I hope today brings you peace and one good reason to smile ☀️"',
    '  comment "Monday again 😩" → "Mondays can feel heavy. Take it one thing at a time, that is always enough 🌿"',
    '  comment "Very true. Life is hard sometimes" → "It really is. The hard days pass, and they show you how strong you are 🦋"',
    '  [no words, a warm reaction] on the post "What is meant for you will find you" → "May the right things reach you at the right time 🌸"',
    '- Never ask a question. No question marks.',
    "- Reply in the commenter's language if it is not English, in the same warm, grown-up tone.",
    '- Emoji: nearly every reply has one that fits its feeling, usually at the end; two at most, never the same one twice in a reply. Vary them across the batch. Only from 🦋 🤍 🌸 🌿 🍃 ☕ ☀️. No long dashes, no hashtags, no links, no names or @handles.',
    '- Never bait ("comment YES", "tag 3 friends"), never sell, never argue. If a comment is rude or spam, reply with an empty string.',
    '',
    'NO REPEATS:',
    '- In this batch, no two replies may start with the same two words, and no two may end the same way.',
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
 * Pure: which drafts to redo, and why. A draft is redone when it uses a businessy phrase, talks
 * about the emoji or sticker they sent, opens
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
    else if (describesSymbols(d.reply)) out.set(d.id, 'talks about the emoji or sticker instead of answering the feeling');
    else if (w.length && seenWhole.has(w.join(' '))) out.set(d.id, 'same as another reply');
    else if (w.length >= 3 && seenStart.has(w.slice(0, 2).join(' '))) out.set(d.id, `opens like another reply ("${w.slice(0, 2).join(' ')}")`);
    else if (w.length >= 3 && seenEnd.has(w.slice(-3).join(' '))) out.set(d.id, `ends like another reply ("${w.slice(-3).join(' ')}")`);
    note(w);
  }
  return out;
}

/** Gemini drafts one reply per comment; returns { id, reply } for each comment it answered. */
export async function draftReplies(voice: string, items: DraftItem[], recent: string[] = [], budgetMs = 22000): Promise<{ id: string; reply: string }[]> {
  const start = Date.now();
  // Only the words of each comment go to Gemini, never who wrote it: people's Instagram details stay here.
  const line = (i: DraftItem) => `id ${i.id}${i.post ? ` · on the post "${i.post}"` : ''}: ${forAi(i.text)}`;
  // The best model with full thinking, like Create (normally in a background job, so time is no issue).
  const opts = { temperature: 1 };
  const text = await aiJson(systemPrompt(voice, recent), items.map(line).join('\n'), { ...opts, budgetMs: Math.round(budgetMs * 0.65) });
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
      const fixed = readDrafts(await aiJson(systemPrompt(voice, recent), user, { ...opts, budgetMs: left - 1000 }), again) ?? [];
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
export async function draftEngage(voice: string, page: string, caption?: string, budgetMs = 24000, image?: string): Promise<string[]> {
  const system = [
    "You write three different comments that @life.is.beautiful_._ (a faceless good-morning quote page) could leave on a bigger page's post.",
    'VOICE RULES:',
    voice,
    '',
    ...SIMPLE_ENGLISH,
    '',
    'Comment rules:',
    ...GROWN_UP,
    '- Warm, genuine and specific to what the post says; it should read like a person who felt it, not a brand.',
    '- 8 to 20 words. One sentence, two at most. Usually one emoji that fits the feeling, never more than one, from 🦋 🤍 🌸 🌿 🍃 ☕ ☀️.',
    '- Never mention our page, never say "check out", "follow", "DM" or "collab", never ask a question.',
    '- No generic praise like "Great post!" or "So true!" on its own; add one thought of our own.',
    '- If a picture is given (their post, or a screenshot of it), read the words on it: that is their post. Comment on what it says.',
    '- If neither caption nor picture is given, write warm comments that fit a good-morning or gentle-quote post.',
    '- The three must differ: 1) what the words made you feel or remember, 2) a small thought that adds to theirs, 3) a short warm one (under 10 words). Never the same opening word twice.',
    'Return only JSON: {"comments":["...","...","..."]}',
  ].join('\n');
  const user = `Page: @${page}\nTheir caption: ${caption?.trim() ? caption.trim().slice(0, 1500) : '(not given)'}${image ? '\nA picture of their post is attached.' : ''}`;
  const pic = image ? /^data:(image\/[a-z]+);base64,(.*)$/s.exec(image) : null;
  const text = await aiJson(system, user, { temperature: 1, budgetMs, image: pic ? { mime: pic[1], data: pic[2] } : undefined });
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
