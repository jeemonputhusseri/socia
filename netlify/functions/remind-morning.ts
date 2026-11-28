import { serverDb } from '../lib/db';
import { runReminders } from '../lib/remind';

/** 00:45 UTC = 6:15am IST: today's post is Ready, a draft waits, or the slot is empty. */
export default async (): Promise<void> => {
  const db = serverDb();
  if (!db) return;
  console.log('remind-morning', JSON.stringify(await runReminders(db)));
};

export const config = { schedule: '45 0 * * *' };
