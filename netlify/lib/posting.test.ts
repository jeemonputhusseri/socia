import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canWait, captionProblem, planKey, sevenOn, type PostJob } from '../../src/postJob';
import { IgError } from './instagram';
import { cancelJob, changedSince, runSeven, setJob, work } from './posting';
import { pretend } from './postingPretend';

const DAY = '2026-12-31';
let clock: number;
let p: ReturnType<typeof pretend>;
const deps = () => ({ ig: p.ig, store: p.store, now: () => clock, sleep: async (ms: number) => void (clock += ms) });
const CAPTION = 'Good morning 🌸\nA slow day is still a good day.\n#lifeisbeautiful';

async function make(patch: Partial<PostJob> = {}, count = 1) {
  const photos = await Promise.all(Array.from({ length: count }, (_, i) => p.store.addPhoto(new Uint8Array([i]))));
  return setJob(
    { id: 'a', kind: count > 1 ? 'carousel' : 'image', date: DAY, caption: CAPTION, ai: true, photos, at: null, key: 'k', state: 'waiting', setAt: new Date(clock).toISOString(), ...patch },
    deps(),
  );
}
const at = (time: string) => (clock = Date.parse(`${DAY}T${time}:00+05:30`));

beforeEach(() => {
  clock = Date.parse(`${DAY}T06:00:00+05:30`);
  p = pretend(() => clock);
});

describe('posting now', () => {
  it('posts one photo with its caption and AI label, once, and lets the picture go', async () => {
    await make();
    const job = await work('a', deps());
    expect(job).toMatchObject({ state: 'done', igId: p.posts[0].id, permalink: 'https://www.instagram.com/', lock: undefined });
    expect(p.drafts.get(p.posts[0].draft)).toMatchObject({ caption: CAPTION, ai: true, slide: false });
    expect(p.photos.size).toBe(0);
    await work('a', deps());
    expect(p.posts).toHaveLength(1);
  });

  it('posts a carousel in order, with the caption and label on the whole and not on the slides', async () => {
    const { photos } = await make({}, 6);
    expect((await work('a', deps())).state).toBe('done');
    const whole = p.drafts.get(p.posts[0].draft)!;
    expect(whole).toMatchObject({ caption: CAPTION, ai: true });
    const slides = whole.slides.map((s) => p.drafts.get(s)!);
    expect(slides.map((s) => s.url!.split('/').pop())).toEqual(photos);
    expect(slides.every((s) => s.slide && !s.caption && !s.ai)).toBe(true);
  });

  it('two taps at the same moment post once', async () => {
    await make();
    await Promise.allSettled([work('a', deps()), work('a', deps()), work('a', deps())]);
    expect(p.posts).toHaveLength(1);
  });

  it('waits while Instagram reads the pictures, and carries on where it was', async () => {
    await make({}, 2);
    const photo = p.ig.photo;
    p.ig.photo = async (...a) => {
      const id = await photo(...a);
      p.drafts.get(id)!.status = 'IN_PROGRESS';
      return id;
    };
    expect((await work('a', deps())).state).toBe('preparing');
    const made = p.drafts.size;
    p.drafts.forEach((d) => (d.status = 'FINISHED'));
    expect((await work('a', deps())).state).toMatch(/preparing|done/);
    expect((await work('a', deps())).state).toBe('done');
    expect(p.drafts.size).toBe(made + 1); // only the carousel itself was added
  });

  it('gives up after 10 minutes of waiting', async () => {
    await make();
    p.ig.status = async () => 'IN_PROGRESS';
    await work('a', deps());
    clock += 11 * 60_000;
    expect(await work('a', deps())).toMatchObject({ state: 'failed', error: expect.stringContaining('too long') });
  });

  it('does not post what is on Instagram already', async () => {
    await make();
    p.posts.push({ id: '1', draft: '', caption: 'good morning 🌸\nother words', timestamp: new Date(clock - 3_600_000).toISOString().replace('.000Z', '+0000'), permalink: '' });
    expect(await work('a', deps())).toMatchObject({ state: 'failed', error: expect.stringContaining('already on Instagram') });
    expect(p.posts).toHaveLength(1);
  });

  it('a clear no from Instagram ends it, and the picture is kept for another try', async () => {
    const job = await make();
    p.ig.photo = async () => {
      throw new IgError('The aspect ratio is not supported.');
    };
    expect(await work('a', deps())).toMatchObject({ state: 'failed', error: expect.stringContaining('shape') });
    expect(p.photos.size).toBe(1);
    p.ig.photo = pretend().ig.photo;
    await expect(setJob({ ...job, state: 'waiting' }, deps())).resolves.toBeTruthy();
    expect(p.photos.size).toBe(1);
  });

  it('a lost connection before sending is tried again, four times at most', async () => {
    await make();
    p.ig.photo = async () => {
      throw new IgError('Network error', true);
    };
    for (let i = 0; i < 3; i++) expect((await work('a', deps())).state).toBe('preparing');
    expect((await work('a', deps())).state).toBe('failed');
  });
});

describe('when the answer to sending gets lost', () => {
  const lose = (alsoPosts: boolean) => {
    const publish = p.ig.publish;
    const spy = vi.fn(async (id: string) => {
      if (alsoPosts) await publish(id);
      throw new IgError('Network error', true);
    });
    p.ig.publish = spy;
    return { spy, mend: () => (p.ig.publish = publish) };
  };

  it('finds it on Instagram and never sends again', async () => {
    await make();
    const { spy } = lose(true);
    expect(await work('a', deps())).toMatchObject({ state: 'done', igId: p.posts[0].id });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('knows from the draft alone when the list of posts is behind', async () => {
    await make();
    lose(true);
    p.ig.recent = async () => [];
    expect(await work('a', deps())).toMatchObject({ state: 'done', igId: undefined });
  });

  it('waits before it looks again, then sends the same draft', async () => {
    await make();
    const { mend } = lose(false);
    expect((await work('a', deps())).state).toBe('publishing');
    mend();
    expect((await work('a', deps())).state).toBe('publishing'); // still inside the pause
    expect(p.posts).toHaveLength(0);
    clock += 50_000;
    const drafts = p.drafts.size;
    expect((await work('a', deps())).state).toBe('done');
    expect(p.drafts.size).toBe(drafts);
    expect(p.posts).toHaveLength(1);
  });

  it('stops after three sends and says it is not sure', async () => {
    await make();
    const { spy } = lose(false);
    let job: PostJob | undefined;
    for (let i = 0; i < 12; i++) {
      job = await work('a', deps());
      clock += 70_000;
    }
    expect(job!.state).toBe('unsure');
    expect(spy.mock.calls.length).toBeLessThanOrEqual(3);
    expect(new Set(spy.mock.calls.map((c) => c[0])).size).toBe(1);
  });

  it('is settled later when the server stopped right after sending', async () => {
    await make();
    const put = p.store.put;
    p.store.put = async (job, v) => {
      if (job.state === 'done') throw new Error('Database: gone');
      return put(job, v);
    };
    await expect(work('a', deps())).rejects.toThrow('Database');
    p.store.put = put;
    expect((await work('a', deps())).state).toBe('publishing'); // the lock still holds
    clock += 61_000;
    expect((await work('a', deps())).state).toBe('done');
    expect(p.posts).toHaveLength(1);
  });

  it('cannot be stopped or replaced while it is being sent', async () => {
    const job = await make();
    lose(false);
    await work('a', deps());
    await expect(cancelJob('a', deps())).rejects.toThrow('cannot be stopped');
    await expect(setJob({ ...job, caption: 'x' }, deps())).rejects.toThrow('right now');
  });
});

describe('set for 7:00', () => {
  const plan = (patch = {}) => p.plan.set('a', { date: DAY, status: 'ready', caption: CAPTION, deleted_at: null, ...patch });
  const key = planKey({ caption: CAPTION });

  it('gives Instagram the picture at 6:55 and posts at 7:00, not before', async () => {
    plan();
    await make({ at: sevenOn(DAY), key });
    at('06:30');
    expect(await runSeven(deps())).toEqual([]);
    expect(p.drafts.size).toBe(0);
    at('06:55');
    expect(await runSeven(deps())).toEqual([]);
    expect((await p.store.get('a'))!.job.state).toBe('prepared');
    expect(p.posts).toHaveLength(0);
    at('07:00');
    expect((await runSeven(deps())).map((j) => j.state)).toEqual(['done']);
    at('07:05');
    expect(await runSeven(deps())).toEqual([]);
    expect(p.posts).toHaveLength(1);
  });

  it('leaves a post for now alone', async () => {
    await make();
    at('07:00');
    expect(await runSeven(deps())).toEqual([]);
    expect(p.posts).toHaveLength(0);
  });

  it.each([
    [{ deleted_at: '2026-12-30T00:00:00Z' }, 'removed'],
    [{ date: '2027-01-01' }, 'another day'],
    [{ caption: 'Other words' }, 'changed the words'],
    [{ status: 'posted' }, 'already on Instagram'],
  ])('does not go out when the plan changed: %o', async (patch, why) => {
    plan(patch);
    await make({ at: sevenOn(DAY), key });
    at('07:00');
    expect(await runSeven(deps())).toMatchObject([{ state: 'failed', error: expect.stringContaining(why) }]);
    expect(p.posts).toHaveLength(0);
  });

  it('does not repeat one you posted by hand after 6:55', async () => {
    plan();
    await make({ at: sevenOn(DAY), key });
    at('06:55');
    await runSeven(deps());
    p.posts.push({ id: '1', draft: '', caption: CAPTION, timestamp: new Date(clock + 60_000).toISOString(), permalink: '' });
    at('07:00');
    expect((await runSeven(deps()))[0].state).toBe('failed');
    expect(p.posts).toHaveLength(1);
  });

  it('is not sent hours late, and not after you stopped it', async () => {
    plan();
    await make({ at: sevenOn(DAY), key });
    await cancelJob('a', deps());
    at('07:00');
    expect(await runSeven(deps())).toEqual([]);
    await make({ at: sevenOn(DAY), key });
    at('09:00');
    expect((await runSeven(deps()))[0]).toMatchObject({ state: 'failed', error: expect.stringContaining('in time') });
    expect(p.posts).toHaveLength(0);
  });

  it('says so at the last run when Instagram never came through', async () => {
    plan();
    await make({ at: sevenOn(DAY), key });
    p.ig.status = async () => 'IN_PROGRESS';
    at('07:00');
    expect(await runSeven(deps())).toEqual([]);
    at('07:15');
    expect((await runSeven(deps()))[0].state).toBe('failed');
  });
});

describe('small rules', () => {
  it('knows when 7:00 can still be set', () => {
    expect(canWait(DAY, Date.parse(`${DAY}T06:50:00+05:30`))).toBe(true);
    expect(canWait(DAY, Date.parse(`${DAY}T06:59:00+05:30`))).toBe(false);
  });
  it('checks a caption against the limits of Instagram', () => {
    expect(captionProblem(CAPTION)).toBeNull();
    expect(captionProblem(' ')).toContain('empty');
    expect(captionProblem('🌸'.repeat(2200))).toBeNull();
    expect(captionProblem('a'.repeat(2201))).toContain('longer');
    expect(captionProblem(Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' '))).toContain('hashtags');
  });
  it('lets a post go out that the server has no copy of', () => {
    expect(changedSince({} as PostJob, null)).toBeNull();
  });
});
