import type { AskKey, Format } from './brief';
import type { CreateResponse } from './contracts';
import type { LineType } from './creative';
import type { Post } from './db';

/** What is open in Create and not saved to Plan yet, kept on this device (the phone may close Socia any time). */
export interface Work {
  id: string;
  /** When it was last changed (ms). */
  at: number;
  date: string;
  format: Format;
  mode: 'socia' | 'quote';
  idea: string;
  quote: string;
  quoteBy: string;
  lineType: LineType | null;
  fromIdea: string | null;
  remakeOf: string;
  pkg: CreateResponse | null;
  caption: string;
  draftAsk: AskKey | null;
  /** The saved post it changes, and how that looked when it was opened. */
  openedId: string | null;
  base: string;
}

const KEY = 'socia.create';
const MOST = 8;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** How a saved post reads now. If it changes elsewhere (Replan, the other device), the saved one wins. */
export const baseOf = (post: Post | undefined): string => (post ? JSON.stringify([post.pkg ?? null, post.caption ?? '']) : '');

/** Everything kept, newest first; days that have passed are left out. */
export function readWorks(today: string, store: Store = localStorage): Work[] {
  try {
    const list = JSON.parse(store.getItem(KEY) ?? '[]') as Work[];
    return Array.isArray(list) ? list.filter((w) => w?.id && w.date >= today).sort((a, b) => b.at - a.at) : [];
  } catch {
    return [];
  }
}

function write(list: Work[], store: Store) {
  try {
    store.setItem(KEY, JSON.stringify(list.slice(0, MOST)));
  } catch {
    /* no room: it still works while the screen is open */
  }
}

/** Keeps it, or lets go of it when nothing is written in it. */
export function keepWork(work: Work, today: string, store: Store = localStorage): void {
  const rest = readWorks(today, store).filter((w) => w.id !== work.id);
  write(work.pkg || work.idea.trim() || work.quote.trim() ? [work, ...rest] : rest, store);
}

export function dropWork(id: string, today: string, store: Store = localStorage): void {
  write(readWorks(today, store).filter((w) => w.id !== id), store);
}

/**
 * Pure: the work to bring back. For a day (and its saved post, if one opens) only what belongs to it (`fits`:
 * on a day with a reel and a photo, only the one asked for);
 * without a day, the last thing you were writing. Never over a post that went out or was changed since.
 */
export function workFor(works: Work[], posts: Post[], day?: { date: string; story: boolean; opens?: Post; fits?: (format: Format) => boolean }): Work | undefined {
  return works.find((w) => {
    if (w.openedId) {
      const post = posts.find((p) => p.id === w.openedId && !p.deleted_at);
      if (!post || post.status === 'posted' || baseOf(post) !== w.base) return false;
    }
    if (!day) return true;
    return w.date === day.date && (w.format === 'story') === day.story && (day.fits?.(w.format) ?? true) && (day.opens ? w.openedId === day.opens.id : !w.openedId);
  });
}
