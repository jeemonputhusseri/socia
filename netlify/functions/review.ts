import { ReviewRequest } from '../../src/contracts';
import { authError, json } from '../lib/http';
import { reviewPackage } from '../lib/packageReview';

/**
 * POST /api/review: the quick fallback for Review again (within the 30-second limit, low thinking),
 * used only when a background job can't start. Normally the app uses review-background.
 */
export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const parsed = ReviewRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Bad request.' }, 400);
  if (process.env.MOCK_AI === '1') return json({ verdict: 'ready', summary: 'Reads well. (Sample review.)', good: [], fixes: [] });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not set.' }, 500);
  try {
    return json(await reviewPackage(key, parsed.data, { budgetMs: 27000, thinking: 'low' }));
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
};

export const config = { path: '/api/review' };
