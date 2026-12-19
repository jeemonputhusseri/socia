import { aiMissing } from '../lib/ai';
import { CreateRequest } from '../../src/contracts';
import { runJob } from '../lib/jobs';
import { samplePackage, writePackage } from './create';

/**
 * POST /.netlify/functions/create-background {job, request}: writes one package with full thinking
 * full thinking. Netlify answers 202 at once and lets this run for up to 15 minutes; the app
 * polls GET /api/create?job=<id> until the stored result says done or error.
 */
export default (req: Request): Promise<void> =>
  runJob(req, async (body) => {
    const parsed = CreateRequest.safeParse(body);
    if (!parsed.success) throw new Error('Bad request.');
    if (process.env.MOCK_AI === '1') return samplePackage(parsed.data);
    const missing = aiMissing();
    if (missing) throw new Error(missing);
    // Background: up to 4 minutes, so Claude thinks fully (effort high); Gemini is the backup.
    return writePackage(parsed.data, { budgetMs: 240000, callMs: 100000, busyRetries: 3, keepThinking: true });
  });
