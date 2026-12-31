import { useSyncExternalStore } from 'react';
import { apiFetch, serverError } from './api';
import { db, upsertPost } from './db';
import { isOver, type PostJob, type PostTime } from './postJob';
import { checkInstagram, istDateTime } from './stats';

/** The app's side of posting a photo or carousel (netlify/functions/post.ts does the work). */
export interface Posting {
  allowed: boolean;
  /** Why not: 'needs-permission', or plain words. */
  problem?: string;
  left?: number;
  jobs: PostJob[];
}

let jobs: PostJob[] = [];
const listeners = new Set<() => void>();
function keep(list: PostJob[]) {
  jobs = list;
  listeners.forEach((l) => l());
}
const keepOne = (job: PostJob) => keep([job, ...jobs.filter((j) => j.id !== job.id)]);
/** The posts Socia was told to post, as last heard from the server. */
export const useJobs = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => jobs,
  );

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  const data = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(data.error ?? serverError(res.status));
  return data as T;
}
const tell = async (body: Record<string, unknown>) => {
  const { job } = await call<{ job: PostJob }>('/api/post', { method: 'POST', body: JSON.stringify(body) });
  keepOne(job);
  return job;
};

export async function loadJobs(): Promise<void> {
  keep((await call<{ jobs: PostJob[] }>('/api/post?set=1')).jobs);
}
export async function loadPosting(): Promise<Posting> {
  const p = await call<Posting>('/api/post');
  keep(p.jobs);
  return p;
}
export async function sendPhoto(blob: Blob): Promise<string> {
  return (await call<{ photo: string }>('/api/post', { method: 'POST', body: blob, headers: { 'content-type': 'image/jpeg' } })).photo;
}
export const setPost = (p: Pick<PostJob, 'id' | 'kind' | 'date' | 'caption' | 'ai' | 'photos' | 'key'> & { seven: boolean; time: PostTime }) =>
  tell({ do: 'set', id: p.id, kind: p.kind, date: p.date, caption: p.caption, ai: p.ai, photos: p.photos, key: p.key, seven: p.seven, time: p.time });
export const cancelPost = (id: string) => tell({ do: 'cancel', id });

/** Carries on until it is over. If the connection drops it asks again: the server never sends twice. */
export async function finishPost(id: string): Promise<PostJob> {
  let missed = 0;
  for (const until = Date.now() + 8 * 60_000; Date.now() < until; ) {
    try {
      const job = await tell({ do: 'go', id });
      missed = 0;
      if (isOver(job)) {
        if (job.state === 'done') await markPosted(job);
        return job;
      }
    } catch (e) {
      if (++missed >= 5) throw e;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error('This takes longer than usual. Open this post again in a few minutes to see how it went.');
}

/** On Plan it moves to the day it really went out. The day is Posted at once, with its Instagram link; its numbers come with the next check. */
export async function markPosted(job: PostJob): Promise<void> {
  const post = await db.posts.get(job.id);
  if (post && job.igId && post.igId !== job.igId) {
    const { date, time } = istDateTime(job.postedAt ?? new Date().toISOString());
    await upsertPost({ ...post, prePostStatus: post.status, status: 'posted', igId: job.igId, permalink: job.permalink, postedCaption: job.caption, date, time });
  }
  void checkInstagram().catch(() => {});
}
