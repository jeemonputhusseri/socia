import { z } from 'zod';
import { captionProblem, canWait, isOver, POST_TIMES, sevenOn, type PostJob } from '../../src/postJob';
import { serverDb } from '../lib/db';
import { authError, isLocal, json } from '../lib/http';
import { isPermissionError } from '../lib/instagram';
import { cancelJob, plainReason, setJob, work, type Deps } from '../lib/posting';
import { pretend } from '../lib/postingPretend';
import { realInsta, realStore } from '../lib/postingReal';
import { fail, logProblem } from '../lib/problems';

/**
 * /api/post (signed in): posts a photo or carousel, only when you tapped.
 *   GET                        may Socia post, and what is set
 *   GET ?set=1                 only what is set (Plan asks this; it does not call Instagram)
 *   POST a JPEG                keeps one picture, gives back its name
 *   POST {do:"set", …}         now, or at 7:00 am or pm on the post's day (post-at-seven.ts sends that one)
 *   POST {do:"go", id}         carries on with a post for now; the app calls it until it is over
 *   POST {do:"cancel", id}
 */
const Id = z.string().min(1).max(100);
const Body = z.discriminatedUnion('do', [
  z.object({
    do: z.literal('set'),
    id: Id,
    kind: z.enum(['image', 'carousel']),
    date: z.string().regex(/^\d{4}-\d\d-\d\d$/),
    caption: z.string().max(5000),
    ai: z.boolean(),
    photos: z.array(z.string().regex(/^[0-9a-f-]{36}\.jpg$/)).min(1).max(20),
    key: z.string().max(20_000),
    seven: z.boolean(),
    /** Which 7:00; an older app only knows the morning. */
    time: z.enum(POST_TIMES).default('07:00'),
  }),
  z.object({ do: z.literal('go'), id: Id }),
  z.object({ do: z.literal('cancel'), id: Id }),
]);

/** The local app and the tests always get the pretend Instagram, even with real keys in .env.local. */
async function connect(): Promise<Deps | null> {
  if (isLocal()) return ((globalThis as { sociaPretend?: Deps }).sociaPretend ??= pretend());
  const db = serverDb();
  return db ? { ig: await realInsta(db), store: realStore(db) } : null;
}

export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  const url = new URL(req.url);
  try {
    if (req.method === 'GET') {
      if (url.searchParams.get('set')) {
        const db = serverDb();
        const store = isLocal() ? (await connect())!.store : db && realStore(db);
        return json({ jobs: ((await store?.all()) ?? []).filter((j) => j.state !== 'cancelled') });
      }
      const deps = await connect();
      if (!deps) return json({ error: 'Supabase is not configured on the server.' }, 500);
      const jobs = (await deps.store.all()).filter((j) => j.state !== 'cancelled');
      try {
        const q = await deps.ig.quota();
        return json({ allowed: true, left: Math.max(0, q.total - q.used), jobs });
      } catch (e) {
        const message = (e as Error).message;
        if (isPermissionError(message)) return json({ allowed: false, problem: 'needs-permission', jobs });
        return json({ allowed: false, problem: plainReason(message), jobs });
      }
    }
    if (req.method !== 'POST') return json({ error: 'Use GET or POST.' }, 405);

    const deps = await connect();
    if (!deps) return json({ error: 'Supabase is not configured on the server.' }, 500);

    if (req.headers.get('content-type')?.startsWith('image/jpeg')) {
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length > 4_400_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return json({ error: 'That picture is too big, or not a JPEG.' }, 400);
      return json({ photo: await deps.store.addPhoto(bytes) });
    }

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Bad request.' }, 400);
    const b = parsed.data;
    if (b.do === 'cancel') return json({ job: await cancelJob(b.id, deps) });
    if (b.do === 'go') {
      const job = await work(b.id, deps);
      if (isOver(job) && job.state !== 'done') await logProblem('Posting', job.error ?? job.state);
      return json({ job });
    }

    const wrong =
      captionProblem(b.caption) ??
      (b.kind === 'image' && b.photos.length !== 1 ? 'A photo post has one picture.' : null) ??
      (b.kind === 'carousel' && b.photos.length < 2 ? 'A carousel needs at least 2 pictures.' : null) ??
      (b.seven && !canWait(b.date, Date.now(), b.time) ? 'It is too late for 7:00 on that day.' : null);
    if (wrong) return json({ error: wrong }, 400);
    try {
      const q = await deps.ig.quota();
      if (q.used >= q.total) return json({ error: 'Instagram allows no more posts today.' }, 400);
    } catch (e) {
      return json({ error: plainReason((e as Error).message) }, 400);
    }
    const job: PostJob = {
      id: b.id,
      kind: b.kind,
      date: b.date,
      caption: b.caption.trim(),
      ai: b.ai,
      photos: b.photos,
      key: b.key,
      at: b.seven ? sevenOn(b.date, b.time) : null,
      state: 'waiting',
      setAt: new Date().toISOString(),
    };
    return json({ job: await setJob(job, deps) });
  } catch (e) {
    return fail('Posting', (e as Error).message);
  }
};

export const config = { path: '/api/post' };
