import { serverDb } from '../lib/db';
import { json } from '../lib/http';
import { Ig } from '../lib/instagram';
import { loadToken } from '../lib/pull';

/** TEMPORARY (15 Dec 2026): can Business Discovery read OTHER public pages? Returns only their public stats. Remove after use. */
export default async (req: Request): Promise<Response> => {
  const names = (new URL(req.url).searchParams.get('u') ?? '').split(',').map((s) => s.trim()).filter((s) => /^[\w.]{1,30}$/.test(s)).slice(0, 12);
  const db = serverDb();
  if (!db || !names.length) return json({ error: 'nothing to do' }, 400);
  const ig = await Ig.connect((await loadToken(db)).token);
  const out = await Promise.all(
    names.map(async (u) => {
      try {
        const body = await ig.get('me', {
          fields: `business_discovery.username(${u}){followers_count,media_count,media.limit(4){timestamp,media_product_type,like_count,comments_count,caption}}`,
        });
        const b = body.business_discovery;
        return {
          u,
          followers: b.followers_count,
          posts: b.media_count,
          latest: (b.media?.data ?? []).map((m: any) => ({ at: m.timestamp, type: m.media_product_type, likes: m.like_count, comments: m.comments_count, caption: String(m.caption ?? '').slice(0, 90) })),
        };
      } catch (e) {
        return { u, error: (e as Error).message.slice(0, 160) };
      }
    }),
  );
  return json(out);
};

export const config = { path: '/api/probe-pages' };
