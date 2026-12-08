import { CreateRequest } from '../../src/contracts';
import { runJob } from '../lib/jobs';
import { samplePackage, writePackage } from './create';

/**
 * POST /.netlify/functions/create-background {job, request}: writes one package with Gemini's
 * full thinking. Netlify answers 202 at once and lets this run for up to 15 minutes; the app
 * polls GET /api/create?job=<id> until the stored result says done or error.
 */
export default (req: Request): Promise<void> =>
  runJob(req, async (body) => {
    const parsed = CreateRequest.safeParse(body);
    if (!parsed.success) throw new Error('Bad request.');
    if (process.env.MOCK_AI === '1') return samplePackage(parsed.data);
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GEMINI_API_KEY is not set.');
    // Full thinking, on backups too; a busy Gemini is waited out (up to 3 times) within 4 minutes.
    return writePackage(key, parsed.data, { budgetMs: 240000, callMs: 100000, busyRetries: 3, keepThinking: true });
  });
