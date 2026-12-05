import { serverDb } from '../lib/db';
import { runPull } from '../lib/pull';

/**
 * The pull: every day at 00:30 and 08:30 UTC (6:00am and 2:00pm IST), with the phone and PC off.
 * The 2pm run brings in the first hours of the morning's post.
 * Scheduled functions get about 30 seconds, so the pull stops fetching numbers at 22.
 * It also renews the Instagram token when it is 20 days old.
 */
export default async (): Promise<void> => {
  const db = serverDb();
  if (!db) {
    console.log('ig-pull: Supabase is not configured');
    return;
  }
  const result = await runPull(db, 22_000);
  console.log('ig-pull', JSON.stringify({ ...result, username: undefined }));
};

export const config = { schedule: '30 0,8 * * *' };
