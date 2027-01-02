import { db } from './db';
import { editItem } from './itemStore';

/**
 * What you changed in a suggested comment before you sent it. The latest ones go along with the next
 * request, so Socia writes more like you each time (asked for on 2 Jan 2027).
 */
export interface Learned {
  /** What the comment answered. */
  to: string;
  /** Socia's suggestion. */
  was: string;
  /** What you sent instead. */
  now: string;
}
export interface LearnedItem extends Learned {
  id: string;
  at: string;
}

/** How many of your changes go along with a request. */
export const MOST_LEARNED = 8;

const even = (s: string) => s.replace(/\s+/g, ' ').trim();
/** People's @names are never kept. */
const nameless = (s: string) => even(s.replace(/@[\w.]+/g, ''));

/** Pure: the change worth remembering, or null when it was sent as suggested. */
export function changeOf(to: string, was: string | undefined, now: string): Learned | null {
  const a = nameless(was ?? '');
  const b = nameless(now);
  if (!a || !b || a === b) return null;
  return { to: nameless(to).slice(0, 300), was: a.slice(0, 600), now: b.slice(0, 600) };
}

/** Pure: the newest changes first, as the server wants them. */
export function latestLearned(items: LearnedItem[], most = MOST_LEARNED): Learned[] {
  return [...items]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, most)
    .map(({ to, was, now }) => ({ to, was, now }));
}

/** Remembers a change, on all your devices. Saving it must never stop a comment from going out. */
export async function learn(id: string, to: string, was: string | undefined, now: string): Promise<void> {
  const change = changeOf(to, was, now);
  if (!change) return;
  await editItem<LearnedItem>('learned', id, () => ({ id, ...change, at: new Date().toISOString() })).catch(() => {});
}

/** Your latest changes, for the next request. */
export async function myChanges(): Promise<Learned[]> {
  try {
    const rows = await db.items.filter((i) => i.kind === 'learned' && !i.deleted_at).toArray();
    return latestLearned(rows.map((i) => i.data as LearnedItem));
  } catch {
    return [];
  }
}
