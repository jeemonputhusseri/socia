import { serverDb } from '../lib/db';
import { runReminders } from '../lib/remind';

/**
 * 12:30, 14:30 and 15:30 UTC = 6pm, 8pm and 9pm IST: Sunday's "Plan my week" (6pm),
 * comment checks after an evening post (8pm, 9pm), and tomorrow's empty slot (9pm).
 */
export default async (): Promise<void> => {
  const db = serverDb();
  if (!db) return;
  console.log('remind-evening', JSON.stringify(await runReminders(db)));
};

export const config = { schedule: '30 12,14,15 * * *' };
