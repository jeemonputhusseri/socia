import { useSyncExternalStore } from 'react';
import { db, OLDEST, type Post } from './db';
import type { Settings } from './settings';
import { mergeIdeas } from './ideas';
import { currentSession, onSession, supabase } from './supabase';

/**
 * Two-way sync between this device (Dexie) and Supabase (socia.posts, socia.settings).
 * Local-first: the app always works from the device; sync runs in the background when signed in.
 * Push: rows edited here since the last push (the server keeps a row only if it is newer).
 * Pull: rows the server took since the last pull (kept here only if newer than the local copy).
 */

export interface RemoteRow {
  id: string;
  data: Post;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string;
}

/** Remote rows that should replace the local copy: unknown here, or edited more recently. Pure. */
export function newerRemote(local: Map<string, { updated_at: string }>, remote: RemoteRow[]): RemoteRow[] {
  return remote.filter((r) => {
    const l = local.get(r.id);
    return !l || Date.parse(r.updated_at) > Date.parse(l.updated_at);
  });
}

/* ---------- status store ---------- */

export interface SyncState {
  status: 'off' | 'idle' | 'syncing' | 'error';
  lastSyncAt?: string;
  pushed?: number;
  pulled?: number;
  error?: string;
}

let state: SyncState = { status: supabase ? 'idle' : 'off' };
const listeners = new Set<() => void>();
const set = (s: Partial<SyncState>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};
export function useSync(): SyncState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/* ---------- cursors, per account, per device ---------- */

interface Cursor {
  pushedAt: string;
  pulledAt: string;
}
const cursorKey = (uid: string) => `socia.sync.${uid}`;
function loadCursor(uid: string): Cursor {
  try {
    const raw = localStorage.getItem(cursorKey(uid));
    if (raw) return JSON.parse(raw) as Cursor;
  } catch {
    /* fall through */
  }
  return { pushedAt: OLDEST, pulledAt: OLDEST };
}
function saveCursor(uid: string, c: Cursor) {
  try {
    localStorage.setItem(cursorKey(uid), JSON.stringify(c));
  } catch {
    /* next sync simply re-sends; the server ignores rows that aren't newer */
  }
}

/* ---------- one sync ---------- */

let running = false;

export async function syncNow(): Promise<void> {
  const session = currentSession();
  if (!supabase || !session || running) return;
  running = true;
  set({ status: 'syncing', error: undefined });
  const uid = session.user.id;
  const cursor = loadCursor(uid);
  const startedAt = new Date().toISOString();
  let pushed = 0;
  let pulled = 0;
  let pulledAt = cursor.pulledAt;

  try {
    // Push posts edited here since the last push (inclusive, so equal stamps aren't missed).
    const changed = await db.posts.where('updated_at').aboveOrEqual(cursor.pushedAt).toArray();
    for (let i = 0; i < changed.length; i += 200) {
      const rows = changed.slice(i, i + 200).map((p) => ({ id: p.id, data: p, updated_at: p.updated_at, deleted_at: p.deleted_at ?? '' }));
      const { data, error } = await supabase.rpc('push_posts', { rows });
      if (error) throw error;
      pushed += Number(data ?? 0);
    }

    // Push settings if edited here.
    const local = await db.settings.get('main');
    if (local && local.updated_at >= cursor.pushedAt && local.updated_at !== OLDEST) {
      const { error } = await supabase.rpc('push_settings', { data: local.value, updated_at: local.updated_at });
      if (error) throw error;
    }

    // Pull posts the server took since the last pull, a page at a time.
    for (;;) {
      const { data, error } = await supabase
        .from('posts')
        .select('id,data,updated_at,deleted_at,server_updated_at')
        .gt('server_updated_at', pulledAt)
        .order('server_updated_at')
        .limit(500);
      if (error) throw error;
      const rows = (data ?? []) as RemoteRow[];
      if (!rows.length) break;
      const mine = await db.posts.bulkGet(rows.map((r) => r.id));
      const localMap = new Map(mine.filter((p): p is Post => !!p).map((p) => [p.id, p]));
      const take = newerRemote(localMap, rows);
      if (take.length) {
        await db.posts.bulkPut(take.map((r) => ({ ...r.data, id: r.id, updated_at: r.updated_at, deleted_at: r.deleted_at })));
        pulled += take.length;
      }
      pulledAt = rows[rows.length - 1].server_updated_at;
      if (rows.length < 500) break;
    }

    // Pull settings if the server's are newer.
    const { data: remote, error: sErr } = await supabase.from('settings').select('data,updated_at').maybeSingle();
    if (sErr) throw sErr;
    if (remote && (!local || Date.parse(remote.updated_at) > Date.parse(local.updated_at))) {
      // Ideas merge one by one, so an idea added here since the last sync isn't lost.
      const theirs = remote.data as Settings;
      const merged = mergeIdeas(local?.value.ideas, theirs.ideas);
      const keptMine = merged.some((i) => !(theirs.ideas ?? []).some((t) => t.id === i.id && t.updatedAt === i.updatedAt));
      await db.settings.put({
        key: 'main',
        value: { ...theirs, ideas: merged },
        // If this device had ideas the server lacked, mark the settings as edited so they go up next time.
        updated_at: keptMine ? new Date().toISOString() : remote.updated_at,
      });
    }

    saveCursor(uid, { pushedAt: startedAt, pulledAt });
    set({ status: 'idle', lastSyncAt: new Date().toISOString(), pushed, pulled });
  } catch (e) {
    const msg = (e as { message?: string }).message ?? String(e);
    set({ status: 'error', error: /schema|permission|function .* does not exist|relation .* does not exist/i.test(msg) ? `${msg}. Run supabase/migrations/0002_sync.sql.` : msg });
  } finally {
    running = false;
  }
}

/* ---------- when to sync ---------- */

/** Starts background sync: on sign-in, on return to the app, a few seconds after edits, every minute. */
export function startSync(): () => void {
  if (!supabase) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    if (running || !currentSession()) return;
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), 3000);
  };
  const onVisible = () => document.visibilityState === 'visible' && void syncNow();

  const hooks: [string, (...args: any[]) => void][] = [];
  const watch = (table: 'posts' | 'settings', ev: 'creating' | 'updating' | 'deleting') => {
    const fn = () => {
      if (!running) soon();
    };
    (db[table].hook as any)(ev, fn);
    hooks.push([`${table}.${ev}`, fn]);
  };
  watch('posts', 'creating');
  watch('posts', 'updating');
  watch('settings', 'creating');
  watch('settings', 'updating');

  const off = onSession((s) => {
    if (s) void syncNow();
    else set({ status: 'idle', lastSyncAt: undefined });
  });
  if (currentSession()) void syncNow();
  document.addEventListener('visibilitychange', onVisible);
  const every = setInterval(() => document.visibilityState === 'visible' && void syncNow(), 60_000);

  return () => {
    off();
    clearTimeout(timer);
    clearInterval(every);
    document.removeEventListener('visibilitychange', onVisible);
    for (const [name, fn] of hooks) {
      const [table, ev] = name.split('.') as ['posts' | 'settings', string];
      (db[table].hook as any)(ev).unsubscribe(fn);
    }
  };
}
