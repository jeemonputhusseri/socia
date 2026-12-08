import { CreateRequest } from '../../src/contracts';
import { authError } from '../lib/http';
import { serverDb } from '../lib/db';
import { JOB_ID, samplePackage, writePackage } from './create';

/**
 * POST /.netlify/functions/create-background {job, request}: writes one package with Gemini's
 * full thinking. Netlify answers 202 at once and lets this run for up to 15 minutes; the app
 * polls GET /api/create?job=<id> until the stored result says done or error. Jobs are kept a day.
 */
export default async (req: Request): Promise<void> => {
  if (await authError(req)) return; // nothing stored: the app sees no job and falls back
  const body = (await req.json().catch(() => null)) as { job?: unknown; request?: unknown } | null;
  const job = typeof body?.job === 'string' && JOB_ID.test(body.job) ? body.job : null;
  const db = serverDb();
  if (!job || !db) return;

  const save = (v: Record<string, unknown>) =>
    db.from('secrets').upsert({
      name: `job:${job}`,
      value: JSON.stringify({ ...v, at: new Date().toISOString() }),
      expires_at: new Date(Date.now() + 86400000).toISOString(),
      updated_at: new Date().toISOString(),
    });

  const parsed = CreateRequest.safeParse(body?.request);
  if (!parsed.success) {
    await save({ status: 'error', error: 'Bad request.' });
    return;
  }
  await save({ status: 'working' });
  // Tidy: jobs older than a day.
  await db.from('secrets').delete().like('name', 'job:%').lt('updated_at', new Date(Date.now() - 86400000).toISOString());

  if (process.env.MOCK_AI === '1') {
    await save({ status: 'done', result: samplePackage(parsed.data) });
    return;
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    await save({ status: 'error', error: 'GEMINI_API_KEY is not set.' });
    return;
  }
  try {
    // Full thinking, on backups too; a busy Gemini is waited out (up to 3 times) within 4 minutes.
    const result = await writePackage(key, parsed.data, { budgetMs: 240000, callMs: 100000, busyRetries: 3, keepThinking: true });
    await save({ status: 'done', result });
  } catch (e) {
    await save({ status: 'error', error: (e as Error).message });
  }
};
