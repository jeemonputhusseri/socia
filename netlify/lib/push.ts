// web-push 4 is an ES module with named exports only (no default export).
import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Web push for Socia. The VAPID key pair (which identifies this server to browsers' push
 * services) is made once, on first use, and kept in socia.secrets: nobody has to create or
 * paste it. The public half is handed to the app; the private half never leaves the server.
 */

type Db = SupabaseClient<any, 'socia'>;

export async function vapidKeys(db: Db): Promise<{ publicKey: string; privateKey: string }> {
  const { data, error } = await db.from('secrets').select('name,value').in('name', ['vapid_public', 'vapid_private']);
  if (error) throw new Error(`Database: ${error.message}`);
  const pub = data?.find((r) => r.name === 'vapid_public')?.value;
  const priv = data?.find((r) => r.name === 'vapid_private')?.value;
  if (pub && priv) return { publicKey: pub, privateKey: priv };

  const fresh = generateVAPIDKeys();
  const now = new Date().toISOString();
  // ignoreDuplicates: if two first calls race, the first pair written wins and is re-read below.
  await db.from('secrets').upsert(
    [
      { name: 'vapid_public', value: fresh.publicKey, updated_at: now },
      { name: 'vapid_private', value: fresh.privateKey, updated_at: now },
    ],
    { ignoreDuplicates: true },
  );
  const again = await db.from('secrets').select('name,value').in('name', ['vapid_public', 'vapid_private']);
  return {
    publicKey: again.data!.find((r) => r.name === 'vapid_public')!.value,
    privateKey: again.data!.find((r) => r.name === 'vapid_private')!.value,
  };
}

export interface PushMessage {
  title: string;
  body: string;
  /** Where tapping it opens the app, e.g. "/?tab=create". */
  url?: string;
  /** Same tag replaces an older notification instead of stacking. */
  tag?: string;
}

/** Sends to every subscribed device; drops subscriptions the push service says are gone. */
export async function sendToAll(db: Db, msg: PushMessage): Promise<{ sent: number; removed: number; failed: number }> {
  const keys = await vapidKeys(db);
  setVapidDetails('https://socia-jp.netlify.app', keys.publicKey, keys.privateKey);
  const { data: subs, error } = await db.from('push_subscriptions').select('endpoint,keys');
  if (error) throw new Error(`Database: ${error.message}`);

  let sent = 0;
  let removed = 0;
  let failed = 0;
  for (const s of subs ?? []) {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(msg), { TTL: 6 * 3600, urgency: 'normal' });
      sent++;
      await db.from('push_subscriptions').update({ last_ok_at: new Date().toISOString() }).eq('endpoint', s.endpoint);
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
        removed++;
      } else failed++;
    }
  }
  return { sent, removed, failed };
}
