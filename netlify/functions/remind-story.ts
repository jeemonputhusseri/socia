import { serverDb } from '../lib/db';
import { runReminders } from '../lib/remind';

/** 01:35 UTC = 7:05am IST: reshare today's post to your story, with the day's sticker. */
export default async (): Promise<void> => {
  const db = serverDb();
  if (!db) return;
  console.log('remind-story', JSON.stringify(await runReminders(db)));
};

export const config = { schedule: '35 1 * * *' };
