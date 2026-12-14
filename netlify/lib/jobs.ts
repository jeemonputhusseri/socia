import { authError } from './http';
import { serverDb } from './db';
import { logProblem } from './problems';

/** A job id the app made: a UUID. */
export const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs a background function's work as a job the app can check on (GET /api/create?job=<id>):
 * stored as working, then done with the result or error with a plain reason. Kept for a day.
 * Nothing is stored for a caller who isn't signed in: the app sees no job and falls back.
 */
export async function runJob(req: Request, work: (body: unknown) => Promise<unknown>): Promise<void> {
  if (await authError(req)) return;
  const body = (await req.json().catch(() => null)) as { job?: unknown; payload?: unknown; request?: unknown } | null;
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

  await save({ status: 'working' });
  // Tidy: jobs older than a day.
  await db.from('secrets').delete().like('name', 'job:%').lt('updated_at', new Date(Date.now() - 86400000).toISOString());
  try {
    await save({ status: 'done', result: await work(body?.payload ?? body?.request) });
  } catch (e) {
    await save({ status: 'error', error: (e as Error).message });
    const fn = new URL(req.url).pathname.split('/').pop() ?? 'job';
    await logProblem(fn.replace(/-background$/, '') + ' (background)', (e as Error).message);
  }
}
