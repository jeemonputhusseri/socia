import type { SupabaseClient } from '@supabase/supabase-js';
import type { Post } from '../../src/db';
import type { Settings } from '../../src/settings';
import { commentPing, messagesFor, slotForIstTime, type DayReel, type PingState, type Slot } from './notify';
import { sendToAll } from './push';
import { loadComments, loadSkips } from './comments';

/** Not a secret: a small key-value row remembering today's comment pings. */
const STATE_KEY = 'state:comment_pings';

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

  const [posts, settings, drafts] = await Promise.all([
    db.from('posts').select('data,updated_at,deleted_at').is('deleted_at', null),
    db.from('settings').select('data').limit(1).maybeSingle(),
    db.from('items').select('data').eq('kind', 'reel').is('deleted_at', null),
  ]);
  if (posts.error) throw new Error(`Database: ${posts.error.message}`);
  const plan = (posts.data ?? []).map((r) => ({ ...(r.data as Post), updated_at: r.updated_at, deleted_at: r.deleted_at }));
  // Without them the reminders are as before.
  const reels = (drafts.data ?? []).map((r) => r.data as Partial<DayReel>).filter((r): r is DayReel => !!r.day && !!r.title);
  const prefs = (settings.data?.data as Partial<Settings> | undefined)?.notify;
  const commentSlot = slot === 'morning730' || slot === 'morning830' || slot === 'evening8' || slot === 'evening9';
  // Count the comments still waiting; null (plain reminder) when the token can't read comments yet.
  let waitingComments: number | null = null;
  let saveState: PingState | null = null;
  if (commentSlot && prefs?.comments !== false) {
    try {
      const c = await loadComments(db, await loadSkips(db));
      if (c.ok) {
        // At most two comment pings a day, and only for comments no earlier ping covered.
        // Only new comments ping; people writing back after your reply are optional.
        const ids = c.posts.flatMap((p) => p.waiting.filter((w) => !w.followUp).map((w) => w.lastId));
        const { data: row } = await db.from('secrets').select('value').eq('name', STATE_KEY).maybeSingle();
        let state: PingState | null = null;
        try {
          state = row?.value ? (JSON.parse(row.value) as PingState) : null;
        } catch {
          state = null;
        }
        const decision = commentPing(state, ist.date, ids);
        waitingComments = decision.ping ? c.totals.waiting : 0;
        if (decision.ping) saveState = decision.next;
      }
    } catch {
      /* fall back to the plain reminder */
    }
  }
  const msgs = messagesFor(slot, ist.date, plan, (settings.data?.data as Partial<Settings>) ?? null, { waitingComments, reels });

  let sent = 0;
  for (const m of msgs) sent += (await sendToAll(db, m)).sent;
  if (saveState) {
    await db.from('secrets').upsert({ name: STATE_KEY, value: JSON.stringify(saveState), expires_at: null, updated_at: new Date().toISOString() });
  }
  return { slot, sent, messages: msgs.map((m) => m.title) };
}
