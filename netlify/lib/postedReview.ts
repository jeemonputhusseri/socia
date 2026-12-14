import type { SupabaseClient } from '@supabase/supabase-js';
import { PostedReview, type PostedReviewRequest, type PostedReviewResult } from '../../src/contracts';
import { geminiJson } from './gemini';
import { Ig } from './instagram';
import { loadToken } from './pull';
import { systemPrompt, writingRules } from '../functions/create';

interface LivePost {
  caption: string;
  mediaType: string;
  productType: string;
  timestamp: string;
  likes: number | null;
  comments: number | null;
  imageUrl: string | null;
}

/** The post as it is on Instagram right now: caption, type, picture and counts. */
async function livePost(ig: Ig, mediaId: string): Promise<LivePost> {
  const m = await ig.get(mediaId, { fields: 'caption,media_type,media_product_type,timestamp,thumbnail_url,media_url,like_count,comments_count' });
  return {
    caption: m.caption ?? '',
    mediaType: m.media_type ?? '',
    productType: m.media_product_type ?? '',
    timestamp: m.timestamp ?? '',
    likes: m.like_count ?? null,
    comments: m.comments_count ?? null,
    imageUrl: (m.media_type === 'VIDEO' ? m.thumbnail_url : (m.media_url ?? m.thumbnail_url)) ?? null,
  };
}

/** The cover picture as base64 for Gemini to look at (skipped when it can't be read in time). */
export async function picture(url: string | null): Promise<{ mime: string; data: string } | undefined> {
  if (!url?.startsWith('https://')) return undefined;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return undefined;
    const mime = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0];
    if (!mime.startsWith('image/')) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 4_000_000) return undefined;
    return { mime, data: buf.toString('base64') };
  } catch {
    return undefined;
  }
}

const n = (v: unknown) => (typeof v === 'number' ? v : null);

/** Pure: the review prompt for a live post. */
export function postedPrompt(r: PostedReviewRequest, live: LivePost, stats: Record<string, unknown> | null, hasPicture: boolean): string {
  const views = n(stats?.views);
  const shares = n(stats?.shares);
  const per100 = (x: number | null) => (x != null && views ? ((x / views) * 100).toFixed(1) : 'unknown');
  const kind = live.productType === 'REELS' ? 'reel' : live.mediaType === 'CAROUSEL_ALBUM' ? 'carousel' : 'photo post';
  return [
    `Review this ${kind} AS IT ACTUALLY WENT OUT on Instagram (not a plan): ${hasPicture ? 'the attached picture is its cover / first frame, ' : ''}the caption exactly as posted, and its numbers.`,
    `Planned theme: ${r.request.theme}. Posted: ${live.timestamp}.`,
    ...writingRules(r.request),
    '',
    'NUMBERS (from Instagram):',
    `- views ${views ?? 'not in yet'}${r.usual?.views ? ` (this page usually gets about ${Math.round(r.usual.views)})` : ''}`,
    `- reach ${n(stats?.reach) ?? 'unknown'}, likes ${live.likes ?? 'unknown'}, comments ${live.comments ?? 'unknown'}`,
    `- shares ${shares ?? 'unknown'} (${per100(shares)} per 100 views${r.usual?.sharesPer100 != null ? `; usual ${r.usual.sharesPer100.toFixed(1)}` : ''}), saves ${n(stats?.saves) ?? 'unknown'} (${per100(n(stats?.saves))} per 100 views)`,
    ...(n(stats?.avg_watch_ms) ? [`- average watch ${((n(stats?.avg_watch_ms) ?? 0) / 1000).toFixed(1)}s`] : []),
    ...(n(stats?.follows) != null ? [`- follows from this post ${n(stats?.follows)}`] : []),
    '',
    'Judge it against the VOICE, CRAFT and CAPTION RULES above, and:',
    hasPicture
      ? '- The cover: read the text on the picture. Does it land in one glance (size, contrast, length, placement clear of the top and bottom), and does the picture fit the words?'
      : '- (No picture could be read: judge the words only, and say so.)',
    '- The first line before "... more", the ask, the greeting and the hashtags as they appear.',
    '- What likely drove or held back the numbers. One post is one data point: say "likely", never claim certainty.',
    '',
    `CAPTION AS POSTED:\n${live.caption || '(no caption)'}`,
    '',
    'Return only JSON:',
    '{"summary":"two or three plain sentences: how it reads and how it did",',
    ' "worked":["up to 3 specific things that worked"],',
    ' "nextTime":["up to 3 specific, doable changes for the next posts"],',
    ' "captionFixes":[{"where":"caption","problem":"what is wrong","find":"exact text copied character for character from the caption","replace":"the new text"}]}',
    'captionFixes only for real problems worth editing on Instagram now (Instagram lets you edit a caption after posting); usually none.',
  ].join('\n');
}

/** Reviews a live post from what Instagram itself says: its caption, cover picture and numbers. */
export async function reviewPosted(key: string, db: SupabaseClient<any, 'socia'>, r: PostedReviewRequest, budgetMs: number): Promise<PostedReviewResult> {
  const ig = await Ig.connect((await loadToken(db)).token);
  const live = await livePost(ig, r.mediaId);
  const { data: stats } = await db.from('ig_media').select('*').eq('id', r.mediaId).maybeSingle();
  const image = await picture(live.imageUrl);
  const text = await geminiJson(key, systemPrompt(r.request), postedPrompt(r, live, stats, !!image), { temperature: 0.3, budgetMs, image });
  let parsed: PostedReview;
  try {
    parsed = PostedReview.parse(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')));
  } catch {
    throw new Error('The review came back in the wrong shape. Try again.');
  }
  return {
    ...parsed,
    captionFixes: parsed.captionFixes.filter((f) => f.find && live.caption.includes(f.find)),
    caption: live.caption,
    checkedAt: new Date().toISOString(),
  };
}
