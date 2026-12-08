import { serverDb } from '../lib/db';
import { json } from '../lib/http';

/** TEMPORARY: reads back the background test's two timestamps (nothing else). Removed after the test. */
export default async (): Promise<Response> => {
  const { data } = (await serverDb()?.from('secrets').select('value').eq('name', 'state:bg_probe').maybeSingle()) ?? { data: null };
  return json(data ? JSON.parse(data.value as string) : null);
};
export const config = { path: '/api/bgprobe-read' };
