import { serverDb } from '../lib/db';
import { runJob } from '../lib/jobs';
import { readScreenText, ScreenTextRequest } from '../lib/screenText';

/**
 * POST /.netlify/functions/screentext-background {job, screenText: {ids}}: reads the words on each
 * post's cover (the quote people actually see). The app polls GET /api/create?job=<id>.
 */
export default (req: Request): Promise<void> =>
  runJob(req, async (body) => {
    const parsed = ScreenTextRequest.safeParse(body);
    if (!parsed.success) throw new Error('Bad request.');
    const key = process.env.GEMINI_API_KEY;
    const db = serverDb();
    if (!key || !db) throw new Error('The server is not set up for this.');
    if (process.env.MOCK_AI === '1') return { texts: Object.fromEntries(parsed.data.screenText.ids.map((id) => [id, 'Sample words on the cover'])) };
    return { texts: await readScreenText(key, db, parsed.data.screenText.ids, 240_000) };
  });
