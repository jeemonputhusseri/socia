import { PostedReviewRequest, ReviewRequest } from '../../src/contracts';
import { serverDb } from '../lib/db';
import { reviewPosted } from '../lib/postedReview';
import { runJob } from '../lib/jobs';
import { reviewPackage } from '../lib/packageReview';

/**
 * POST /.netlify/functions/review-background {job, payload}: reviews a hand-edited package (or a
 * live post, read from Instagram itself) with
 * Gemini's full thinking. The app polls GET /api/create?job=<id> for the result.
 */
export default (req: Request): Promise<void> =>
  runJob(req, async (body) => {
    const posted = PostedReviewRequest.safeParse(body);
    if (posted.success) {
      const key = process.env.GEMINI_API_KEY;
      const db = serverDb();
      if (!key || !db) throw new Error('The server is not set up for reviews.');
      return reviewPosted(key, db, posted.data, 180000);
    }
    const parsed = ReviewRequest.safeParse(body);
    if (!parsed.success) throw new Error('Bad request.');
    if (process.env.MOCK_AI === '1') return { verdict: 'ready', summary: 'Reads well. (Sample review.)', good: [], fixes: [] };
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY is not set.');
    return reviewPackage(key, parsed.data, { budgetMs: 180000, keepThinking: true });
  });
