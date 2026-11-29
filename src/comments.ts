import { useSyncExternalStore } from 'react';
import { authHeaders, canCallServer, serverError } from './api';
import { getSettings, saveSettings } from './db';

/** Comments waiting for a reply: fetched from /api/comments, shared by Plan and the Comments screen. */

export interface WaitingComment {
  /** The top-level comment: replies go under it. */
  id: string;
  /** The latest message in the thread; Skip remembers this one. */
  lastId?: string;
  text: string;
  username: string;
  timestamp: string;
  likeCount: number;
  /** They wrote back after your reply. */
  followUp?: boolean;
}
export interface PostComments {
  mediaId: string;
  permalink: string | null;
  firstLine: string | null;
  postedAt: string;
  waiting: WaitingComment[];
}
export interface CommentsResult {
  ok: boolean;
  problem?: 'needs-permission' | 'no-token' | 'withheld' | 'error';
  message?: string;
  username?: string;
  posts: PostComments[];
  /** waiting = new comments; followUps = people who wrote back after your reply (optional). */
  totals: { fromOthers: number; replied: number; waiting: number; followUps?: number };
}

interface State {
  loading: boolean;
  data: CommentsResult | null;
  error: string;
  at: number;
}
let state: State = { loading: false, data: null, error: '', at: 0 };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

export function useComments(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** Loads (or reloads) the waiting comments; skips a reload within `maxAgeMs` unless forced. */
export async function loadComments(force = false, maxAgeMs = 5 * 60_000): Promise<void> {
  if (!canCallServer() || state.loading) return;
  if (!force && state.data && Date.now() - state.at < maxAgeMs) return;
  set({ loading: true, error: '' });
  try {
    const res = await fetch('/api/comments', { headers: authHeaders() });
    const body = await res.json().catch(() => ({ error: serverError(res.status) }));
    if (!res.ok && !('posts' in body)) throw new Error(body.error ?? `Server returned ${res.status}`);
    set({ data: body as CommentsResult, at: Date.now() });
  } catch (e) {
    set({ error: (e as Error).message });
  } finally {
    set({ loading: false });
  }
}

/** Drops a comment from the local list (after a reply or a skip). */
function drop(id: string) {
  if (!state.data) return;
  const posts = state.data.posts.map((p) => ({ ...p, waiting: p.waiting.filter((c) => c.id !== id) })).filter((p) => p.waiting.length);
  const all = posts.flatMap((p) => p.waiting);
  const waiting = all.filter((c) => !c.followUp).length;
  set({ data: { ...state.data, posts, totals: { ...state.data.totals, waiting, followUps: all.length - waiting } } });
}

export async function draftReplies(items: { id: string; text: string; username: string; post?: string }[], voice: string, retry = true): Promise<Record<string, string>> {
  try {
    return await draftOnce(items, voice);
  } catch (e) {
    // Gemini is often busy for a few seconds only: wait and try once more before showing the error.
    if (!retry || !/busy|too long/i.test((e as Error).message)) throw e;
    await new Promise((r) => setTimeout(r, 4000));
    return draftOnce(items, voice);
  }
}

async function draftOnce(items: { id: string; text: string; username: string; post?: string }[], voice: string): Promise<Record<string, string>> {
  const res = await fetch('/api/comments', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ action: 'draft', items, voice }) });
  const body = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
  return Object.fromEntries((body.drafts as { id: string; reply: string }[]).map((d) => [d.id, d.reply]));
}

/** Posts the reply on Instagram. Only ever called from your tap on Send. */
export async function sendReply(commentId: string, message: string): Promise<void> {
  const res = await fetch('/api/comments', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ action: 'reply', commentId, message }) });
  const body = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
  if (state.data) set({ data: { ...state.data, totals: { ...state.data.totals, replied: state.data.totals.replied + 1 } } });
  drop(commentId);
}

/** Leaves a comment without a reply (emoji-only, spam). Synced, so other devices skip it too. */
export async function skipComment(c: WaitingComment): Promise<void> {
  const key = c.lastId ?? c.id;
  const s = await getSettings();
  await saveSettings({ ...s, commentSkips: [...(s.commentSkips ?? []).filter((x) => x !== key), key].slice(-500) });
  drop(c.id);
}

/** Share of comments from others that got your reply, over the posts checked (null if none). */
export function replyRate(d: CommentsResult | null): number | null {
  if (!d?.ok || !d.totals.fromOthers) return null;
  return (d.totals.replied / d.totals.fromOthers) * 100;
}
