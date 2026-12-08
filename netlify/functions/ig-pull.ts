import { serverDb } from '../lib/db';
import { runPull } from '../lib/pull';

/**
 * The pull: every day at 00:30, 08:30 and 17:30 UTC (6:00am, 2:00pm and 11:00pm IST), with the
 * phone and PC off. The 2pm run brings in the first hours of the morning's post. Stories are only
 * readable for 24 hours, so three runs catch a 7am story at about 7, 16 and 23 hours.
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

export const config = { schedule: '30 0,8,17 * * *' };
