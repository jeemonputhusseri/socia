import type { CreateResponse } from './contracts';

/**
 * A photo or carousel you told Socia to post (BACKLOG.md, 2). Only your tap makes one: now, or at 7:00 in
 * the morning or evening of the post's own day. The server keeps it, so your phone can be off then.
 */
export type JobState =
  | 'waiting' // set for 7:00, or just made
  | 'preparing' // Instagram is fetching the pictures
  | 'prepared' // everything is at Instagram; waits for 7:00
  | 'publishing' // sent: from here only the same Instagram draft is ever tried again
  | 'done'
  | 'failed' // surely not posted
  | 'unsure' // Instagram gave no clear answer: look there first
  | 'cancelled';

export interface PostJob {
  /** The planned post's id. */
  id: string;
  kind: 'image' | 'carousel';
  date: string;
  caption: string;
  /** Made with AI: Instagram's own label goes on it. */
  ai: boolean;
  photos: string[];
  /** When it may go out (ISO); null for straight away. */
  at: string | null;
  /** The plan's words when you tapped (planKey): if they change, it does not go out by itself. */
  key: string;
  state: JobState;
  setAt: string;
  /** Someone is working on it until then (ISO), so two never do at once. */
  lock?: string;
  /** Instagram's drafts: one for each slide, and the post itself. */
  slides?: string[];
  draft?: string;
  /** How often it was sent, and when last. */
  sends?: number;
  sentAt?: string;
  /** Times in a row that Instagram could not be reached. */
  misses?: number;
  igId?: string;
  permalink?: string;
  postedAt?: string;
  error?: string;
}

export const isOver = (j: PostJob) => ['done', 'failed', 'unsure', 'cancelled'].includes(j.state);
/** Set for its time, and still going to happen. */
export const isSet = (j: PostJob | undefined): boolean => !!j?.at && !isOver(j);

/** The two times Socia can post by itself (post-at-seven.ts runs around both): the morning, and the evening photo. */
export const POST_TIMES = ['07:00', '19:00'] as const;
export type PostTime = (typeof POST_TIMES)[number];
/** Which of the two fits a planned time. */
export const postTimeFor = (planned: string): PostTime => (planned < '12:00' ? '07:00' : '19:00');
/** That time in India on a day, as the server's time. */
export const sevenOn = (date: string, time: PostTime = '07:00') => new Date(`${date}T${time}:00+05:30`).toISOString();
/** Pure: that time on that day is still far enough ahead to be set. */
export const canWait = (date: string, now = Date.now(), time: PostTime = '07:00') => Date.parse(sevenOn(date, time)) - now > 2 * 60_000;
/** "7:00 am" or "7:00 pm": when a job goes out. */
export const jobClock = (j: Pick<PostJob, 'at' | 'date'>) => (j.at === sevenOn(j.date, '19:00') ? '7:00 pm' : '7:00 am');

/** Pure: the words that go out, from the picture and the caption. A change after your tap shows as another key. */
export function planKey(post: { caption?: string; pkg?: CreateResponse }): string {
  const { pkg } = post;
  const on = pkg?.kind === 'image' ? [pkg.textOnImage] : pkg?.kind === 'carousel' ? pkg.slides.map((s) => s.text) : [];
  return JSON.stringify([(post.caption ?? '').trim(), ...on.map((t) => t.trim())]);
}

/** Pure: Instagram's limits on a caption, in plain words; null when it is fine. */
export function captionProblem(caption: string): string | null {
  if (!caption.trim()) return 'The caption is empty.';
  if ([...caption].length > 2200) return 'The caption is longer than Instagram allows (2,200 letters).';
  if ((caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 30) return 'Instagram allows 30 hashtags at most.';
  if ((caption.match(/@[\w.]+/g) ?? []).length > 20) return 'Instagram allows 20 @ names at most.';
  return null;
}
