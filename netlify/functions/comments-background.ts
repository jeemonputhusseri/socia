import { aiMissing } from '../lib/ai';
import { runJob } from '../lib/jobs';
import { draftReplies } from '../lib/drafts';
import { engageFor } from '../lib/engagePosts';
import { serverDb } from '../lib/db';
import { Draft, Engage } from './comments';

/**
 * POST /.netlify/functions/comments-background {job, payload}: reply drafts (action "draft") or a
 * comment for another page (action "engage"), written by the best model with full thinking and
 * no 30-second rush. The app polls GET /api/create?job=<id> for the result.
 */
export default (req: Request): Promise<void> =>
  runJob(req, async (body) => {
    const missing = aiMissing();
    if (missing) throw new Error(missing);
    const draft = Draft.safeParse(body);
    if (draft.success) {
      if (process.env.MOCK_AI === '1') return { drafts: draft.data.items.map((i) => ({ id: i.id, reply: 'Morning to you too ☕' })) };
      return { drafts: await draftReplies(draft.data.voice, draft.data.items, draft.data.recent ?? [], 150000) };
    }
    const engage = Engage.safeParse(body);
    if (engage.success) {
      if (process.env.MOCK_AI === '1') return { comment: 'This one stayed with me all morning 🌸', options: ['This one stayed with me all morning 🌸', 'Saving this for the days I forget it 🤍', 'Needed these words before the day began ☀️'], post: null };
      const db = serverDb();
      if (!db) throw new Error('Supabase is not configured on the server.');
      return engageFor(db, engage.data, 60000);
    }
    throw new Error('Bad request.');
  });
