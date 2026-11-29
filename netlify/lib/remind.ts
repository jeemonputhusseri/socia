import type { SupabaseClient } from '@supabase/supabase-js';
import type { Post } from '../../src/db';
import type { Settings } from '../../src/settings';
import { messagesFor, slotForIstTime, type Slot } from './notify';
import { sendToAll } from './push';
import { loadComments, loadSkips } from './comments';

/** India-time parts of a moment. */
export function istParts(now: Date): { date: string; hour: number; minute: number; weekday: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), weekday };
}

/** Reads the synced plan, works out this run's reminders, and sends them. */
export async function runReminders(db: SupabaseClient<any, 'socia'>, now = new Date(), force?: Slot): Promise<{ slot: Slot | null; sent: number; messages: string[] }> {
  const ist = istParts(now);
  const slot = force ?? slotForIstTime(ist.hour, ist.minute, ist.weekday);
  if (!slot) return { slot: null, sent: 0, messages: [] };

  const [posts, settings] = await Promise.all([
    db.from('posts').select('data,updated_at,deleted_at').is('deleted_at', null),
    db.from('settings').select('data').limit(1).maybeSingle(),
  ]);
  if (posts.error) throw new Error(`Database: ${posts.error.message}`);
  const plan = (posts.data ?? []).map((r) => ({ ...(r.data as Post), updated_at: r.updated_at, deleted_at: r.deleted_at }));
  const prefs = (settings.data?.data as Partial<Settings> | undefined)?.notify;
  const commentSlot = slot === 'morning730' || slot === 'morning830' || slot === 'evening8' || slot === 'evening9';
  // Count the comments still waiting; null (plain reminder) when the token can't read comments yet.
  let waitingComments: number | null = null;
  if (commentSlot && prefs?.comments !== false) {
    try {
      const c = await loadComments(db, await loadSkips(db));
      if (c.ok) waitingComments = c.totals.waiting;
    } catch {
      /* fall back to the plain reminder */
    }
  }
  const msgs = messagesFor(slot, ist.date, plan, (settings.data?.data as Partial<Settings>) ?? null, { waitingComments });

  let sent = 0;
  for (const m of msgs) sent += (await sendToAll(db, m)).sent;
  return { slot, sent, messages: msgs.map((m) => m.title) };
}
