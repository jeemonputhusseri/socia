import { FoundClips } from '../../src/contracts';
import { findClips, searchWords } from '../lib/clips';
import { serverDb } from '../lib/db';
import { authError, json } from '../lib/http';

const DAY = 24 * 3_600_000;
const PLACE = 'state:clips:';

/** GET /api/clips?q=tea steam window: free clips for a reel (signed in only). Each search is kept for 24 hours, as Pixabay asks. */
export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  const words = searchWords(new URL(req.url).searchParams.get('q') ?? '');
  if (!words) return json({ error: 'Type what the clip should show.' }, 400);
  const key = process.env.PIXABAY_API_KEY?.trim();
  if (!key) return json({ error: 'Clip search needs a free Pixabay key first: add PIXABAY_API_KEY in Netlify.' }, 503);

  const db = serverDb();
  const name = PLACE + words;
  const old = new Date(Date.now() - DAY).toISOString();
  if (db) {
    const { data } = await db.from('secrets').select('value').eq('name', name).gt('updated_at', old).maybeSingle();
    try {
      const kept = FoundClips.safeParse(JSON.parse(data?.value ?? 'null'));
      if (kept.success) return json(kept.data);
    } catch {
      /* not readable: search again */
    }
  }
  try {
    const found: FoundClips = { clips: await findClips(key, words) };
    if (db) {
      // Not kept is no reason to hold the clips back. Searches past their day are cleared as new ones come.
      await db.from('secrets').upsert({ name, value: JSON.stringify(found), expires_at: null, updated_at: new Date().toISOString() });
      await db.from('secrets').delete().like('name', `${PLACE}%`).lt('updated_at', old);
    }
    return json(found);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
};

export const config = { path: '/api/clips' };
