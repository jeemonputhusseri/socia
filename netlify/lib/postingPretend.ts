import { randomUUID } from 'node:crypto';
import type { PostJob } from '../../src/postJob';
import type { DraftStatus, Insta, Store } from './posting';

/** A pretend Instagram and store, for the tests and the local app: nothing here can reach the real page. */
export interface PretendDraft {
  status: DraftStatus;
  caption: string;
  slides: string[];
  url?: string;
  ai: boolean;
  slide: boolean;
}
export function pretend(now: () => number = Date.now) {
  const drafts = new Map<string, PretendDraft>();
  const posts: { id: string; draft: string; caption: string; timestamp: string; permalink: string }[] = [];
  const jobs = new Map<string, { job: PostJob; version: string }>();
  const photos = new Map<string, Uint8Array>();
  const plan = new Map<string, NonNullable<Awaited<ReturnType<Store['planned']>>>>();
  let n = 0;
  const draft = (d: Partial<PretendDraft>) => {
    const id = `draft-${++n}`;
    drafts.set(id, { status: 'FINISHED', caption: '', slides: [], ai: false, slide: false, ...d });
    return id;
  };
  const ig: Insta = {
    photo: async (url, o) => draft({ url, caption: o.caption ?? '', ai: !!o.ai, slide: !!o.slide }),
    carousel: async (slides, caption, ai) => draft({ slides, caption, ai }),
    status: async (id) => drafts.get(id)!.status,
    publish: async (id) => {
      const d = drafts.get(id)!;
      d.status = 'PUBLISHED';
      const post = { id: `${1000 + ++n}`, draft: id, caption: d.caption, timestamp: new Date(now()).toISOString(), permalink: 'https://www.instagram.com/' };
      posts.unshift(post);
      return post.id;
    },
    permalink: async (id) => posts.find((p) => p.id === id)?.permalink,
    recent: async () => posts,
    quota: async () => ({ used: posts.length, total: 50 }),
  };
  const store: Store = {
    get: async (id) => structuredClone(jobs.get(id) ?? null),
    put: async (job, version) => {
      if ((jobs.get(job.id)?.version ?? null) !== version) return null;
      const v = String(++n);
      jobs.set(job.id, { job: structuredClone(job), version: v });
      return v;
    },
    all: async () => [...jobs.values()].map((j) => structuredClone(j.job)),
    addPhoto: async (bytes) => {
      const name = `${randomUUID()}.jpg`;
      photos.set(name, bytes);
      return name;
    },
    photoUrl: async (name) => {
      if (!photos.has(name)) throw new Error('Storage: no such picture');
      return `https://pictures.test/${name}`;
    },
    dropPhotos: async (names) => names.forEach((p) => photos.delete(p)),
    tidy: async (keep) => [...photos.keys()].forEach((p) => keep.has(p) || photos.delete(p)),
    planned: async (id) => plan.get(id) ?? null,
  };
  return { ig, store, drafts, posts, jobs, photos, plan };
}
