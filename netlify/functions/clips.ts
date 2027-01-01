import { FoundClips } from '../../src/contracts';
import { findClips } from '../lib/clips';
import { answerSearch } from '../lib/pixabay';

/** GET /api/clips?q=tea steam window: free clips for a reel. */
export default (req: Request): Promise<Response> =>
  answerSearch(req, { place: 'state:clips:', shape: FoundClips, what: 'clip', find: async (key, words) => ({ clips: await findClips(key, words) }) });

export const config = { path: '/api/clips' };
