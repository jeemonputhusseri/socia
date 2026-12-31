import { describe, expect, it } from 'vitest';
import { sampleReel } from '../netlify/lib/sample';
import { messagesFor } from '../netlify/lib/notify';
import { plannedSlots } from './analytics';
import { batchJobs } from './batch';
import { buildRequest, hashtagsFor, isRemakeDay, planSlot } from './brief';
import { workFor, type Work } from './createWork';
import type { Post } from './db';
import { keyNumbers } from './keyNumbers';
import { madeKey } from './made';
import { nextSteps, planDays, todayLine, type Now } from './next';
import { canWait, jobClock, planKey, postTimeFor, sevenOn, type PostJob } from './postJob';
import { ReelDraft } from './reelDraft';
import { defaultSettings, NEW_WEEK, ownSettings, withDefaults } from './settings';
import { buildWeek, isCarouselDay, samePlace, slotsOn, timeWarnings, weekWarnings } from './week';

const TUE = '2027-01-19'; // a reel at 7:00 and a photo at 19:00
const post = (patch: Partial<Post>): Post => ({
  id: 'r', date: TUE, time: '07:00', format: 'reel', theme: 'Calm', status: 'ready', pkg: sampleReel, firstLine: 'Keep going.', caption: 'Words', created_at: '', updated_at: '', deleted_at: null, ...patch,
});
const reel = post({});
const photo = post({ id: 'p', format: 'image', time: '19:00', firstLine: 'One quiet line.' });
const job = (p: Post): PostJob => ({ id: p.id, kind: 'image', date: p.date, caption: '', ai: false, photos: [], at: sevenOn(p.date, '19:00'), key: planKey(p), state: 'waiting', setAt: '' });

describe('7 reels and 2 posts a week', () => {
  it('starts on 4 January and leaves the weeks before as they were', () => {
    const week = (monday: string) => buildWeek(monday, defaultSettings, []).filter((d) => d.slot).map((d) => `${d.weekday} ${d.slot!.time} ${d.slot!.format}`);
    expect(week('2026-12-28')).toEqual(['1 07:00 reel', '3 07:00 reel', '4 07:00 carousel', '5 07:00 reel', '6 07:00 carousel', '0 07:00 reel']);
    expect(week(NEW_WEEK)).toEqual(['1 07:00 reel', '2 07:00 reel', '2 19:00 image', '3 07:00 reel', '4 07:00 reel', '4 19:00 carousel', '5 07:00 reel', '6 07:00 reel', '0 07:00 reel']);
    expect(week('2027-01-18').filter((s) => s.endsWith('reel'))).toHaveLength(7);
    expect(plannedSlots(defaultSettings, NEW_WEEK, '2027-01-10')).toBe(9);
    expect(new Set(buildWeek(NEW_WEEK, defaultSettings, []).map((d) => d.key)).size).toBe(9);
  });
  it('has one wishes carousel a month, on the first photo day, and no second one in January', () => {
    const days = (month: string) => Array.from({ length: 28 }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`).filter((d) => isCarouselDay(d, defaultSettings));
    expect([days('2027-01'), days('2027-02'), days('2027-04')]).toEqual([['2027-01-02'], ['2027-02-02'], ['2027-04-01']]);
  });
  it('gives the new days to someone who changed a theme, not to someone who chose their days', () => {
    const mine = defaultSettings.slots.filter((s) => !s.from).map((s) => (s.weekday === 1 ? { ...s, theme: 'My Monday' } : s));
    expect(withDefaults({ slots: mine }).slots.map((s) => s.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(withDefaults({ slots: mine }).slots[0].theme).toBe('My Monday');
    expect(withDefaults({ slots: mine, ownDays: true }).slots).toHaveLength(5);
    expect(ownSettings(withDefaults({}))).toEqual({});
  });
  it('raises no alarm over a full week or an evening photo', () => {
    const week = buildWeek('2027-01-18', defaultSettings, []);
    const posts = week.map((d, i) => post({ id: `${i}`, date: d.date, time: d.slot!.time, format: d.slot!.format, theme: `T${i}`, status: 'posted', igId: `${i}` }));
    const full = buildWeek('2027-01-18', defaultSettings, posts);
    expect(full.every((d) => d.post?.igId)).toBe(true);
    expect(timeWarnings(full)).toEqual([]);
    expect(weekWarnings(full, posts, new Date('2027-01-24T06:00:00Z'))).toEqual([]);
  });
});

describe('a day with a reel and a photo', () => {
  it('puts each on its own place, also when the reel is missing', () => {
    const on = (posts: Post[]) => buildWeek('2027-01-18', defaultSettings, posts).filter((d) => d.date === TUE).map((d) => d.post?.id);
    expect(on([photo, reel])).toEqual(['r', 'p']);
    expect(on([photo])).toEqual([undefined, 'p']);
    expect(samePlace(TUE, defaultSettings, 'reel', 'image')).toBe(false);
    expect(samePlace('2027-01-18', defaultSettings, 'reel', 'image')).toBe(true); // Monday has one place
  });
  it('gives a carousel written for the morning its new time, but not one that went out', () => {
    const at = (p: Partial<Post>) => buildWeek(NEW_WEEK, defaultSettings, [post({ date: '2027-01-07', format: 'carousel', ...p })]).find((d) => d.date === '2027-01-07' && d.second)?.post?.time;
    expect([at({}), at({ status: 'posted', igId: '1', time: '08:10' })]).toEqual(['19:00', '08:10']);
  });
  it('writes the evening one without a good morning, and the reel with it', () => {
    const ask = (format: 'reel' | 'image') => buildRequest({ format, date: TUE, settings: defaultSettings, posts: [], ask: 'send' });
    expect(ask('reel')).toMatchObject({ time: '07:00', theme: 'Sunrise and new hope' });
    expect(ask('reel').greeting).toMatch(/^Good morning/);
    expect(ask('image')).toMatchObject({ time: '19:00', lineType: 'thought' });
    expect(`${ask('image').greeting} ${ask('image').hashtags.join(' ')}`).not.toMatch(/morning/i);
    expect(hashtagsFor(TUE, defaultSettings, 'image')).toHaveLength(5);
    expect(planSlot(TUE, defaultSettings)?.format).toBe('reel');
    expect(isRemakeDay('2027-01-20', defaultSettings)).toBe(true);
  });
  it('is written as two posts by Plan my week, each with its own row', () => {
    const jobs = batchJobs(buildWeek('2027-01-18', defaultSettings, [post({ status: 'idea', pkg: undefined })]), '2027-01-18', 'send').filter((j) => j.date === TUE);
    expect(jobs.map((j) => [j.format, j.existingId])).toEqual([['reel', 'r'], ['image', undefined]]);
  });
  it('brings back unsaved work only for the one that opens', () => {
    const work = { id: 'w', at: 1, date: TUE, format: 'image', openedId: null, base: '' } as Work;
    const open = (wants: 'reel' | 'image') => workFor([work], [], { date: TUE, story: false, fits: (f) => samePlace(TUE, defaultSettings, f, wants) })?.id;
    expect([open('image'), open('reel')]).toEqual(['w', undefined]);
  });
});

describe('Plan on such a day', () => {
  const draft = ReelDraft.parse({ id: 'd', title: 'A draft', day: TUE, createdAt: '2027-01-10T10:00:00.000Z', parts: [{ id: 'a', clip: null, seconds: 5, lines: [] }] });
  const now = (posts: Post[], patch: Partial<Now> = {}, drafts: ReelDraft[] = []): Now => ({ today: TUE, clock: '07:30', days: planDays(TUE, defaultSettings, posts, drafts), jobs: [], made: () => true, storySeen: false, waiting: 0, skipped: [], ...patch });
  const says = (n: Now) => nextSteps(n).filter((s) => s.date === TUE).map((s) => (s.kind === 'comments' ? 'comments' : `${s.kind} ${s.day.slot?.format}`));
  const out = post({ status: 'posted', igId: '1' });

  it('does the reel, its story and the comments first, then the photo; at its time the photo leads', () => {
    expect(says(now([reel, photo]))).toEqual(['post reel', 'post image']);
    expect(says(now([out, photo], { waiting: 2 }))).toEqual(['story reel', 'comments', 'post image']);
    expect(says(now([out, photo], { waiting: 2, clock: '19:00' }))).toEqual(['post image', 'story reel', 'comments']);
    expect(says(now([out, { ...photo, status: 'posted', igId: '2' }], { storySeen: true }))).toEqual([]);
  });
  it('keeps a reel draft on the reel', () => {
    expect(planDays(TUE, defaultSettings, [], [draft]).filter((d) => d.draft).map((d) => d.key)).toEqual([TUE]);
  });
  it('is only done when both are out', () => {
    const line = (posts: Post[], patch: Partial<Now> = {}) => todayLine(now(posts, { storySeen: true, ...patch }))?.text;
    expect(line([out, photo])).toBe('Your reel went out at 7:00 am');
    expect(line([out, photo], { jobs: [job(photo)] })).toBe('Your reel went out at 7:00 am. The photo goes out by itself at 7:00 pm');
    const both = [out, { ...photo, status: 'posted' as const, igId: '2' }];
    expect(line(both)).toBe('Today is done');
    expect(line([both[1]])).toBe('Your photo is out. Socia saw no reel on Instagram today');
  });
});

describe('going out at 7 in the evening', () => {
  it('knows both times', () => {
    expect([postTimeFor('07:00'), postTimeFor('19:00')]).toEqual(['07:00', '19:00']);
    expect(sevenOn(TUE, '19:00')).toBe('2027-01-19T13:30:00.000Z');
    const noon = Date.parse(`${TUE}T12:00:00+05:30`);
    expect([canWait(TUE, noon), canWait(TUE, noon, '19:00')]).toEqual([false, true]);
    expect([jobClock({ date: TUE, at: sevenOn(TUE) }), jobClock(job(photo))]).toEqual(['7:00 am', '7:00 pm']);
  });
  it('is reminded of at six, only on days that have one, and opens the photo', () => {
    const six = (posts: Post[], day = TUE) => messagesFor('tonight', day, posts, null);
    expect(six([reel])[0]).toMatchObject({ title: "Tonight's photo is not written yet · 7:00 pm", url: `/?tab=create&day=${TUE}&post=photo` });
    // The words alone do not make a photo: it asks for it, and opens it, until it is made.
    expect(six([reel, photo])[0]).toMatchObject({ title: "Tonight's photo · 7:00 pm", url: `/?tab=create&day=${TUE}&post=photo` });
    expect(six([reel, { ...photo, made: madeKey(photo)[1] }])[0]).toMatchObject({ title: "Tonight's photo · 7:00 pm", url: '/?tab=plan' });
    expect(six([{ ...photo, status: 'posted' }])).toEqual([]);
    expect(six([], '2027-01-20')).toEqual([]);
  });
  it('is not lost behind a finished reel in the reminder the night before', () => {
    expect(messagesFor('evening9', '2027-01-18', [reel], null).find((m) => m.tag === 'tomorrow')?.url).toBe(`/?tab=create&day=${TUE}&post=photo`);
    expect(messagesFor('evening9', '2027-01-18', [reel, photo], null).filter((m) => m.tag === 'tomorrow')).toEqual([]);
  });
});

describe('the numbers on top of Plan', () => {
  const account = [{ day: '2027-01-12', followers: 61_500 }, { day: '2027-01-19', followers: 61_620 }];
  it('counts followers over a week, views of seven days, and this week against its plan', () => {
    const posts = [
      post({ id: 'a', date: '2027-01-18', status: 'posted', stats: { views: 3000 } }),
      post({ id: 'b', status: 'posted', stats: { views: 1200 } }),
      post({ id: 'c', status: 'posted', format: 'image', stats: { views: 800 } }),
      post({ id: 'd', date: '2027-01-14', status: 'posted', stats: { views: 5000 } }),
      post({ id: 'e', date: '2027-01-12', status: 'posted', stats: { views: 9999 } }), // too long ago
      post({ id: 'f', date: '2027-01-20', status: 'ready' }),
    ];
    expect(keyNumbers(posts, account, defaultSettings, TUE)).toEqual({ followers: 61_620, followerChange: 120, views: 10_000, posts: 4, reels: { made: 2, planned: 7 }, photos: { made: 1, planned: 2 } });
  });
  it('says nothing it does not know', () => {
    expect(keyNumbers([], [account[1]], defaultSettings, TUE)).toMatchObject({ followers: 61_620, followerChange: null, views: 0 });
    expect(keyNumbers([], [], defaultSettings, TUE).followers).toBeNull();
    expect(slotsOn('2026-12-29', defaultSettings)).toEqual([]);
  });
});
