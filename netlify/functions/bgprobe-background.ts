import { serverDb } from '../lib/db';

/** TEMPORARY: checks that background functions run past 30 seconds. Stores only a timestamp. Removed after the test. */
export default async (): Promise<void> => {
  const started = new Date().toISOString();
  await new Promise((r) => setTimeout(r, 45000));
  await serverDb()?.from('secrets').upsert({ name: 'state:bg_probe', value: JSON.stringify({ started, finished: new Date().toISOString() }), expires_at: null, updated_at: new Date().toISOString() });
};
