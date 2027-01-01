import { describe, expect, it } from 'vitest';
import type { Post } from './db';
import { sampleReel } from '../netlify/lib/sample';
import { defaultSettings } from './settings';
import { madeKey } from './made';
import { afterOf, buttonOf, crowded, detailOf, kindOf, nextSteps, planDays, stageOf, titleOf, todayLine, trackOf, whenOf, type Now } from './next';
import { rivalsOn } from './reelDays';
import { planKey, sevenOn, type PostJob } from './postJob';
import { draftIdOf, ReelDraft } from './reelDraft';

const TODAY = '2027-01-01'; // a Friday, with a reel slot
const post = (date: string, patch: Partial<Post> = {}): Post => ({
  id: date, date, time: '07:00', format: 'reel', theme: 'Calm', status: 'idea', pkg: sampleReel, firstLine: `Line ${date}`, caption: 'Words',
  created_at: '', updated_at: '', deleted_at: null, ...patch,
});
const draft = ReelDraft.parse({
  id: 'new-year', title: 'Good morning, 2027', day: TODAY, createdAt: '2026-12-31T10:00:00.000Z',
  parts: [{ id: 'a', clip: null, seconds: 5, lines: [] }],
});
const job = (p: Post, patch: Partial<PostJob> = {}): PostJob => ({ id: p.id, kind: 'image', date: p.date, caption: '', ai: false, photos: [], at: sevenOn(p.date), key: planKey(p), state: 'waiting', setAt: '', ...patch });
const now = (posts: Post[], patch: Partial<Now> = {}, drafts: ReelDraft[] = []): Now => ({
  today: TODAY, clock: '06:15', days: planDays(TODAY, defaultSettings, posts, drafts), jobs: [], made: () => false, storySeen: false, waiting: 0, skipped: [], ...patch,
});
const says = (n: Now) => nextSteps(n).map((s) => `${s.kind} ${s.date.slice(8)}`);
const posted = post(TODAY, { status: 'posted', igId: '1' });

describe('the one next thing', () => {
  it('follows the day: write, read, make, post, story, comments, then the next day', () => {
    expect(says(now([]))[0]).toBe('write 01');
    expect(says(now([post(TODAY)]))[0]).toBe('read 01');
    const ready = post(TODAY, { status: 'ready' });
    expect(says(now([ready]))[0]).toBe('make 01');
    expect(says(now([ready], { made: () => true }))[0]).toBe('post 01');
    const sat = post('2027-01-02');
    expect(says(now([posted, sat], { clock: '07:10', waiting: 3 })).slice(0, 3)).toEqual(['story 01', 'comments 01', 'read 02']);
    expect(says(now([posted, sat], { clock: '09:00', storySeen: true, waiting: 3 })).slice(0, 2)).toEqual(['comments 01', 'read 02']);
    expect(says(now([posted, sat], { clock: '09:00', storySeen: true }))[0]).toBe('read 02');
  });
  it('leaves out what you said "not today" to', () => {
    expect(says(now([posted, post('2027-01-02')], { waiting: 2, skipped: ['story', 'comments'] }))[0]).toBe('read 02');
  });
  it('turns to tomorrow from nine in the evening, with the comments after it', () => {
    expect(says(now([post(TODAY), post('2027-01-02')], { clock: '21:00', waiting: 1 })).slice(0, 2)).toEqual(['read 02', 'comments 01']);
    expect(says(now([posted], { clock: '22:00', storySeen: true, waiting: 1, days: [] }))).toEqual(['comments 01']);
  });
  it('passes over a day that is all made, until the day itself', () => {
    const sat = post('2027-01-02', { status: 'ready' });
    const n = now([posted, sat, post('2027-01-03')], { storySeen: true, made: (o) => o.id === sat.id });
    expect(says(n)[0]).toBe('read 03');
  });
  it('knows a post that goes out by itself, and says when that went wrong', () => {
    const p = post(TODAY, { status: 'ready', format: 'image' });
    const stage = (patch: Partial<PostJob>) => stageOf(planDays(TODAY, defaultSettings, [p], [])[0], { jobs: [job(p, patch)], made: () => false });
    expect(stage({})).toBe('set');
    expect(stage({ key: 'other words' })).toBe('trouble');
    expect(stage({ state: 'failed' })).toBe('trouble');
    expect(stage({ state: 'done' })).toBe('done');
    expect(stage({ state: 'cancelled' })).toBe('make');
  });
});

describe('a reel draft on its day', () => {
  it('is the post of that day, and says that another post waits', () => {
    const n = now([post(TODAY)], {}, [draft]);
    expect(says(n)[0]).toBe('make 01');
    expect(crowded(n.days[0])).toBe(true);
    expect(crowded(now([], {}, [draft]).days[0])).toBe(false);
    expect(crowded(now([], {}, [draft, { ...draft, id: 'two' }]).days[0])).toBe(true);
    expect(stageOf(n.days[0], { jobs: [], made: () => true })).toBe('post');
  });
  it('is not a second post when it is that post’s own reel', () => {
    const own = { ...draft, id: draftIdOf(TODAY) };
    expect(crowded(now([post(TODAY)], {}, [own]).days[0])).toBe(false);
    expect(rivalsOn(now([post(TODAY)], {}, [own, draft]).days[0])).toHaveLength(2);
  });
  it('shows the reel in every list of that day', () => {
    const [d] = now([post(TODAY)], {}, [draft]).days;
    expect([titleOf(d), kindOf(d), detailOf(d, 'make')]).toEqual(['Good morning, 2027', 'Reel', 'Reel, 5 seconds']);
  });
  it('is over once that day has a post on Instagram', () => {
    const n = now([posted], { storySeen: true }, [draft]);
    expect(stageOf(n.days[0], n)).toBe('done');
    expect(crowded(n.days[0])).toBe(false);
  });
  it('also fills a rest day, and one without a day is on none', () => {
    const settings = { ...defaultSettings, slots: defaultSettings.slots.filter((s) => s.weekday !== 6) };
    const rest = '2027-01-09'; // a Saturday
    expect(planDays('2027-01-04', settings, [], []).find((d) => d.date === rest)?.slot).toBeNull();
    expect(says(now([], { today: '2027-01-04', days: planDays('2027-01-04', settings, [], [{ ...draft, day: rest }]) }))).toContain('make 09');
    expect(planDays(TODAY, defaultSettings, [], [{ ...draft, day: null }]).some((d) => d.draft)).toBe(false);
  });
});

describe('the words', () => {
  it('say when, and what comes after only for today', () => {
    const n = now([posted, post('2027-01-02')], { clock: '07:10', waiting: 1 });
    const [story, comments, sat] = nextSteps(n);
    expect([whenOf(story, TODAY, '07:10'), whenOf(sat, TODAY, '07:10')]).toEqual(['Now', 'Next · tomorrow, 7:00 am']);
    expect([afterOf(comments, TODAY), afterOf(sat, TODAY)]).toEqual(['answer 1 comment', null]);
    expect(whenOf(nextSteps(now([]))[0], TODAY, '06:15')).toBe('Today, 7:00 am');
    expect(buttonOf(nextSteps(now([], {}, [draft]))[0])).toBe('Make the video');
    expect(trackOf(nextSteps(now([], {}, [draft]))[0])?.map((t) => t.state)).toEqual(['done', 'now', 'later']);
  });
  it('tell how today went', () => {
    const at = (posts: Post[], patch: Partial<Now>) => todayLine(now(posts, patch))?.text ?? null;
    expect(at([post(TODAY)], {})).toBeNull();
    expect(at([posted], { waiting: 1 })).toBe('Your reel went out at 7:00 am');
    expect(at([posted], { storySeen: true })).toBe('Today is done');
    expect(at([post(TODAY)], { clock: '21:30' })).toBe('Socia saw no post on Instagram today');
    expect(at([post(TODAY, { status: 'posted' })], {})).toBe('Not seen on Instagram yet');
  });
});

describe('what was made on this phone', () => {
  it('goes by the words on it, not by the caption or the day', () => {
    const p = post(TODAY);
    expect(madeKey({ ...p, caption: 'Other', date: '2027-01-09' } as Post)).toEqual(madeKey(p));
    expect(madeKey({ ...p, pkg: { ...sampleReel, cards: [{ ...sampleReel.cards[0], text: 'New' }] } })).not.toEqual(madeKey(p));
    expect(madeKey({ ...draft, day: null })).toEqual(madeKey(draft));
    expect(madeKey({ ...draft, melt: 0 })).not.toEqual(madeKey(draft));
  });
});
