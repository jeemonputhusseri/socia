import type { z } from 'zod';
import { serverDb } from './db';
import { authError, json } from './http';

const DAY = 24 * 3_600_000;

/** Pure: the words as they are searched and kept. Pixabay takes at most 100 characters. */
export const searchWords = (q: string) => q.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 100).trim();

/** Asks Pixabay and gives back its hits. Its errors never carry the address, which holds the key. */
export async function askPixabay(path: '/api/' | '/api/videos/', key: string, words: string, more: Record<string, string>): Promise<unknown[]> {
  const params = new URLSearchParams({ key, q: words, safesearch: 'true', ...more });
  const res = await fetch(`https://pixabay.com${path}?${params}`, { signal: AbortSignal.timeout(9000) }).catch(() => {
    throw new Error('Pixabay did not answer. Try again in a minute.');
  });
  if (res.status === 429) throw new Error('Pixabay needs a short break. Try again in a minute.');
  if (!res.ok) {
    const why = await res.text().catch(() => '');
    throw new Error(/api key/i.test(why) ? 'Pixabay did not accept the key. Check PIXABAY_API_KEY in Netlify.' : `Pixabay could not search (${res.status}). Try other words.`);
  }
  const body = (await res.json().catch(() => null)) as { hits?: unknown } | null;
  if (!Array.isArray(body?.hits)) throw new Error('Pixabay gave an odd answer. Try again in a minute.');
  return body.hits;
}

/** Answers a search (signed in only). Each one is kept for 24 hours, as Pixabay asks. */
export async function answerSearch<T>(req: Request, o: { place: string; shape: z.ZodType<T>; what: string; find: (key: string, words: string) => Promise<T> }): Promise<Response> {
  const denied = await authError(req);
  if (denied) return denied;
  const words = searchWords(new URL(req.url).searchParams.get('q') ?? '');
  if (!words) return json({ error: `Type what the ${o.what} should show.` }, 400);
  const key = process.env.PIXABAY_API_KEY?.trim();
  if (!key) return json({ error: `Finding a ${o.what} needs a free Pixabay key first: add PIXABAY_API_KEY in Netlify.` }, 503);

  const db = serverDb();
  const name = o.place + words;
  const old = new Date(Date.now() - DAY).toISOString();
  if (db) {
    const { data } = await db.from('secrets').select('value').eq('name', name).gt('updated_at', old).maybeSingle();
    try {
      const kept = o.shape.safeParse(JSON.parse(data?.value ?? 'null'));
      if (kept.success) return json(kept.data);
    } catch {
      /* not readable: search again */
    }
  }
  try {
    const found = await o.find(key, words);
    if (db) {
      // Not kept is no reason to hold the answer back. Searches past their day are cleared as new ones come.
      await db.from('secrets').upsert({ name, value: JSON.stringify(found), expires_at: null, updated_at: new Date().toISOString() });
      await db.from('secrets').delete().like('name', `${o.place}%`).lt('updated_at', old);
    }
    return json(found);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
}
