import { serverDb } from '../lib/db';
import { runReminders } from '../lib/remind';

/** 02:00 and 03:00 UTC = 7:30 and 8:30am IST: reply to comments on this morning's post. */
export default async (): Promise<void> => {
  const db = serverDb();
  if (!db) return;
  console.log('remind-comments', JSON.stringify(await runReminders(db)));
};

export const config = { schedule: '0 2,3 * * *' };
