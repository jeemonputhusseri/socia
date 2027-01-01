import type { Post } from './db';
import type { Settings } from './settings';
import type { ReelDraft } from './reelDraft';
import { addDays, daysBetween, mondayOf, WEEKDAYS, weekdayOf } from './dates';
import { isSet, jobClock, planKey, type PostJob } from './postJob';
import { lineOf } from './screenText';
import { draftIdOf, lengthOf } from './reelDraft';
import { buildWeek, type DayPlan } from './week';

/**
 * The one thing to do next, for the card on top of Plan. Everything here is pure: it takes what is known
 * (the days, Instagram, the comments) and gives the steps in order. The first is the card.
 */

/** A post of the plan, with the reel draft that has its day here. A day with a reel and a photo is two of these. */
export type PlanDay = DayPlan & { draft?: ReelDraft; /** Other drafts that ask for the same day. */ more?: ReelDraft[] };

/** How far a day is. null: a rest day. */
export type Stage =
  | 'write' // nothing written yet
  | 'read' // a draft to read and save
  | 'make' // the words are done: the video or picture is next
  | 'post' // all made: only posting is left
  | 'set' // goes out by itself at its time
  | 'trouble' // Socia was posting it, and it stopped or the words changed
  | 'done';

export interface Known {
  jobs: PostJob[];
  made: (of: Pick<Post, 'id' | 'pkg' | 'made'> | ReelDraft) => boolean;
}

/** From this time today is over: the next day comes first (the evening reminder comes at the same time). */
export const EVENING = '21:00';
export const AHEAD = 7;

/** Puts each reel draft on its day (on the reel of it, not on the photo after). */
export const withDrafts = (days: DayPlan[], drafts: ReelDraft[]): PlanDay[] => 
  days.map((d) => {
    const [draft, ...more] = d.second ? [] : drafts.filter((x) => x.day === d.date);
    return { ...d, draft, more };
  });
/** The draft that is the post of this day: once something went out, that is the post. */
export const draftOn = (d: PlanDay) => (d.post?.status === 'posted' ? undefined : d.draft);

/** Today and the days after it. */
export function planDays(today: string, settings: Settings, posts: Post[], drafts: ReelDraft[], ahead = AHEAD): PlanDay[] {
  const monday = mondayOf(today);
  const last = addDays(today, ahead);
  const days = [...buildWeek(monday, settings, posts), ...buildWeek(addDays(monday, 7), settings, posts)];
  return withDrafts(days.filter((d) => d.date >= today && d.date <= last), drafts);
}

export function stageOf(day: PlanDay, { jobs, made }: Known): Stage | null {
  const p = day.post;
  const job = p && jobs.find((j) => j.id === p.id);
  if (p?.status === 'posted' || job?.state === 'done') return 'done';
  if (p && job && job.state !== 'cancelled') return isSet(job) && planKey(p) === job.key ? 'set' : 'trouble';
  if (day.draft) return made(day.draft) ? 'post' : 'make';
  if (!p || p.status === 'empty' || (p.status === 'idea' && !p.pkg)) return day.slot || p?.status === 'idea' ? 'write' : null;
  if (p.status === 'idea') return 'read';
  return p.pkg && !made(p) ? 'make' : 'post';
}

export type Step = { kind: 'write' | 'read' | 'make' | 'post' | 'trouble' | 'story'; date: string; day: PlanDay } | { kind: 'comments'; date: string; waiting: number };

export interface Now extends Known {
  today: string;
  /** HH:MM in India. */
  clock: string;
  days: PlanDay[];
  /** Instagram shows a story of today. */
  storySeen: boolean;
  waiting: number;
  /** What you said "not today" to. */
  skipped: string[];
}

export function nextSteps(now: Now): Step[] {
  const { today, clock } = now;
  const out: Step[] = [];
  const evening = clock >= EVENING;
  const comments: Step[] = now.waiting > 0 && !now.skipped.includes('comments') ? [{ kind: 'comments', date: today, waiting: now.waiting }] : [];
  const [day, second] = now.days.filter((d) => d.date === today);
  /** What this post still needs today. */
  const stepsFor = (d: PlanDay): Step[] => {
    const stage = stageOf(d, now);
    if (stage === 'done') return !d.second && d.slot && !now.storySeen && !now.skipped.includes('story') ? [{ kind: 'story', date: today, day: d }] : [];
    return stage && stage !== 'set' ? [{ kind: stage, date: today, day: d }] : [];
  };
  if (day && !evening) {
    const later = second ? stepsFor(second) : [];
    // The evening photo waits behind the morning's jobs, until its time has come.
    const due = !!second && clock >= timeOf(second);
    out.push(...(due ? later : []), ...stepsFor(day), ...comments, ...(due ? [] : later));
  }
  for (const d of now.days) {
    if (d.date <= today) continue;
    const s = stageOf(d, now);
    // What is made waits for its own day: there is nothing to do for it before.
    if (s && s !== 'done' && s !== 'set' && s !== 'post') out.push({ kind: s, date: d.date, day: d });
  }
  if (evening) out.splice(1, 0, ...comments);
  return out;
}

/** The quiet line above the card: how today went. */
export function todayLine(now: Now): { text: string; good: boolean } | null {
  const [first, second] = now.days.filter((d) => d.date === now.today);
  if (!first) return null;
  if (second) {
    const [a, b] = [stageOf(first, now), stageOf(second, now)];
    // Both out, or none yet: said as for a day with one post (below).
    if (a === 'done' && b !== 'done' && first.post?.igId) {
      const out = `Your ${kindOf(first).toLowerCase()} went out at ${clockOf(first.post.time)}`;
      return { text: b === 'set' ? `${out}. The ${kindOf(second).toLowerCase()} goes out by itself at ${clockOf(timeOf(second))}` : out, good: true };
    }
  }
  const day = second && stageOf(second, now) === 'done' ? second : first;
  const stage = stageOf(day, now);
  if (!stage) return { text: 'Rest day today', good: false };
  const what = kindOf(day).toLowerCase();
  if (stage === 'done') {
    if (day.post?.status === 'posted' && !day.post.igId) return { text: 'Not seen on Instagram yet', good: false };
    if (second && stageOf(first, now) !== 'done') return { text: `Your ${what} is out. Socia saw no reel on Instagram today`, good: false };
    const storyDone = !day.slot || now.storySeen || now.skipped.includes('story');
    if (storyDone && (!now.waiting || now.skipped.includes('comments'))) return { text: 'Today is done', good: true };
    return { text: day.post?.igId ? `Your ${what} went out at ${clockOf(day.post.time)}` : `Your ${what} is on Instagram`, good: true };
  }
  if (stage === 'set') return { text: `Today’s ${what} goes out by itself at ${jobClock(now.jobs.find((j) => j.id === day.post!.id)!)}`, good: true };
  if (now.clock >= EVENING) return { text: 'Socia saw no post on Instagram today', good: false };
  return null;
}

/* ---------- the words ---------- */

const KIND = { reel: 'Reel', image: 'Photo', carousel: 'Carousel', story: 'Story' } as const;
export const kindOf = (d: PlanDay) => (draftOn(d) ? 'Reel' : KIND[d.post?.format ?? d.slot?.format ?? 'reel']);
export const timeOf = (d: PlanDay) => d.post?.time ?? d.slot?.time ?? '07:00';

/** "7:00 am" */
export function clockOf(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

export function whenOf(step: Step, today: string, clock: string): string {
  if (step.kind === 'comments' || step.kind === 'story') return 'Now';
  const time = timeOf(step.day);
  const away = daysBetween(today, step.date);
  if (away === 0) return clock < time ? `Today, ${clockOf(time)}` : 'Now';
  return `Next · ${away === 1 ? 'tomorrow' : WEEKDAYS[weekdayOf(step.date)]}, ${clockOf(time)}`;
}

/** What the day says: its line, or what it is meant to be about. */
export function titleOf(d: PlanDay): string {
  return draftOn(d)?.title ?? lineOf(d.post) ?? d.post?.idea ?? d.post?.theme ?? d.slot?.theme ?? 'Your post';
}

export function detailOf(d: PlanDay, stage: Stage | null): string {
  if (d.draft && stage !== 'done') return `Reel, ${Math.round(lengthOf(d.draft))} seconds`;
  const what = d.post?.remakeOf && kindOf(d) === 'Reel' ? 'Reel · a past winner again' : kindOf(d);
  return stage === 'write' ? `${what} · nothing written yet` : what;
}

const comments = (n: number) => (n === 1 ? '1 comment' : `${n} comments`);
/** A reel draft from Claude and something else wait for the same place: the owner chooses (reelDays.ts). */
export const crowded = (d: PlanDay): boolean => !!draftOn(d) && (!!otherPost(d) || !!d.more?.length);
/** The written post of the day, unless the draft is that post's own reel. */
export const otherPost = (d: PlanDay) => (d.post?.pkg && ![d.draft, ...(d.more ?? [])].some((x) => x?.id === draftIdOf(d.post!.id)) ? d.post : undefined);

export function buttonOf(step: Step): string {
  switch (step.kind) {
    case 'write':
      return 'Write it';
    case 'read':
      return 'Read it';
    case 'make':
      return { Reel: 'Make the video', Photo: 'Make the picture', Carousel: 'Make the pictures', Story: 'Open it' }[kindOf(step.day)];
    case 'post':
      return 'Post it';
    case 'trouble':
      return 'See what happened';
    case 'story':
      return 'Open Instagram';
    case 'comments':
      return step.waiting === 1 ? 'Answer it' : 'Answer them';
  }
}

/** The step after the card's, said in half a line. Only for today: the coming days have their own list. */
export function afterOf(step: Step | undefined, today: string): string | null {
  if (!step || step.date !== today) return null;
  if (step.kind === 'comments') return `answer ${comments(step.waiting)}`;
  return step.kind === 'story' ? 'share it to your story' : null;
}

/** Words, video, post: where the post is. */
export function trackOf(step: Step): { label: string; state: 'done' | 'now' | 'later' }[] | null {
  if (step.kind === 'comments' || step.kind === 'story' || step.kind === 'trouble') return null;
  const at = { write: 0, read: 0, make: 1, post: 2 }[step.kind];
  const second = { Reel: 'Video', Photo: 'Picture', Carousel: 'Pictures', Story: 'Picture' }[kindOf(step.day)];
  return ['Words', second, 'Post'].map((label, i) => ({ label, state: i < at ? 'done' : i === at ? 'now' : 'later' }));
}
