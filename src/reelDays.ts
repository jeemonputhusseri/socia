import { upsertPost, type Post } from './db';
import type { ReelDraft } from './reelDraft';
import type { Settings } from './settings';
import { addDays } from './dates';
import { saveDraft } from './draftStore';
import { draftOn, otherPost, titleOf, type PlanDay } from './next';
import { samePlace, slotsOn } from './week';

/**
 * One place on Plan holds one post. When a reel draft from Claude and another post, or two drafts, want the same
 * day, the owner picks the one that goes out, and the others move to the next days that are open.
 */

export type Rival = { draft: ReelDraft; post?: undefined } | { post: Post; draft?: undefined };
export const idOf = (r: Rival) => (r.draft ?? r.post).id;
export const nameOf = (r: Rival): string => (r.draft ? r.draft.title : titleOf({ post: r.post } as PlanDay));

/** Everything that waits for this day. More than one: the owner has to choose. */
export function rivalsOn(day: PlanDay): Rival[] {
  const first = draftOn(day);
  if (!first) return [];
  const post = otherPost(day);
  return [first, ...(day.more ?? [])].map((draft): Rival => ({ draft })).concat(post ? [{ post }] : []);
}

const FAR = 60;
/** The first day after `after` where nothing is written yet for this kind of post. */
export function openAfter(after: string, format: Post['format'], settings: Settings, posts: Post[], drafts: ReelDraft[], taken: string[] = []): string | null {
  const reel = format === 'reel';
  for (let i = 1; i <= FAR; i++) {
    const date = addDays(after, i);
    const slot = slotsOn(date, settings).find((s) => (s.format === 'reel') === reel);
    if (!slot || taken.includes(date) || (reel && drafts.some((d) => d.day === date))) continue;
    // The reel draft of a day with one place has that place.
    if (!reel && slotsOn(date, settings).length < 2 && drafts.some((d) => d.day === date)) continue;
    if (!posts.some((p) => !p.deleted_at && p.date === date && samePlace(date, settings, p.format, format) && (p.pkg || p.status === 'ready' || p.status === 'posted'))) return date;
  }
  return null;
}

export interface Move {
  what: Rival;
  /** null: no open day. A draft then waits without a day. */
  to: string | null;
}

/** Where the others go when `keep` is the one that goes out. */
export function movesFor(keep: string, rivals: Rival[], date: string, settings: Settings, posts: Post[], drafts: ReelDraft[]): Move[] {
  const taken: string[] = [];
  return rivals
    .filter((r) => idOf(r) !== keep)
    .map((what) => {
      const to = openAfter(date, what.post?.format ?? 'reel', settings, posts, drafts, taken);
      if (to) taken.push(to);
      return { what, to };
    });
}

/** Moves one post or draft. Its words stay as they are. */
export async function moveTo({ what, to }: Move, settings: Settings): Promise<void> {
  if (what.draft) return saveDraft({ ...what.draft, day: to });
  if (!to) return;
  const slot = slotsOn(to, settings).find((s) => (s.format === 'reel') === (what.post.format === 'reel'));
  await upsertPost({ ...what.post, date: to, time: slot?.time ?? what.post.time, theme: slot?.theme ?? what.post.theme });
}
