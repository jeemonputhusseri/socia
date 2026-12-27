import { aiMissing } from '../lib/ai';
import { PostedReviewRequest, ReviewRequest } from '../../src/contracts';
import { serverDb } from '../lib/db';
import { reviewPosted } from '../lib/postedReview';
import { authError, json } from '../lib/http';
import { reviewPackage } from '../lib/packageReview';
import { fail } from '../lib/problems';

/**
 * POST /api/review: the quick fallback for Claude's part of the check (within the 30-second limit, low thinking),
 * used only when a background job can't start. Normally the app uses review-background.
 */
export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const body = await req.json().catch(() => null);
  const posted = PostedReviewRequest.safeParse(body);
  if (posted.success) {
    const db = serverDb();
    if (aiMissing() || !db) return json({ error: 'The server is not set up for reviews.' }, 500);
    try {
      return json(await reviewPosted(db, posted.data, 26000));
    } catch (e) {
      return fail('Review', (e as Error).message);
    }
  }
  const parsed = ReviewRequest.safeParse(body);
  if (!parsed.success) return json({ error: 'Bad request.' }, 400);
  if (process.env.MOCK_AI === '1') return json({ verdict: 'ready', summary: 'Reads well. (Sample review.)', good: [], fixes: [] });
  const missing = aiMissing();
  if (missing) return json({ error: missing }, 500);
  try {
    return json(await reviewPackage(parsed.data, { budgetMs: 27000 }));
  } catch (e) {
    return fail('Review', (e as Error).message);
  }
};

export const config = { path: '/api/review' };
