import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ReelDraft } from '../../src/reelDraft';
import { authError, json } from '../lib/http';

/** Where Claude puts reel drafts. Netlify sends the folder along with the function (netlify.toml, included_files). */
const FOLDER = join(process.cwd(), 'docs', 'drafts');

/** GET /api/drafts (signed in only): the reel drafts from Claude. The app adds the ones it has never had (draftStore.ts). */
export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  const names = (await readdir(FOLDER).catch(() => [])).filter((n) => n.endsWith('.json'));
  const drafts: ReelDraft[] = [];
  for (const name of names) {
    try {
      drafts.push(ReelDraft.parse(JSON.parse(await readFile(join(FOLDER, name), 'utf8'))));
    } catch (e) {
      console.error(`drafts: ${name} cannot be read`, (e as Error).message.slice(0, 200)); // one bad file does not hide the rest
    }
  }
  return json({ drafts });
};

export const config = { path: '/api/drafts' };
