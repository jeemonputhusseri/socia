import { z } from 'zod';
import { serverDb } from '../lib/db';
import { authError, json } from '../lib/http';
import { loadComments, loadSkips, postReply } from '../lib/comments';
import { geminiJson } from '../lib/gemini';
import { isPermissionError } from '../lib/instagram';

/**
 * /api/comments (signed in, or passcode):
 *   GET                  comments on the last 14 days of posts that are still waiting for a reply
 *   POST {action:"draft", items, voice}   Gemini drafts a reply for each, in the page voice
 *   POST {action:"reply", commentId, message}   posts one reply as the account (only on your tap)
 */

const Draft = z.object({
  action: z.literal('draft'),
  voice: z.string().max(12000),
  items: z.array(z.object({ id: z.string(), text: z.string().max(2200), username: z.string().max(60), post: z.string().max(300).optional() })).min(1).max(30),
});
const Reply = z.object({ action: z.literal('reply'), commentId: z.string().regex(/^\d+$/), message: z.string().trim().min(1).max(2200) });
const DraftOut = z.object({ drafts: z.array(z.object({ id: z.string(), reply: z.string() })) });

export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  const db = serverDb();
  if (!db) return json({ error: 'Supabase is not configured on the server.' }, 500);

  if (req.method === 'GET') {
    const result = await loadComments(db, await loadSkips(db));
    return json(result, result.ok || result.problem === 'needs-permission' || result.problem === 'withheld' ? 200 : 502);
  }
  if (req.method !== 'POST') return json({ error: 'Use GET or POST.' }, 405);

  const body = await req.json().catch(() => null);

  const reply = Reply.safeParse(body);
  if (reply.success) {
    try {
      const id = await postReply(db, reply.data.commentId, reply.data.message);
      return json({ ok: true, id });
    } catch (e) {
      const msg = (e as Error).message;
      return json({ error: isPermissionError(msg) ? 'Your Instagram token needs the comments permission to reply.' : msg }, 502);
    }
  }

  const draft = Draft.safeParse(body);
  if (!draft.success) return json({ error: 'Bad request' }, 400);
  if (process.env.MOCK_AI === '1') {
    return json({ drafts: draft.data.items.map((i) => ({ id: i.id, reply: `Thank you, @${i.username} 🤍 What made you smile this morning?` })) });
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not set.' }, 500);

  const system = [
    'You reply to comments for @life.is.beautiful_._, a faceless good-morning quote page, as the page itself.',
    'VOICE RULES:',
    draft.data.voice,
    '',
    'Reply rules (from the page playbook):',
    '- Warm and short: one or two short sentences, under 25 words.',
    '- Reply to what they actually said. If they only sent emoji or "good morning", greet them back warmly.',
    '- About half the replies end with a small, easy question back (coffee or tea, what made them smile), never the same one twice in a row.',
    '- Reply in the language the commenter used if it is not English.',
    '- At most one emoji, from 🦋 🤍 🌸 🌿 🍃 ☕ ☀️. No long dashes. No hashtags. No links.',
    '- Never bait ("comment YES", "tag 3 friends"), never sell, never argue. If a comment is rude or spam, reply with an empty string.',
    'Return only JSON: {"drafts":[{"id":"the comment id","reply":"..."}]}',
  ].join('\n');
  const user = draft.data.items.map((i) => `id ${i.id} · @${i.username}${i.post ? ` · on the post "${i.post}"` : ''}: ${i.text}`).join('\n');

  try {
    const parsed = DraftOut.safeParse(JSON.parse(await geminiJson(key, system, user, { fast: true, budgetMs: 15000 })));
    if (!parsed.success) return json({ error: 'The AI drafts came back in the wrong shape. Try again.' }, 502);
    return json(parsed.data);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
};

export const config = { path: '/api/comments' };
