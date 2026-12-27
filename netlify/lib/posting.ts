import type { Post } from '../../src/db';
import { isOver, planKey, type PostJob } from '../../src/postJob';
import { lineKey } from '../../src/lineKey';
import { firstLineOf, IgError, isPermissionError } from './instagram';

/**
 * Posts a photo or carousel you told Socia to post. It never posts twice: before sending it writes down
 * that it is sending, and after that only the same Instagram draft is ever tried again, and only once
 * Instagram says that draft is not up. When Instagram gives no clear answer it stops and says so.
 */

export type DraftStatus = 'IN_PROGRESS' | 'FINISHED' | 'PUBLISHED' | 'ERROR' | 'EXPIRED';

/** What posting needs from Instagram (postingReal.ts; a pretend one in postingPretend.ts). */
export interface Insta {
  photo(url: string, opts: { slide?: boolean; caption?: string; ai?: boolean }): Promise<string>;
  carousel(slides: string[], caption: string, ai: boolean): Promise<string>;
  status(draft: string): Promise<DraftStatus>;
  publish(draft: string): Promise<string>;
  permalink(igId: string): Promise<string | undefined>;
  recent(): Promise<{ id: string; caption?: string; timestamp: string; permalink?: string }[]>;
  /** Posts sent in the last 24 hours and the most allowed. Fails without the posting permission. */
  quota(): Promise<{ used: number; total: number }>;
}

export interface Store {
  get(id: string): Promise<{ job: PostJob; version: string } | null>;
  /** Saves only if nobody saved since `version` (null: only if there is none yet). Gives the new version, or null. */
  put(job: PostJob, version: string | null): Promise<string | null>;
  all(): Promise<PostJob[]>;
  addPhoto(bytes: Uint8Array): Promise<string>;
  /** An address Instagram can fetch for an hour. */
  photoUrl(name: string): Promise<string>;
  dropPhotos(names: string[]): Promise<void>;
  /** Drops pictures no job needs. */
  tidy(keep: Set<string>): Promise<void>;
  /** The planned post as synced, or null when the server has no copy. */
  planned(id: string): Promise<Pick<Post, 'date' | 'status' | 'igId' | 'caption' | 'pkg' | 'deleted_at'> | null>;
}

export interface Deps {
  ig: Insta;
  store: Store;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const LOCK_MS = 60_000; // longer than a function may run
const SETTLE_MS = 45_000;
/** The morning's last run is 15 minutes after 7:00. */
export const LAST_RUN = 13 * 60_000;
const ALREADY = { state: 'failed', error: 'A post with this first line is already on Instagram, so Socia did not post it again.' } as const;
/** Instagram writes "+0000", which is not a strict time. */
const when = (ts: string) => Date.parse(ts.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
const iso = (ms: number) => new Date(ms).toISOString();

/** Pure: Instagram's reason in plain words. */
export function plainReason(message: string): string {
  if (isPermissionError(message)) return 'Your Instagram token does not have the posting permission yet.';
  if (/aspect ratio/i.test(message)) return 'Instagram did not accept the shape of the picture.';
  if (/limit|too many/i.test(message)) return 'Instagram says you have reached its limit for now. Try again later.';
  return `Instagram said: ${message.slice(0, 200)}`;
}

/** Works on a job until it is over, or `budgetMs` has passed: then call it again. */
export async function work(id: string, { ig, store, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }: Deps, budgetMs = 8000): Promise<PostJob> {
  const got = await store.get(id);
  if (!got) throw new Error('There is nothing set to post here.');
  let { job, version } = got;
  if (isOver(job) || (job.lock && Date.parse(job.lock) > now())) return job;
  const end = now() + budgetMs;

  const save = async (patch: Partial<PostJob>) => {
    const next = { ...job, ...patch };
    const v = await store.put(next, version);
    if (!v) throw new Lost();
    job = next;
    version = v;
  };
  /** Its last word on this job, and lets go of it. */
  const finish = async (patch: Partial<PostJob>) => {
    await save({ ...patch, lock: undefined });
    if (job.state === 'done') await store.dropPhotos(job.photos).catch(() => undefined);
    return job;
  };
  const first = (caption?: string) => lineKey(firstLineOf(caption)) || (caption ?? '').trim();
  const mine = (m: { caption?: string }) => first(m.caption) === first(job.caption);
  /** You may have posted it by hand meanwhile. */
  const already = async () => (await ig.recent()).some((m) => mine(m) && now() - when(m.timestamp) < 3 * 86_400_000);
  const ready = async (draft: string): Promise<DraftStatus> => {
    for (;;) {
      const s = await ig.status(draft);
      if (s !== 'IN_PROGRESS' || now() + 2000 > end) return s;
      await sleep(2000);
    }
  };

  const send = async (): Promise<PostJob> => {
    // Written down first: if the server stops right after, the next look knows it may be up.
    await save({ state: 'publishing', sentAt: iso(now()), sends: (job.sends ?? 0) + 1, lock: iso(now() + LOCK_MS) });
    let igId: string;
    try {
      igId = await ig.publish(job.draft!);
    } catch (e) {
      return settle(e as Error);
    }
    await save({ state: 'done', igId, postedAt: iso(now()), error: undefined, misses: 0 });
    return finish({ permalink: await ig.permalink(igId).catch(() => undefined) });
  };

  /** After sending without a clear yes: is it up? */
  const settle = async (failure?: Error): Promise<PostJob> => {
    const status = await ig.status(job.draft!).catch(() => null);
    const recent = await ig.recent().catch(() => null);
    const up = recent?.find((m) => mine(m) && when(m.timestamp) >= Date.parse(job.sentAt!) - 60_000);
    if (up || status === 'PUBLISHED') return finish({ state: 'done', igId: up?.id, permalink: up?.permalink, postedAt: up ? up.timestamp : job.sentAt, error: undefined });
    if (status === 'ERROR' || status === 'EXPIRED') return finish({ state: 'failed', error: failure ? plainReason(failure.message) : 'Instagram could not finish this post.' });
    // A clear no, and the draft is still waiting: surely not posted.
    if (failure instanceof IgError && !failure.unsure && status) return finish({ state: 'failed', error: plainReason(failure.message) });
    const misses = (job.misses ?? 0) + 1;
    if (misses > 6 || (!failure && status === 'FINISHED' && (job.sends ?? 0) >= 3)) return finish({ state: 'unsure', error: 'Instagram gave no clear answer.' });
    // Its answer may still be on the way, so the same draft is sent again only after a pause and a second look.
    if (!failure && status === 'FINISHED' && recent && now() - Date.parse(job.sentAt!) >= SETTLE_MS) {
      await save({ misses });
      return send();
    }
    await save({ misses, lock: iso(now() + SETTLE_MS) });
    return job;
  };

  try {
    await save({ lock: iso(now() + LOCK_MS) });
    if (job.state === 'publishing') return await settle();

    if (!job.draft) {
      if (await already()) return await finish(ALREADY);
      await save({ state: 'preparing' });
      const urls = await Promise.all(job.photos.map((p) => store.photoUrl(p)));
      if (job.kind === 'image') await save({ draft: await ig.photo(urls[0], { caption: job.caption, ai: job.ai }) });
      else {
        if (!job.slides) await save({ slides: await Promise.all(urls.map((u) => ig.photo(u, { slide: true }))) });
        const states = await Promise.all(job.slides!.map(ready));
        const bad = states.findIndex((s) => s === 'ERROR' || s === 'EXPIRED');
        if (bad >= 0) return await finish({ state: 'failed', error: `Instagram could not read picture ${bad + 1}.` });
        if (states.includes('IN_PROGRESS')) return await pause();
        await save({ draft: await ig.carousel(job.slides!, job.caption, job.ai) });
      }
    }
    const status = await ready(job.draft!);
    if (status === 'ERROR' || status === 'EXPIRED') return await finish({ state: 'failed', error: 'Instagram could not read the picture.' });
    if (status === 'IN_PROGRESS') return await pause();
    if (job.at && now() < Date.parse(job.at)) return await finish({ state: 'prepared', misses: 0 });
    if (now() >= end) return await finish({ misses: 0 }); // the next call sends it, with a full turn ahead of it
    if (await already()) return await finish(ALREADY);
    return await send();
  } catch (e) {
    if (e instanceof Lost) return (await store.get(id))?.job ?? job; // changed or cancelled meanwhile
    if (job.state === 'publishing' || isOver(job)) throw e; // the lock runs out, and the next look settles it
    const misses = (job.misses ?? 0) + 1;
    const clear = e instanceof IgError && !e.unsure;
    return finish(clear || misses >= 4 ? { state: 'failed', error: clear ? plainReason((e as Error).message) : 'Instagram could not be reached.' } : { misses });
  }

  /** Instagram is still fetching the pictures. */
  function pause() {
    const slow = now() - Date.parse(job.at ?? job.setAt) > 10 * 60_000;
    return finish(slow ? { state: 'failed', error: 'Instagram took too long with the pictures.' } : {});
  }
}
class Lost extends Error {}

/** Keeps what you tapped. Refuses while an earlier one is being sent, or is already up. */
export async function setJob(job: PostJob, { store, now = Date.now }: Pick<Deps, 'store' | 'now'>): Promise<PostJob> {
  const old = await store.get(job.id);
  if (old?.job.state === 'done') throw new Error('Socia has already posted this one.');
  if (old && busy(old.job, now())) throw new Error('This one is being posted right now.');
  if (!(await store.put(job, old?.version ?? null))) throw new Error('This changed on another device. Try again.');
  if (old) await store.dropPhotos(old.job.photos.filter((p) => !job.photos.includes(p))).catch(() => undefined);
  return job;
}
const busy = (j: PostJob, now: number) => j.state === 'publishing' || (!!j.lock && Date.parse(j.lock) > now && !isOver(j));

export async function cancelJob(id: string, { store, now = Date.now }: Pick<Deps, 'store' | 'now'>): Promise<PostJob> {
  const got = await store.get(id);
  if (!got) throw new Error('There is nothing set to post here.');
  if (got.job.state === 'done') throw new Error('It is already on Instagram. Delete it there if you need to.');
  if (busy(got.job, now())) throw new Error('It is being posted right now, so it cannot be stopped.');
  const job: PostJob = { ...got.job, state: 'cancelled', lock: undefined };
  if (!(await store.put(job, got.version))) throw new Error('This changed just now. Try again.');
  await store.dropPhotos(job.photos).catch(() => undefined);
  return job;
}

/** Pure: why a post set for 7:00 must not go out after all; null when it may. */
export function changedSince(job: PostJob, post: Awaited<ReturnType<Store['planned']>>): string | null {
  if (!post) return null;
  if (post.deleted_at) return 'You removed this post from the plan.';
  if (post.igId || post.status === 'posted') return 'This one is already on Instagram.';
  if (post.date !== job.date) return 'You moved this post to another day.';
  if (planKey(post) !== job.key) return 'You changed the words after setting it.';
  return null;
}

/**
 * The 7:00 run. It comes round every 5 minutes from 6:55: the first gives Instagram the pictures, the one at
 * 7:00 posts, and the later ones finish what got stuck. Gives back the jobs that ended, to tell you.
 */
export async function runSeven(deps: Deps): Promise<PostJob[]> {
  const { store, now = Date.now } = deps;
  const jobs = await store.all();
  const ended: PostJob[] = [];
  for (const j of jobs) {
    if (!j.at || isOver(j) || now() < Date.parse(j.at) - 6 * 60_000) continue;
    const late = now() - Date.parse(j.at);
    let job = j;
    try {
      const why = j.state === 'publishing' ? null : late > 30 * 60_000 ? 'The 7:00 run did not happen in time.' : changedSince(j, await store.planned(j.id));
      if (why) job = await stop(j.id, why, store);
      else {
        job = await work(j.id, deps, 12_000);
        // The last run of the morning: say so rather than leave it hanging.
        if (!isOver(job) && late > LAST_RUN) job = await stop(j.id, 'Instagram took too long.', store);
      }
    } catch {
      continue; // the next run looks again
    }
    if (isOver(job) && job.state !== 'cancelled') ended.push(job);
  }
  const needed = (j: PostJob) => !['done', 'cancelled'].includes(j.state) && (!isOver(j) || now() - Date.parse(j.setAt) < 7 * 86_400_000);
  await store.tidy(new Set(jobs.filter(needed).flatMap((j) => j.photos))).catch(() => undefined);
  return ended;
}
/** Ends a job that did not get there. If it had been sent, nobody can say it is not up. */
export async function stop(id: string, error: string, store: Store): Promise<PostJob> {
  const got = (await store.get(id))!;
  const job: PostJob = { ...got.job, state: got.job.state === 'publishing' ? 'unsure' : 'failed', error, lock: undefined };
  return (await store.put(job, got.version)) ? job : got.job;
}
