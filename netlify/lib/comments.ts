import type { SupabaseClient } from '@supabase/supabase-js';
import { firstLineOf, Ig, isPermissionError, type IgComment } from './instagram';
import { loadToken } from './pull';

/** A conversation waiting on you: someone else wrote last. */
export interface WaitingComment {
  /** The top-level comment: replies go under it. */
  id: string;
  /** The latest message in the thread (what Skip remembers, so a new message brings it back). */
  lastId: string;
  /** The latest message: what you are answering. */
  text: string;
  username: string;
  timestamp: string;
  likeCount: number;
  /** True when they wrote back after your reply. */
  followUp: boolean;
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
  /** "needs-permission" when the token can't read comments yet. */
  problem?: 'needs-permission' | 'no-token' | 'withheld' | 'error';
  message?: string;
  username?: string;
  posts: PostComments[];
  /** Over the posts checked: comments from others, and how many have a reply from you. */
  /** waiting = new comments (what counts and pings); followUps = replies after yours (optional). */
  totals: { fromOthers: number; replied: number; waiting: number; followUps: number };
}

/**
 * Pure: which threads still need you. A thread waits when someone else wrote the latest message
 * in it (a new comment, or a reply after yours). Skipped threads stay hidden until a newer message.
 */
export function waitingFrom(comments: IgComment[], me: string, skips: Set<string>): { waiting: WaitingComment[]; fromOthers: number; replied: number } {
  const mine = (u: string) => u.toLowerCase() === me.toLowerCase();
  const others = comments.filter((c) => !mine(c.username));
  const replied = others.filter((c) => c.replies.some((r) => mine(r.username)));
  const waiting: WaitingComment[] = [];
  for (const c of comments) {
    const thread = [{ id: c.id, text: c.text, username: c.username, timestamp: c.timestamp }, ...c.replies].sort((a, b) =>
      a.timestamp.localeCompare(b.timestamp),
    );
    const last = thread[thread.length - 1];
    if (mine(last.username) || skips.has(last.id)) continue;
    const answeredBefore = thread.some((m) => mine(m.username));
    waiting.push({
      id: c.id,
      lastId: last.id,
      text: last.text,
      username: last.username,
      timestamp: last.timestamp,
      likeCount: c.likeCount,
      followUp: answeredBefore,
    });
  }
  waiting.sort((a, b) => a.timestamp.localeCompare(b.timestamp)); // oldest first: reply in order
  return { waiting, fromOthers: others.length, replied: replied.length };
}

/**
 * Reads comments on the posts of the last `days` days, listed live from Instagram (so a post made
 * after the 6am pull counts too). Posts with no comments are skipped without a call.
 */
export async function loadComments(db: SupabaseClient<any, 'socia'>, skips: Set<string>, days = 30, maxPosts = 20): Promise<CommentsResult> {
  const empty: CommentsResult = { ok: false, posts: [], totals: { fromOthers: 0, replied: 0, waiting: 0, followUps: 0 } };
  let ig: Ig;
  let username = '';
  try {
    const { token } = await loadToken(db);
    ig = await Ig.connect(token);
    username = (await ig.me()).username ?? '';
  } catch (e) {
    return { ...empty, problem: 'no-token', message: (e as Error).message };
  }

  const since = Date.now() - days * 86_400_000;
  let media: { id: string; permalink: string | null; first_line: string | null; posted_at: string; count: number }[];
  try {
    media = (await ig.media(40))
      .filter((m) => Date.parse(m.timestamp) >= since && (m.comments_count ?? 1) > 0)
      .slice(0, maxPosts)
      .map((m) => ({ id: m.id, permalink: m.permalink ?? null, first_line: firstLineOf(m.caption), posted_at: m.timestamp, count: m.comments_count ?? 0 }));
  } catch (e) {
    return { ...empty, username, problem: 'error', message: `Instagram said: ${(e as Error).message}` };
  }

  const out: CommentsResult = { ok: true, username, posts: [], totals: { fromOthers: 0, replied: 0, waiting: 0, followUps: 0 } };
  let failed = 0;
  let firstError = '';
  let onInstagram = 0;
  let readable = 0;
  for (const m of media ?? []) {
    let comments: IgComment[];
    try {
      comments = await ig.comments(m.id);
    } catch (e) {
      const msg = (e as Error).message;
      if (isPermissionError(msg)) return { ...empty, username, problem: 'needs-permission', message: msg };
      failed++;
      firstError ||= msg;
      continue; // one post failing shouldn't hide the others
    }
    onInstagram += m.count;
    readable += comments.reduce((n, c) => n + 1 + c.replies.length, 0);
    const w = waitingFrom(comments, username, skips);
    out.totals.fromOthers += w.fromOthers;
    out.totals.replied += w.replied;
    out.totals.waiting += w.waiting.filter((x) => !x.followUp).length;
    out.totals.followUps += w.waiting.filter((x) => x.followUp).length;
    if (w.waiting.length) out.posts.push({ mediaId: m.id, permalink: m.permalink, firstLine: m.first_line, postedAt: m.posted_at, waiting: w.waiting });
  }
  // Every post failed: say why, rather than a false "all caught up".
  if (failed && failed === (media ?? []).length) return { ...empty, username, problem: 'error', message: `Instagram said: ${firstError}` };
  // Instagram counts comments but shares none: the Meta app is in Development mode, where only
  // comments from people with a role on the app come through. Say so, not "all caught up".
  if (onInstagram > 0 && readable === 0) {
    return {
      ...empty,
      username,
      problem: 'withheld',
      message: `Instagram shows ${onInstagram} comment${onInstagram > 1 ? 's' : ''} on your recent posts but isn't sharing them with Socia. In your Meta developer app, switch App Mode from Development to Live.`,
    };
  }
  return out;
}

/** The skipped comment ids, from the synced Settings. */
export async function loadSkips(db: SupabaseClient<any, 'socia'>): Promise<Set<string>> {
  const { data } = await db.from('settings').select('data').limit(1).maybeSingle();
  return new Set(((data?.data as { commentSkips?: string[] } | undefined)?.commentSkips ?? []).map(String));
}

/** Posts a reply as the account. */
export async function postReply(db: SupabaseClient<any, 'socia'>, commentId: string, message: string): Promise<string> {
  const { token } = await loadToken(db);
  const ig = await Ig.connect(token);
  return ig.reply(commentId, message);
}
