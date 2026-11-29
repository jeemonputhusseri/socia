import type { SupabaseClient } from '@supabase/supabase-js';
import { Ig, isPermissionError, type IgComment } from './instagram';
import { loadToken } from './pull';

/** A comment from someone else that the account hasn't replied to yet. */
export interface WaitingComment {
  id: string;
  text: string;
  username: string;
  timestamp: string;
  likeCount: number;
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
  problem?: 'needs-permission' | 'no-token' | 'error';
  message?: string;
  username?: string;
  posts: PostComments[];
  /** Over the posts checked: comments from others, and how many have a reply from you. */
  totals: { fromOthers: number; replied: number; waiting: number };
}

/** Pure: which comments still need you. Yours, ones you replied to, and skipped ones are left out. */
export function waitingFrom(comments: IgComment[], me: string, skips: Set<string>): { waiting: WaitingComment[]; fromOthers: number; replied: number } {
  const mine = (u: string) => u.toLowerCase() === me.toLowerCase();
  const others = comments.filter((c) => !mine(c.username));
  const replied = others.filter((c) => c.replies.some((r) => mine(r.username)));
  const waiting = others
    .filter((c) => !c.replies.some((r) => mine(r.username)) && !skips.has(c.id))
    .map(({ id, text, username, timestamp, likeCount }) => ({ id, text, username, timestamp, likeCount }))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp)); // oldest first: reply in order
  return { waiting, fromOthers: others.length, replied: replied.length };
}

/** Reads comments on the posts of the last `days` days (newest first, at most `maxPosts`). */
export async function loadComments(db: SupabaseClient<any, 'socia'>, skips: Set<string>, days = 14, maxPosts = 12): Promise<CommentsResult> {
  const empty: CommentsResult = { ok: false, posts: [], totals: { fromOthers: 0, replied: 0, waiting: 0 } };
  let ig: Ig;
  let username = '';
  try {
    const { token } = await loadToken(db);
    ig = await Ig.connect(token);
    username = (await ig.me()).username ?? '';
  } catch (e) {
    return { ...empty, problem: 'no-token', message: (e as Error).message };
  }

  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data: media } = await db
    .from('ig_media')
    .select('id,permalink,first_line,posted_at')
    .gte('posted_at', since)
    .order('posted_at', { ascending: false })
    .limit(maxPosts);

  const out: CommentsResult = { ok: true, username, posts: [], totals: { fromOthers: 0, replied: 0, waiting: 0 } };
  let failed = 0;
  let firstError = '';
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
    const w = waitingFrom(comments, username, skips);
    out.totals.fromOthers += w.fromOthers;
    out.totals.replied += w.replied;
    out.totals.waiting += w.waiting.length;
    if (w.waiting.length) out.posts.push({ mediaId: m.id, permalink: m.permalink, firstLine: m.first_line, postedAt: m.posted_at, waiting: w.waiting });
  }
  // Every post failed: say why, rather than a false "all caught up".
  if (failed && failed === (media ?? []).length) return { ...empty, username, problem: 'error', message: `Instagram said: ${firstError}` };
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
