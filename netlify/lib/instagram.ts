/**
 * Instagram client, ported from ~/.claude/instagram/ig_insights.py.
 * Uses the Instagram API with Instagram Login (graph.instagram.com); a Facebook-login
 * token (starting "EA") goes through graph.facebook.com and the Page's linked account.
 * It reads, answers comments, and posts what you told Socia to post (postingReal.ts). It cannot delete,
 * like, follow or message.
 */

const IG_API = 'https://graph.instagram.com/v23.0';
const FB_API = 'https://graph.facebook.com/v23.0';
/** Posting goes by the version Meta documents it for (the AI label came in June 2026). */
const POST_VERSION = 'v27.0';

// Metrics differ by post type; asking for one that doesn't apply fails the whole call,
// so each type has its own list, with a one-at-a-time fallback if a call is rejected.
const REEL_METRICS = ['reach', 'views', 'saved', 'shares', 'likes', 'comments'];
const FEED_METRICS = ['reach', 'views', 'saved', 'shares', 'likes', 'comments'];

export class IgError extends Error {
  /** `unsure`: no clear answer came (the network, or Instagram itself failing), so it may have worked. */
  constructor(
    message: string,
    readonly unsure = false,
  ) {
    super(message);
  }
}

export interface IgMedia {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  timestamp: string;
  permalink?: string;
  like_count?: number;
  comments_count?: number;
}

export interface IgComment {
  id: string;
  text: string;
  username: string;
  timestamp: string;
  likeCount: number;
  replies: { id: string; text: string; username: string; timestamp: string }[];
  /** Set when Instagram lists a reply as if it were a top-level comment. */
  parentId?: string;
}

/**
 * Instagram sometimes lists a reply (often one to your reply) as its own top-level comment, with a
 * parent_id. Move each such entry into the thread it belongs to. Pure.
 */
export function foldReplies(list: IgComment[]): IgComment[] {
  const threads = list.filter((c) => !c.parentId);
  const orphans: IgComment[] = [];
  for (const c of list.filter((x) => x.parentId)) {
    const home = threads.find((t) => t.id === c.parentId || t.replies.some((r) => r.id === c.parentId));
    if (!home) {
      orphans.push(c);
      continue;
    }
    const known = home.replies.find((r) => r.id === c.id);
    // The copy inside the thread often has no name while the top-level copy does (your own replies
    // always come named): fill the gaps, or your reply looks like someone else's and the thread waits.
    if (known) {
      known.username ||= c.username;
      known.text ||= c.text;
      known.timestamp ||= c.timestamp;
    } else home.replies.push({ id: c.id, text: c.text, username: c.username, timestamp: c.timestamp });
  }
  return [...threads, ...orphans];
}

/** Instagram's way of saying the token lacks a permission. */
export const isPermissionError = (msg: string) => /permission|\(#10\)|\(#200\)|not authorized|scope|capability/i.test(msg);

export interface IgInsights {
  views?: number;
  reach?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  /** Reels: average watch time in milliseconds (Instagram's strongest ranking signal). */
  avg_watch_ms?: number;
  follows?: number;
  profile_visits?: number;
}

/** A story's numbers. Instagram only gives them while the story is live (24 hours). */
export interface IgStoryInsights {
  views?: number;
  reach?: number;
  replies?: number;
  shares?: number;
  follows?: number;
  profile_visits?: number;
  taps_forward?: number;
  taps_back?: number;
  exits?: number;
  swipes_forward?: number;
}

/** Instagram's navigation actions, as Socia names them. */
const NAV: Record<string, keyof IgStoryInsights> = { tap_forward: 'taps_forward', tap_back: 'taps_back', tap_exit: 'exits', swipe_forward: 'swipes_forward' };

/** Pure: the per-action counts from a navigation answer broken down by story_navigation_action_type. */
export function parseNavigation(resp: any): Partial<IgStoryInsights> {
  const out: Partial<IgStoryInsights> = {};
  for (const item of resp?.data ?? []) {
    for (const b of item.total_value?.breakdowns ?? []) {
      for (const r of b.results ?? []) {
        const key = NAV[String(r.dimension_values?.[0] ?? '').toLowerCase()];
        if (key && typeof r.value === 'number') out[key] = r.value;
      }
    }
  }
  return out;
}

/**
 * Pure: an account answer broken down by follow_type, as { FOLLOWER: n, NON_FOLLOWER: n }.
 * For follows_and_unfollows, FOLLOWER counts who followed and NON_FOLLOWER who left (checked
 * 19 Dec 2026 against the daily new-follower count: 321 vs 335 over four weeks).
 */
export function parseSplit(resp: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of resp?.data ?? []) {
    for (const b of item.total_value?.breakdowns ?? []) {
      for (const r of b.results ?? []) {
        const key = String(r.dimension_values?.[0] ?? '');
        if (key && typeof r.value === 'number') out[key] = r.value;
      }
    }
  }
  return out;
}

export class Ig {
  private constructor(
    private token: string,
    private base: string,
    private meId: string,
  ) {}

  static async connect(token: string): Promise<Ig> {
    if (!token.startsWith('EA')) return new Ig(token, IG_API, 'me');
    const fb = new Ig(token, FB_API, 'me');
    const pages = await fb.get('me/accounts', { fields: 'name,instagram_business_account' });
    const linked = (pages.data ?? []).find((p: any) => p.instagram_business_account)?.instagram_business_account?.id;
    if (!linked) throw new IgError("This Facebook-login token can't see an Instagram account linked to one of your Pages.");
    return new Ig(token, FB_API, linked);
  }

  /** Only Instagram-login tokens can be renewed by the server. */
  get canRefresh(): boolean {
    return this.base === IG_API;
  }

  get(path: string, params: Record<string, string | number> = {}): Promise<any> {
    return this.request('GET', path, params);
  }

  /** A POST for posting: its words go in the body, where a long caption fits. */
  async post(path: string, params: Record<string, string>, timeoutMs = 12_000): Promise<any> {
    let res: Response;
    try {
      res = await fetch(`${this.base.replace(/v[\d.]+$/, POST_VERSION)}/${path}`, {
        method: 'POST',
        body: new URLSearchParams({ ...params, access_token: this.token }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      throw new IgError(`Network error reaching Instagram: ${(e as Error).message}`, true);
    }
    return this.answer(res);
  }

  private async answer(res: Response): Promise<any> {
    const body = await res.json().catch(() => null);
    if (res.ok && body && !body.error) return body;
    const msg = String(body?.error?.error_user_msg ?? body?.error?.message ?? `Instagram returned ${res.status}`);
    throw new IgError(msg.split(this.token).join('<token>'), !body?.error || res.status >= 500 || body.error.is_transient === true);
  }

  async request(method: 'GET' | 'POST', path: string, params: Record<string, string | number> = {}): Promise<any> {
    const url = path.startsWith('http')
      ? path
      : `${this.base}/${path.replace(/^me(?=\/|$)/, this.meId)}?${new URLSearchParams({
          ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
          access_token: this.token,
        })}`;
    let res: Response;
    try {
      res = await fetch(url, { method, signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      throw new IgError(`Network error reaching Instagram: ${(e as Error).message}`, true);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) {
      const msg = String(body.error?.message ?? `Instagram returned ${res.status}`);
      throw new IgError(msg.split(this.token).join('<token>'), res.status >= 500 || body.error?.is_transient === true);
    }
    return body;
  }

  /** Name look-ups left for this load: Instagram hides most commenters' names, and asking for each one ran into its request limit. */
  private lookups = 20;

  /**
   * Top-level comments on a post, each with its replies (needs instagram_business_manage_comments).
   * Instagram lists every reply twice, inside its thread (usually nameless) and as its own entry
   * with a parent_id (your own always named), so one call per post is enough to tell whose turn it
   * is. Measured 17 Dec 2026: the old way made about three calls per comment, hit "Application
   * request limit reached", and your replies came back nameless, so answered comments looked new.
   */
  async comments(mediaId: string): Promise<IgComment[]> {
    const base = 'id,text,username,timestamp,like_count,replies{id,text,username,timestamp}';
    let withParents = true;
    let body = await this.get(`${mediaId}/comments`, { fields: `${base},parent_id`, limit: 50 }).catch(() => {
      withParents = false;
      return this.get(`${mediaId}/comments`, { fields: base, limit: 50 });
    });
    const raw: any[] = [...(body.data ?? [])];
    // A busy post: a couple more pages at most.
    for (let page = 0; page < 2 && body.paging?.next; page++) {
      body = await this.get(body.paging.next).catch(() => ({}));
      raw.push(...(body.data ?? []));
    }
    const out: IgComment[] = raw.map((c: any) => ({
      id: c.id,
      text: c.text ?? '',
      username: c.username ?? '',
      timestamp: c.timestamp,
      likeCount: c.like_count ?? 0,
      replies: (c.replies?.data ?? []).map((r: any) => ({ id: r.id, text: r.text ?? '', username: r.username ?? '', timestamp: r.timestamp ?? c.timestamp })),
      parentId: c.parent_id || undefined,
    }));
    if (!withParents) {
      // Without parent ids, the old way: ask each nameless entry who wrote it and what it answers.
      await Promise.all(
        out
          .filter((c) => !c.username)
          .map(async (c) => {
            const one = (await this.get(c.id, { fields: 'username,from,parent_id' }).catch(() => ({}))) as { username?: string; from?: { username?: string }; parent_id?: string };
            c.username = one.username || one.from?.username || '';
            c.parentId ||= one.parent_id || undefined;
          }),
      );
    }
    const threads = foldReplies(out);
    if (!withParents) {
      await Promise.all(
        threads
          .filter((c) => c.replies.some((r) => !r.username))
          .map(async (c) => {
            try {
              c.replies = await this.replies(c.id);
            } catch {
              /* keep what we have */
            }
          }),
      );
    }
    // Names only for display, and only a few: a new comment nobody has answered yet.
    await Promise.all(
      threads
        .filter((c) => !c.username && !c.replies.length)
        .slice(0, Math.max(0, this.lookups))
        .map(async (c) => {
          this.lookups--;
          const one = (await this.get(c.id, { fields: 'username,from' }).catch(() => ({}))) as { username?: string; from?: { username?: string } };
          c.username = one.username || one.from?.username || '';
        }),
    );
    return threads;
  }

  /** The replies under one comment, each with its author's username. */
  async replies(commentId: string): Promise<IgComment['replies']> {
    const body = await this.get(`${commentId}/replies`, { fields: 'id,text,username,timestamp,from', limit: 50 });
    const list: IgComment['replies'] = (body.data ?? []).map((r: any) => ({
      id: r.id,
      text: r.text ?? '',
      username: r.username ?? r.from?.username ?? '',
      timestamp: r.timestamp ?? '',
    }));
    // Still nameless: ask for each reply on its own.
    await Promise.all(
      list
        .filter((r) => !r.username || !r.timestamp)
        .map(async (r) => {
          const one = await this.get(r.id, { fields: 'username,timestamp,from' }).catch(() => ({}) as any);
          r.username ||= one.username ?? one.from?.username ?? '';
          r.timestamp ||= one.timestamp ?? '';
        }),
    );
    return list;
  }

  /** Posts a reply under a comment, as the account. Returns the new reply's id. */
  async reply(commentId: string, message: string): Promise<string> {
    const body = await this.request('POST', `${commentId}/replies`, { message });
    return body.id;
  }

  /** An account total between two times (unix seconds), split by follow_type: { FOLLOWER, NON_FOLLOWER }. */
  async accountSplit(metric: string, since: number, until: number): Promise<Record<string, number>> {
    return parseSplit(await this.get('me/insights', { metric, period: 'day', metric_type: 'total_value', breakdown: 'follow_type', since, until }));
  }

  me(): Promise<{ username?: string; followers_count?: number; media_count?: number }> {
    return this.get('me', { fields: 'username,followers_count,media_count' });
  }

  /**
   * Picture addresses for the newest posts: the cover for reels, the photo (or first slide) for the
   * rest. Instagram's addresses expire after a few days, so the app asks again every 12 hours.
   */
  async thumbs(limit: number): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    let page = await this.get('me/media', { fields: 'id,media_type,thumbnail_url,media_url', limit: Math.min(limit, 50) });
    for (;;) {
      for (const m of page.data ?? []) {
        const url = m.media_type === 'VIDEO' ? m.thumbnail_url : (m.media_url ?? m.thumbnail_url);
        if (typeof url === 'string' && url.startsWith('https://')) out[m.id] = url;
      }
      const next = page.paging?.next;
      if (Object.keys(out).length >= limit || !next) break;
      page = await this.get(next);
    }
    return out;
  }

  /** Stories live right now (the last 24 hours). Older ones are gone from the API. */
  async stories(): Promise<IgMedia[]> {
    const page = await this.get('me/stories', { fields: 'id,caption,media_type,media_product_type,timestamp,permalink', limit: 50 });
    return ((page.data ?? []) as IgMedia[]).map((m) => ({ ...m, media_product_type: 'STORY' }));
  }

  /** A live story's numbers, including taps forward and back, exits and replies. */
  async storyInsights(id: string): Promise<IgStoryInsights> {
    const raw: Record<string, number> = {};
    const parse = (resp: any) => {
      for (const item of resp.data ?? []) {
        const v = item.values?.[0]?.value ?? item.total_value?.value;
        if (typeof v === 'number') raw[item.name] = v;
      }
    };
    const metrics = ['reach', 'views', 'replies', 'shares', 'follows', 'profile_visits'];
    try {
      parse(await this.get(`${id}/insights`, { metric: metrics.join(',') }));
    } catch {
      for (const metric of metrics) {
        try {
          parse(await this.get(`${id}/insights`, { metric }));
        } catch {
          /* not available for this story */
        }
      }
    }
    let nav: Partial<IgStoryInsights> = {};
    try {
      nav = parseNavigation(await this.get(`${id}/insights`, { metric: 'navigation', breakdown: 'story_navigation_action_type', metric_type: 'total_value' }));
    } catch {
      /* navigation isn't reported for this story */
    }
    return { views: raw.views, reach: raw.reach, replies: raw.replies, shares: raw.shares, follows: raw.follows, profile_visits: raw.profile_visits, ...nav };
  }

  /** Newest first, up to `limit` posts (stories are not listed by this endpoint). */
  async media(limit: number): Promise<IgMedia[]> {
    const out: IgMedia[] = [];
    let page = await this.get('me/media', {
      fields: 'id,caption,media_type,media_product_type,timestamp,permalink,like_count,comments_count',
      limit: Math.min(limit, 50),
    });
    for (;;) {
      out.push(...(page.data ?? []));
      const next = page.paging?.next;
      if (out.length >= limit || !next) break;
      page = await this.get(next);
    }
    return out.slice(0, limit);
  }

  async insights(m: IgMedia): Promise<IgInsights> {
    const metrics = m.media_product_type === 'REELS' ? REEL_METRICS : FEED_METRICS;
    const parse = (resp: any) => {
      const out: Record<string, number> = {};
      for (const item of resp.data ?? []) {
        const v = item.values?.[0]?.value ?? item.total_value?.value;
        if (typeof v === 'number') out[item.name] = v;
      }
      return out;
    };
    let raw: Record<string, number>;
    try {
      raw = parse(await this.get(`${m.id}/insights`, { metric: metrics.join(',') }));
    } catch {
      raw = {};
      for (const metric of metrics) {
        try {
          Object.assign(raw, parse(await this.get(`${m.id}/insights`, { metric })));
        } catch {
          /* this metric doesn't apply to this post */
        }
      }
    }
    // Extra numbers, each asked for on its own: not every post type has them, and one unknown
    // metric would fail the whole request.
    const extras = [...(m.media_product_type === 'REELS' ? ['ig_reels_avg_watch_time'] : []), 'follows', 'profile_visits'];
    for (const metric of extras) {
      try {
        Object.assign(raw, parse(await this.get(`${m.id}/insights`, { metric })));
      } catch {
        /* not available for this post */
      }
    }
    return {
      views: raw.views,
      reach: raw.reach,
      likes: raw.likes ?? m.like_count,
      comments: raw.comments ?? m.comments_count,
      shares: raw.shares,
      saves: raw.saved,
      avg_watch_ms: raw.ig_reels_avg_watch_time,
      follows: raw.follows,
      profile_visits: raw.profile_visits,
    };
  }
}

/** Extends an Instagram-login token by about 60 days. It must be at least 24 hours old. */
export async function refreshToken(token: string): Promise<{ token: string; expiresInSec: number }> {
  const url = `https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new IgError(String(body.error?.message ?? `Token refresh failed (${res.status})`).split(token).join('<token>'));
  }
  return { token: body.access_token, expiresInSec: Number(body.expires_in ?? 0) };
}

/** The caption's first non-empty line, as the app stores it. */
export function firstLineOf(caption: string | undefined): string | null {
  const line = (caption ?? '').split('\n').map((l) => l.trim()).find(Boolean);
  return line ? line.slice(0, 200) : null;
}
