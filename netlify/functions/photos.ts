import { FoundPhotos } from '../../src/contracts';
import { authError, json } from '../lib/http';
import { findPhotos, getPhoto } from '../lib/photos';
import { answerSearch } from '../lib/pixabay';

/** GET /api/photos?q=tea window: free photos for a post. GET /api/photos?file=<its address>: one of them, whole. */
export default async (req: Request): Promise<Response> => {
  const file = new URL(req.url).searchParams.get('file');
  if (file === null) return answerSearch(req, { place: 'state:photos:', shape: FoundPhotos, what: 'photo', find: async (key, words) => ({ photos: await findPhotos(key, words) }) });
  const denied = await authError(req);
  if (denied) return denied;
  try {
    const { bytes, type } = await getPhoto(file);
    return new Response(bytes, { headers: { 'content-type': type, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
};

export const config = { path: '/api/photos' };
