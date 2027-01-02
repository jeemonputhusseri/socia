import type { SupabaseClient } from '@supabase/supabase-js';
import { Ig } from './instagram';
import { loadToken } from './pull';
import { draftEngage, type Learned } from './drafts';

/**
 * Another page's latest post, through Instagram's own Business Discovery API (no scraping).
 * It works only with a Facebook-login token (starting "EA") and only for business and creator
 * pages: an Instagram-login token gets "nonexisting field (business_discovery)" (tested 20 Dec 2026).
 * IG_DISCOVERY_TOKEN lets a Facebook-login token do just this while IG_TOKEN keeps doing the rest.
 */

export interface OtherPost {
  id: string;
  caption: string;
  mediaType: string;
  permalink?: string;
  timestamp: string;
  /** A picture of the post (photos and carousels; a reel's media_url is the video, so none). */
  imageUrl?: string;
}

export interface Latest {
  post: OtherPost | null;
  /** Why there's no post, in plain words. */
  note?: string;
  /** Instagram's own error (the token is never in it), for the health check. */
  detail?: string;
}

const FIELDS = 'id,caption,media_type,media_url,permalink,timestamp';

/** Pure: the newest post in a business_discovery answer. */
export function parseLatest(resp: any): OtherPost | null {
  const list: any[] = resp?.business_discovery?.media?.data ?? [];
  const m = [...list].filter((x) => x?.id && x?.timestamp).sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))[0];
  if (!m) return null;
  const type = String(m.media_type ?? '');
  return {
    id: String(m.id),
    caption: String(m.caption ?? '').slice(0, 2200),
    mediaType: type,
    permalink: typeof m.permalink === 'string' && m.permalink.startsWith('https://') ? m.permalink : undefined,
    timestamp: String(m.timestamp),
    imageUrl: type !== 'VIDEO' && typeof m.media_url === 'string' && m.media_url.startsWith('https://') ? m.media_url : undefined,
  };
}

/** Pure: Instagram's error, said plainly. */
export function discoveryNote(message: string, page: string): string {
  if (/nonexisting field \(business_discovery\)/i.test(message)) return "Reading other pages needs a Facebook-login token (IG_DISCOVERY_TOKEN). Add a screenshot or caption instead.";
  if (/\(#10\)|does not have permission/i.test(message)) return 'The reading token (IG_DISCOVERY_TOKEN) is missing a permission: it needs instagram_basic, instagram_manage_insights and pages_read_engagement.';
  if (/session has expired|error validating access token|access token.*(expired|invalid)/i.test(message))
    return 'The reading token (IG_DISCOVERY_TOKEN) has run out or was changed. Make a new one and paste it in Netlify. Screenshots still work meanwhile.';
  if (/cannot be found|invalid user id|does not exist|not.*business/i.test(message))
    return `Couldn't read @${page}: it may be a personal account, or the name is wrong. Add a screenshot instead.`;
  if (/request limit|too many/i.test(message)) return 'Instagram says too many requests just now. Try again in an hour, or add a screenshot.';
  return `Couldn't read @${page}'s latest post. Add a screenshot instead.`;
}

/** The token for reading other pages: IG_DISCOVERY_TOKEN if set, else the main one if it's a Facebook-login token. */
export function discoveryToken(main: string): string | null {
  const extra = process.env.IG_DISCOVERY_TOKEN?.trim();
  if (extra) return extra;
  return main.startsWith('EA') ? main : null;
}

export async function latestPost(main: string, page: string): Promise<Latest> {
  const token = discoveryToken(main);
  if (!token) return { post: null, note: discoveryNote('nonexisting field (business_discovery)', page) };
  try {
    const ig = await Ig.connect(token);
    const resp = await ig.get('me', { fields: `business_discovery.username(${page}){media.limit(3){${FIELDS}}}` });
    const post = parseLatest(resp);
    return post ? { post } : { post: null, note: `@${page} has no posts Socia can see.` };
  } catch (e) {
    return { post: null, note: discoveryNote((e as Error).message, page), detail: (e as Error).message.slice(0, 200) };
  }
}

/** The post's picture as a data URL for the AI, or undefined if it can't be fetched. */
export async function pictureOf(url: string | undefined): Promise<string | undefined> {
  if (!url) return undefined;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!res.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 3_000_000) return undefined;
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

export interface EngageResult {
  comment: string;
  options: string[];
  /** The post the comments were written for, when Socia read it itself. */
  post: Omit<OtherPost, 'imageUrl'> | null;
  /** What a comment says in English, by its own words, when it is in another language. */
  english?: Record<string, string>;
  captionEnglish?: string;
  note?: string;
}

/**
 * Three comments for another page. With no caption or screenshot from you, Socia first reads
 * their latest post (when the token allows) and writes for that.
 */
export async function engageFor(
  db: SupabaseClient<any, 'socia'>,
  d: { page: string; caption?: string; image?: string; voice: string; learned?: Learned[] },
  budgetMs: number,
): Promise<EngageResult> {
  let { caption, image } = d;
  let latest: Latest = { post: null };
  if (!caption?.trim() && !image) {
    const token = await loadToken(db).then((t) => t.token).catch(() => '');
    latest = await latestPost(token, d.page);
    if (latest.post) {
      caption = latest.post.caption || undefined;
      image = await pictureOf(latest.post.imageUrl);
    }
  }
  const { options, ...means } = await draftEngage(d.voice, d.page, caption, budgetMs, image, d.learned);
  const post = latest.post ? (({ imageUrl: _, ...rest }) => ({ ...rest, caption: rest.caption.slice(0, 300) }))(latest.post) : null;
  return { comment: options[0], options, post, ...means, ...(latest.note ? { note: latest.note } : {}) };
}
