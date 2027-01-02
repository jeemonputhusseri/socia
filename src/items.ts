import type { Idea } from './ideas';
import type { LearnedItem } from './learned';
import type { ReelDraft } from './reelDraft';
import { withTodos, type Todo } from './todos';

/**
 * Ideas, to-dos, skipped comments, reel drafts and changed comments, one row each (Dexie "items", socia.items on the server), so
 * two devices changing different ones never overwrite each other. Until 27 Dec 2026 they were lists
 * inside Settings. That old copy is still there, no longer written, and still read for items an
 * older version of the app put in it (legacyItems). Everything here is pure; itemStore.ts saves.
 */
export type ItemKind = 'idea' | 'todo' | 'skip' | 'reel' | 'learned';

export interface Item {
  /** "idea:<id>", "todo:<id>", "skip:<comment id>", "reel:<id>" or "learned:<comment id>". */
  id: string;
  kind: ItemKind;
  data: Idea | Todo | ReelDraft | LearnedItem | { id: string };
  updated_at: string;
  deleted_at: string | null;
  /** 1 until the server has this version. */
  dirty: 0 | 1;
}

export type ItemRow = Omit<Item, 'dirty'>;
export interface RemoteItem extends ItemRow {
  server_updated_at: string;
}

/** The lists as Settings used to hold them. */
export interface Lists {
  ideas?: Idea[];
  todos?: Todo[];
  commentSkips?: string[];
}

const OLDEST = '1970-01-01T00:00:00.000Z';
export const itemId = (kind: ItemKind, id: string) => `${kind}:${id}`;
const ms = (iso: string | null | undefined) => Date.parse(iso ?? '') || 0;
const stamp = (at: number) => new Date(at).toISOString();

/** Pure: the old lists as items. Every device gives the same item the same time, so they agree. */
export function legacyItems(l: Lists): Item[] {
  const item = (kind: ItemKind, data: Item['data'], at: number, deletedAt?: string | null): Item => ({
    id: itemId(kind, data.id),
    kind,
    data,
    updated_at: stamp(at),
    deleted_at: deletedAt || null,
    dirty: 1,
  });
  return [
    ...(l.ideas ?? []).map((i) => item('idea', i, ms(i.updatedAt), i.deletedAt)),
    // To-dos had no edit time: the tick or the removal is the last thing known about one. Their place
    // in the list becomes their created time.
    ...(l.todos ?? []).map((t, n) => item('todo', { ...t, createdAt: t.createdAt ?? stamp(n) }, Math.max(ms(t.doneAt), ms(t.deletedAt)), t.deletedAt)),
    ...(l.commentSkips ?? []).map((id) => item('skip', { id: String(id) }, 0)),
  ];
}

/** Pure: the incoming items this device doesn't have, or has an older version of. */
export function newerItems<T extends ItemRow>(have: Map<string, ItemRow>, incoming: T[]): T[] {
  return incoming.filter((i) => {
    const mine = have.get(i.id);
    return !mine || ms(i.updated_at) > ms(mine.updated_at);
  });
}

/** Pure: which server rows replace the local ones. On a tie the server's wins, so all devices end up the same. */
export function serverItems(have: Map<string, ItemRow>, rows: RemoteItem[]): Item[] {
  return rows
    .filter((r) => {
      const mine = have.get(r.id);
      return !mine || ms(r.updated_at) >= ms(mine.updated_at);
    })
    .map(({ id, kind, data, updated_at, deleted_at }) => ({ id, kind, data, updated_at, deleted_at, dirty: 0 as const }));
}

/** An edit is always later than the version it was made on, even when this device's clock is behind. */
export function nextStamp(prev: string | undefined, now = Date.now()): string {
  return stamp(prev ? Math.max(now, ms(prev) + 1) : now);
}

/** Pure: the ideas (newest first) and to-dos (in the order added, with the built-in jobs) for the screens. */
export function listsFrom(items: Item[]): { ideas: Idea[]; todos: Todo[] } {
  const of = <T,>(kind: ItemKind) => items.filter((i) => i.kind === kind && !i.deleted_at).map((i) => i.data as T);
  // Removed to-dos stay in the list with their mark, or the built-in ones would come back.
  const todos = items.filter((i) => i.kind === 'todo').map((i) => i.data as Todo);
  return {
    ideas: of<Idea>('idea').sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    todos: withTodos(todos.sort((a, b) => (a.createdAt ?? OLDEST).localeCompare(b.createdAt ?? OLDEST))),
  };
}

/* ---------- sync ---------- */

export interface ItemStore {
  all(): Promise<Item[]>;
  dirty(): Promise<Item[]>;
  /** The server has these versions now. An item edited again meanwhile stays dirty. */
  sent(items: Item[]): Promise<void>;
  /** Saves the server's rows that win here; gives how many were news. */
  take(rows: RemoteItem[]): Promise<number>;
}

export interface ItemServer {
  /** Keeps each row only if it is newer than the stored one; gives how many were kept. */
  push(rows: ItemRow[]): Promise<number>;
  /** Rows taken after this server time, oldest first, at most `limit`. */
  pull(after: string, limit: number): Promise<RemoteItem[]>;
}

export const PUSH_SIZE = 200;
export const PULL_SIZE = 500;

/**
 * Pure: a full page can end in the middle of one push, whose rows all carry the same server time.
 * Leave that push for the next page, or the rest of it would be skipped. (A push is always smaller than a page.)
 */
export function wholePushes<T extends { server_updated_at: string }>(rows: T[], limit: number): T[] {
  if (rows.length < limit) return rows;
  const last = rows[rows.length - 1].server_updated_at;
  const whole = rows.filter((r) => r.server_updated_at !== last);
  return whole.length ? whole : rows;
}

/** One sync of the items. `cursor` is the last server time seen; none means this account's first time here, so send all. */
export async function syncItems(store: ItemStore, server: ItemServer, cursor?: string): Promise<{ pushed: number; pulled: number; cursor: string }> {
  let pushed = 0;
  let pulled = 0;
  const out = cursor ? await store.dirty() : await store.all();
  for (let i = 0; i < out.length; i += PUSH_SIZE) {
    const part = out.slice(i, i + PUSH_SIZE);
    pushed += await server.push(part.map(({ dirty: _, ...row }) => row));
    await store.sent(part);
  }
  let after = cursor ?? OLDEST;
  for (;;) {
    const page = await server.pull(after, PULL_SIZE);
    if (!page.length) break;
    const rows = wholePushes(page, PULL_SIZE);
    pulled += await store.take(rows);
    after = rows[rows.length - 1].server_updated_at;
    if (page.length < PULL_SIZE) break;
  }
  return { pushed, pulled, cursor: after };
}
