import { z } from 'zod';
import { serverDb } from '../lib/db';
import { authError, json } from '../lib/http';
import { loadComments, loadSkips, postReply } from '../lib/comments';
import { draftEngage, draftReplies } from '../lib/drafts';
import { isPermissionError } from '../lib/instagram';
import { fail } from '../lib/problems';

/**
 * /api/comments (signed in, or passcode):
 *   GET                  comments on the last 14 days of posts that are still waiting for a reply
 *   POST {action:"draft", items, voice}   Gemini drafts a reply for each, in the page voice
 *   POST {action:"reply", commentId, message}   posts one reply as the account (only on your tap)
 */

export const Draft = z.object({
  action: z.literal('draft'),
  voice: z.string().max(12000),
  items: z.array(z.object({ id: z.string(), text: z.string().max(2200), username: z.string().max(60), post: z.string().max(300).optional() })).min(1).max(30),
  /** Your latest replies, so drafts don't repeat them. */
  recent: z.array(z.string().max(300)).max(30).optional(),
});
export const Engage = z.object({
  action: z.literal('engage'),
  page: z.string().regex(/^[\w.]{1,30}$/),
  caption: z.string().max(2200).optional(),
  /** A screenshot of their post, so the comment can fit it (Socia can't read other pages' posts). */
  image: z.string().regex(/^data:image\/(jpeg|png|webp);base64,/).max(4_000_000).optional(),
  voice: z.string().max(12000),
});
const Reply = z.object({ action: z.literal('reply'), commentId: z.string().regex(/^\d+$/), message: z.string().trim().min(1).max(2200) });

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
      return fail('Comments: reply', isPermissionError(msg) ? 'Your Instagram token needs the comments permission to reply.' : msg);
    }
  }

  const engage = Engage.safeParse(body);
  if (engage.success) {
    const k = process.env.GEMINI_API_KEY;
    if (!k) return json({ error: 'GEMINI_API_KEY is not set.' }, 500);
    try {
      const options = await draftEngage(k, engage.data.voice, engage.data.page, engage.data.caption, 24000, engage.data.image);
      return json({ comment: options[0], options });
    } catch (e) {
      return fail('Comments', (e as Error).message);
    }
  }

  const draft = Draft.safeParse(body);
  if (!draft.success) return json({ error: 'Bad request' }, 400);
  if (process.env.MOCK_AI === '1') {
    return json({ drafts: draft.data.items.map((i) => ({ id: i.id, reply: `Thank you, @${i.username} 🤍 Wishing you a gentle morning.` })) });
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not set.' }, 500);

  try {
    return json({ drafts: await draftReplies(key, draft.data.voice, draft.data.items, draft.data.recent ?? []) });
  } catch (e) {
    const message = (e as Error).message;
    await logDraftError(db, message, draft.data.items.length).catch(() => {});
    return fail('Comments: load', message);
  }
};

/** Keeps the last 10 draft failures (time, reason, how many comments; never the comment text). */
async function logDraftError(db: NonNullable<ReturnType<typeof serverDb>>, message: string, count: number): Promise<void> {
  const { data } = await db.from('secrets').select('value').eq('name', 'state:draft_errors').maybeSingle();
  let list: { at: string; error: string; count: number }[] = [];
  try {
    list = data?.value ? JSON.parse(data.value) : [];
  } catch {
    list = [];
  }
  list = [...list, { at: new Date().toISOString(), error: message.slice(0, 200), count }].slice(-10);
  await db.from('secrets').upsert({ name: 'state:draft_errors', value: JSON.stringify(list), expires_at: null, updated_at: new Date().toISOString() });
}

export const config = { path: '/api/comments' };
