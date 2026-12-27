import { useSyncExternalStore } from 'react';
import { createPackage } from './api';
import { buildRequest, isRemakeTheme, planSlot, type AskKey, type Format } from './brief';
import { captionOpenOf } from './creative';
import { festivalOn } from './festivals';
import { composeCaption } from './check';
import { newId, upsertPost, type Post } from './db';
import { shortLabel, yearOf } from './dates';
import { SECOND_REMAKE_DAY, type Settings } from './settings';
import type { DayPlan } from './week';
import { markUsed } from './ideas';

/** "Plan my week": fill every open slot of a week with a draft package, one Gemini call at a time. */

export interface BatchJob {
  date: string;
  format: Format;
  ask?: AskKey;
  idea?: string;
  /** Reuse this post's id, so an Idea or an old empty row is filled rather than duplicated. */
  existingId?: string;
  /** A remake-bank line for remake slots: post it as a Trial reel. */
  remakeOf?: string;
  /** The idea-bank idea this draft is written from (marked used once it is saved). */
  ideaId?: string;
}

const stickerName = { poll: 'Poll', addyours: 'Add Yours', question: 'Question box' } as const;

/**
 * The jobs for one week: a reel for every reel slot from today on that has no package yet,
 * and the sticker story frame for each sticker day. Asks alternate, starting with `firstAsk`.
 * Image Thursdays get an image draft and the monthly carousel day a carousel (always a Save ask).
 * A draft written for another format (a reel draft on what is now the carousel day) is rewritten.
 * Remake slots take the next unused remake-bank lines (`remakes`, in order); festival days get
 * a festival greeting idea.
 */
export function batchJobs(
  week: DayPlan[],
  today: string,
  firstAsk: AskKey,
  fixedAsk = false,
  remakes: string[] = [],
  /** Unused idea-bank ideas, oldest first; up to `maxIdeas` go to slots with no idea of their own. */
  ideas: { id: string; text: string }[] = [],
  maxIdeas = 3,
  /** Replan: true rewrites drafts not Ready yet; 'ready' also rewrites Ready posts not posted. Posted ones never. */
  redo: boolean | 'ready' = false,
): BatchJob[] {
  const jobs: BatchJob[] = [];
  const queue = [...remakes];
  const ideaQueue = ideas.slice(0, maxIdeas);
  let ask = firstAsk;
  for (const day of week) {
    if (day.date < today || !day.slot) continue;
    const p = day.post;
    const wrongFormat = !!p && p.status === 'idea' && !!p.pkg && p.format !== 'story' && p.format !== day.slot.format;
    const draft = !!redo && !!p && ((p.status === 'idea' && !!p.pkg) || (redo === 'ready' && p.status === 'ready' && !p.igId));
    if (!p || p.status === 'empty' || (p.status === 'idea' && !p.pkg) || wrongFormat || draft) {
      const fest = festivalOn(day.date);
      // A replanned remake keeps its line (the bank skips lines a draft already uses).
      // Sunday is a second remake day unless you gave it a line of your own.
      const remakeDay = day.slot.format === 'reel' && !fest && (isRemakeTheme(day.slot.theme) || (day.weekday === SECOND_REMAKE_DAY && !p?.idea));
      const remakeOf = remakeDay ? (draft && p?.remakeOf ? p.remakeOf : queue.shift()) : undefined;
      let idea = p?.idea ?? (fest ? `${fest.name} greeting: ${fest.idea}` : undefined);
      // A slot with nothing of its own (not a remake, festival or carousel) takes an idea from the bank.
      let ideaId: string | undefined;
      if (!idea && !remakeOf && day.slot.format !== 'carousel' && ideaQueue.length) {
        const from = ideaQueue.shift()!;
        [idea, ideaId] = [from.text, from.id];
      }
      if (day.slot.format === 'carousel') {
        jobs.push({ date: day.date, format: 'carousel', ask: 'save', idea, existingId: p?.id });
      } else {
        jobs.push({ date: day.date, format: day.slot.format, ask, idea, existingId: p?.id, remakeOf, ideaId });
        if (!fixedAsk) ask = ask === 'send' ? 'save' : 'send';
      }
    }
    const { sticker, stickerText } = day.slot;
    const storyDraft = !!redo && !!day.story?.pkg && day.story.status !== 'posted' && (day.story.status !== 'ready' || redo === 'ready') && !day.story.igId;
    if (sticker && (!day.story?.pkg || storyDraft)) {
      jobs.push({ date: day.date, format: 'story', idea: `${stickerName[sticker]} sticker: ${stickerText ?? ''}`.trim(), existingId: day.story?.id });
    }
  }
  return jobs;
}

export function jobLabel(job: BatchJob): string {
  const what = { reel: 'Reel', image: 'Image', carousel: 'Carousel', story: 'Story sticker' }[job.format];
  return `${shortLabel(job.date).slice(0, 6)} · ${what}${job.remakeOf ? ' · remake, post as a Trial reel' : ''}${job.ideaId ? ' · from your idea bank' : ''}`;
}

/* ---------- runner: module-level, so it keeps going if you switch tabs ---------- */

export type ItemStatus = 'waiting' | 'writing' | 'done' | 'failed';
export interface BatchState {
  running: boolean;
  items: { job: BatchJob; status: ItemStatus; error?: string }[];
}

let state: BatchState = { running: false, items: [] };
const listeners = new Set<() => void>();
const emit = (next: BatchState) => {
  state = next;
  listeners.forEach((l) => l());
};
const setItem = (i: number, status: ItemStatus, error?: string) =>
  emit({ ...state, items: state.items.map((it, j) => (j === i ? { ...it, status, error } : it)) });

export function useBatch(): BatchState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function clearBatch(): void {
  if (!state.running) emit({ running: false, items: [] });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Errors that will fail every job the same way: stop instead of trying the rest. */
const isFatal = (msg: string) => /sign in|sign-in|not set|401|403/i.test(msg);

export async function runBatch(jobs: BatchJob[], settings: Settings, posts: Post[], pauseMs = 10_000): Promise<void> {
  if (state.running || jobs.length === 0) return;
  emit({ running: true, items: jobs.map((job) => ({ job, status: 'waiting' })) });
  const written: string[] = [];
  const scenes: string[] = [];
  // Drafts written earlier in this run count as recent posts for the next ones (their words,
  // search word and lines), so a week written in one go doesn't repeat itself.
  let seen = posts;
  const remember = (p: Post) => (seen = [...seen.filter((x) => x.id !== p.id), p]);

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const slot = planSlot(job.date, settings);
    setItem(i, 'writing');
    const req = buildRequest({ format: job.format, date: job.date, settings, posts: seen, ask: job.ask ?? 'send', idea: job.idea, remakeOf: job.remakeOf, extraFirstLines: written, extraScenes: scenes });
    if (req.scene) scenes.push(req.scene);
    try {
      let out;
      try {
        out = await createPackage(req);
      } catch (e) {
        if (isFatal((e as Error).message)) throw e;
        await wait(pauseMs); // usually a busy or rate-limited moment: one retry
        out = await createPackage(req);
      }
      if (out.kind !== 'story') {
        const caption = composeCaption(out.caption, settings, req.hashtags, yearOf(job.date));
        const firstLine = caption.split('\n').find((l) => l.trim())?.trim();
        if (firstLine) written.push(firstLine);
        const draft = {
          id: job.existingId ?? newId(),
          date: job.date,
          time: slot?.time ?? '07:00',
          format: out.kind,
          theme: slot?.theme ?? 'Feed post',
          status: 'idea' as const, // a draft: you review it in Create and save it as Ready
          idea: job.idea,
          firstLine,
          caption,
          ask: job.ask,
          remakeOf: job.remakeOf,
          hashtags: req.hashtags,
          captionOpen: captionOpenOf(job.date, out.kind, caption, out.hooks.map((h) => h.line)),
          pkg: out,
        };
        await upsertPost(draft);
        remember({ ...draft, created_at: '', updated_at: '', deleted_at: null });
        if (job.ideaId) await markUsed(job.ideaId, job.date);
      } else {
        await upsertPost({
          id: job.existingId ?? newId(),
          date: job.date,
          time: slot?.time ?? '07:00',
          format: 'story',
          theme: 'Story',
          status: 'ready',
          idea: job.idea,
          firstLine: job.idea,
          pkg: out,
        });
      }
      setItem(i, 'done');
    } catch (e) {
      const msg = (e as Error).message;
      setItem(i, 'failed', msg);
      if (isFatal(msg)) {
        for (let j = i + 1; j < jobs.length; j++) setItem(j, 'failed', 'Skipped: fix the error above first.');
        break;
      }
    }
  }
  emit({ ...state, running: false });
}
