import type { AskKey, Format } from './brief';
import type { CreateResponse } from './contracts';
import type { LineType } from './creative';
import type { Post } from './db';
import type { Settings } from './settings';
import { bestOf, samePlace } from './week';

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
  /** Only in work from before Create saved what it wrote by itself: a post that is on no day yet. */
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
 * Pure: the saved post that opens as its own page on a day: its draft, or the Ready one. On a day with a reel and
 * a photo, the one asked for. Not while Create still holds changes to it that were never saved: those open there.
 */
export function postToOpen(posts: Post[], works: Work[], settings: Settings, date: string, kind: Format = 'reel'): Post | undefined {
  const list = posts.filter((p) => !p.deleted_at && p.date === date && samePlace(date, settings, p.format, kind) && (p.status === 'idea' || p.status === 'ready') && p.pkg);
  const post = bestOf(list);
  return post && !leftInCreate(posts, works, post) ? post : undefined;
}
export const leftInCreate = (posts: Post[], works: Work[], post: Post): boolean => !!workFor(works, posts, { date: post.date, story: false, opens: post })?.pkg;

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
