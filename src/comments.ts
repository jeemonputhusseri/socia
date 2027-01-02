import { useSyncExternalStore } from 'react';
import { apiFetch, canCallServer, inBackground, NotStarted, serverError } from './api';
import { editItem } from './itemStore';
import { myChanges } from './learned';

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
  /** Your own latest replies (newest first), so new drafts don't repeat them. */
  recentReplies?: string[];
  /** Posts not checked before the time ran out. */
  unchecked?: number;
}

interface State {
  loading: boolean;
  data: CommentsResult | null;
  error: string;
  at: number;
}
/** How often comments refresh by themselves; the refresh button and pull-down refresh any time. */
export const REFRESH_MS = 30 * 60_000;
const CACHE_KEY = 'socia.comments';

/** The last list, kept on this device so opening the app or the tab shows it without asking Instagram. */
function cached(): Pick<State, 'data' | 'at'> {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Pick<State, 'data' | 'at'> | null;
    if (v?.data && typeof v.at === 'number') return v;
  } catch {
    /* no cache */
  }
  return { data: null, at: 0 };
}

let state: State = { loading: false, error: '', ...cached() };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  if ('data' in s) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ data: state.data, at: state.at }));
    } catch {
      /* storage full or blocked: the list just isn't kept */
    }
  }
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

/** Loads (or reloads) the waiting comments; skips it within `maxAgeMs` (30 minutes) unless forced. */
export async function loadComments(force = false, maxAgeMs = REFRESH_MS): Promise<void> {
  if (!canCallServer() || state.loading) return;
  if (!force && state.data && Date.now() - state.at < maxAgeMs) return;
  set({ loading: true, error: '' });
  try {
    const res = await apiFetch('/api/comments');
    // Reading comments never uses Gemini: a 502 or 504 here means Instagram answered too slowly.
    const slow = 'Instagram took too long to answer. Try again in a minute.';
    const body = await res.json().catch(() => ({ error: res.status === 502 || res.status === 504 ? slow : serverError(res.status) }));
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

/** A suggested reply, and what it says in English when it is in another language. */
export interface Suggested {
  reply: string;
  english?: string;
}

export async function draftReplies(items: { id: string; text: string; username: string; post?: string }[], voice: string, retry = true): Promise<Record<string, Suggested>> {
  try {
    return await draftOnce(items, voice);
  } catch (e) {
    // Gemini is often busy for a few seconds only: wait and try once more before showing the error.
    if (!retry || !/busy|too long/i.test((e as Error).message)) throw e;
    await new Promise((r) => setTimeout(r, 4000));
    return draftOnce(items, voice);
  }
}

async function draftOnce(items: { id: string; text: string; username: string; post?: string }[], voice: string): Promise<Record<string, Suggested>> {
  // Your latest replies go along, so the new drafts don't open or close the same way.
  const recent = (state.data?.recentReplies ?? []).map((r) => r.slice(0, 300)).slice(0, 20);
  const payload = { action: 'draft', items, voice, recent, learned: await myChanges() };
  type Answer = ({ id: string } & Suggested)[];
  const toMap = (drafts: Answer) => Object.fromEntries(drafts.map((d) => [d.id, { reply: d.reply, ...(d.english ? { english: d.english } : {}) }]));
  // In the background: the best model with full thinking, no 30-second rush.
  try {
    return await inBackground('comments-background', { payload }, (v) => toMap((v as { drafts: Answer }).drafts));
  } catch (e) {
    if (!(e instanceof NotStarted)) throw e;
  }
  const res = await apiFetch('/api/comments', { method: 'POST', body: JSON.stringify(payload) });
  const body = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
  return toMap(body.drafts as Answer);
}

/** Posts the reply on Instagram. Only ever called from your tap on Send. */
/** A warm comment for a bigger page's post; you copy it and post it yourself. */
/** Three comment options for another page's post, from its caption and/or a screenshot (data URL). */
/** The other page's post Socia read itself (Instagram's Business Discovery, Facebook-login token only). */
export interface OtherPost {
  id: string;
  caption: string;
  mediaType: string;
  permalink?: string;
  timestamp: string;
}

export interface EngageDraft {
  options: string[];
  post: OtherPost | null;
  /** Why Socia couldn't read their post, in plain words. */
  note?: string;
  /** What a comment says in English, by its own words, when it is in another language. */
  english?: Record<string, string>;
  /** The same for their caption. */
  captionEnglish?: string;
}

/** Pure: the server's answer as options, the post read and any note. */
export function readEngage(v: unknown): EngageDraft {
  const b = (v ?? {}) as { comment?: string; options?: string[]; post?: OtherPost | null; note?: string; english?: Record<string, string>; captionEnglish?: string };
  const options = b.options?.length ? b.options : b.comment ? [b.comment] : [];
  const post = b.post && typeof b.post.id === 'string' ? b.post : null;
  return {
    options,
    post,
    ...(typeof b.note === 'string' && b.note ? { note: b.note } : {}),
    ...(b.english && typeof b.english === 'object' ? { english: b.english } : {}),
    ...(typeof b.captionEnglish === 'string' && b.captionEnglish ? { captionEnglish: b.captionEnglish } : {}),
  };
}

export async function draftEngageComment(page: string, caption: string, voice: string, image?: string): Promise<EngageDraft> {
  const payload = { action: 'engage', page, caption: caption || undefined, image, voice, learned: await myChanges() };
  const pick = readEngage;
  try {
    return await inBackground('comments-background', { payload }, pick);
  } catch (e) {
    if (!(e instanceof NotStarted)) throw e;
  }
  const res = await apiFetch('/api/comments', { method: 'POST', body: JSON.stringify(payload) });
  const body = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
  return pick(body);
}

export async function sendReply(commentId: string, message: string): Promise<void> {
  const res = await apiFetch('/api/comments', { method: 'POST', body: JSON.stringify({ action: 'reply', commentId, message }) });
  const body = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
  if (state.data) set({ data: { ...state.data, totals: { ...state.data.totals, replied: state.data.totals.replied + 1 } } });
  drop(commentId);
}

/** Leaves a comment without a reply (emoji-only, spam). Synced, so other devices skip it too. */
export async function skipComment(c: WaitingComment): Promise<void> {
  const key = c.lastId ?? c.id;
  await editItem('skip', key, () => ({ id: key }));
  drop(c.id);
}

/** Pure: the posts with their first `n` comments in all, so a long list starts short. */
export function firstOnes(posts: PostComments[], n: number): PostComments[] {
  let left = n;
  return posts.flatMap((p) => {
    const waiting = p.waiting.slice(0, left);
    left -= waiting.length;
    return waiting.length ? [{ ...p, waiting }] : [];
  });
}

/** Share of comments from others that got your reply, over the posts checked (null if none). */
export function replyRate(d: CommentsResult | null): number | null {
  if (!d?.ok || !d.totals.fromOthers) return null;
  return (d.totals.replied / d.totals.fromOthers) * 100;
}
