import { aiMissing } from '../lib/ai';
import { QuoteReviewRequest } from '../../src/contracts';
import { authError, json } from '../lib/http';
import { reviewQuote } from '../lib/quoteReview';
import { fail } from '../lib/problems';

/** POST /api/quote: Gemini rates a line the creator typed on Create (My quote), within the 30-second limit. */
export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const parsed = QuoteReviewRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Bad request.' }, 400);
  if (process.env.MOCK_AI === '1')
    return json({ score: 7, verdict: 'Warm and simple. (Sample rating.)', theme: 'morning hope', good: ['Easy to read'], watch: [], tweaks: parsed.data.quoteBy ? [] : [{ line: 'A slow morning is still a good morning.', why: 'Shorter' }] });
  const missing = aiMissing();
  if (missing) return json({ error: missing }, 500);
  try {
    return json(await reviewQuote(parsed.data, 26000));
  } catch (e) {
    return fail('Rate quote', (e as Error).message);
  }
};

export const config = { path: '/api/quote' };
