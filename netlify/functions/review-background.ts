import { ReviewRequest } from '../../src/contracts';
import { runJob } from '../lib/jobs';
import { reviewPackage } from '../lib/packageReview';

/**
 * POST /.netlify/functions/review-background {job, payload}: reviews a hand-edited package with
 * Gemini's full thinking. The app polls GET /api/create?job=<id> for the result.
 */
export default (req: Request): Promise<void> =>
  runJob(req, async (body) => {
    const parsed = ReviewRequest.safeParse(body);
    if (!parsed.success) throw new Error('Bad request.');
    if (process.env.MOCK_AI === '1') return { verdict: 'ready', summary: 'Reads well. (Sample review.)', good: [], fixes: [] };
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY is not set.');
    return reviewPackage(key, parsed.data, { budgetMs: 180000, keepThinking: true });
  });
