import { serverDb } from '../lib/db';
import { LAST_RUN, runSeven, stop } from '../lib/posting';
import { realInsta, realStore } from '../lib/postingReal';
import { logProblem } from '../lib/problems';
import { sendToAll } from '../lib/push';
import { isOver } from '../../src/postJob';

/**
 * 01:25 to 01:45 and 13:25 to 13:45 UTC, every 5 minutes = 6:55 to 7:15 IST, morning and evening: sends the
 * photos and carousels you set for that 7:00, and nothing else. Mostly there are none, and it stops at once.
 */
export default async (): Promise<void> => {
  const db = serverDb();
  if (!db) return;
  const store = realStore(db);
  const due = (await store.all()).filter((j) => j.at && !isOver(j) && Date.now() > Date.parse(j.at) - 6 * 60_000);
  if (!due.length) return;
  let ended;
  try {
    ended = await runSeven({ ig: await realInsta(db), store });
  } catch (e) {
    await logProblem('The 7:00 post', (e as Error).message);
    ended = await Promise.all(due.filter((j) => Date.now() - Date.parse(j.at!) > LAST_RUN).map((j) => stop(j.id, 'Instagram could not be reached.', store)));
  }
  for (const j of ended) {
    const what = j.kind === 'image' ? 'photo' : 'carousel';
    if (j.state !== 'done') await logProblem('The 7:00 post', j.error ?? j.state);
    await sendToAll(
      db,
      j.state === 'done'
        ? { title: `Your ${what} is on Instagram`, body: 'Now reshare it to your story.', url: j.permalink ?? '/?tab=plan', tag: 'posting' }
        : j.state === 'unsure'
          ? { title: `Is your ${what} on Instagram?`, body: 'Instagram gave no clear answer. Look there before you post it again.', url: '/?tab=plan', tag: 'posting' }
          : { title: `Your ${what} did not go out`, body: j.error ?? 'Open Socia to post it.', url: '/?tab=plan', tag: 'posting' },
    );
  }
  console.log('post-at-seven', ended.map((j) => j.state).join(' '));
};

export const config = { schedule: '25,30,35,40,45 1,13 * * *' };
