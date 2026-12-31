import { describe, expect, it } from 'vitest';
import { commentPing, messagesFor, slotForIstTime } from './notify';
import { defaultSettings } from '../../src/settings';
import { madeKey } from '../../src/made';
import { sampleReel } from './sample';
import type { Post } from '../../src/db';
import type { CreateResponse } from '../../src/contracts';

const pkg = { kind: 'story', frames: [{ type: 'plain', image: 'x', placement: 'y' }] } as CreateResponse;
const post = (p: Partial<Post> & Pick<Post, 'date'>): Post => ({
  id: `${p.date}-${p.format ?? 'reel'}-${p.time ?? '07:00'}`,
  time: '07:00',
  format: 'reel',
  theme: 'x',
  status: 'ready',
  created_at: '',
  updated_at: '',
  deleted_at: null,
  ...p,
});

const MON = '2026-11-30'; // reel slot, 07:00
const titles = (...args: Parameters<typeof messagesFor>) => messagesFor(...args).map((m) => m.title);

describe('slotForIstTime', () => {
  it('maps the scheduled runs; 6pm is the week on Sunday and tonight’s photo on other days', () => {
    expect(slotForIstTime(6, 15, 1)).toBe('morning');
    expect(slotForIstTime(18, 0, 0)).toBe('sunday');
    expect(slotForIstTime(18, 0, 3)).toBe('tonight');
    expect(slotForIstTime(20, 0, 3)).toBe('evening8');
    expect(slotForIstTime(21, 0, 3)).toBe('evening9');
  });
});

describe('6:15am', () => {
  it('says Ready only once the video is made, or that a draft waits, or that the slot is empty', () => {
    const ready = post({ date: MON, firstLine: 'Hello world line', pkg: sampleReel });
    const [, words] = madeKey(ready);
    const say = (made?: string) => messagesFor('morning', MON, [{ ...ready, made }], null)[0];
    expect(say(words)).toMatchObject({ title: "Today's reel is Ready · 07:00", body: 'Hello world line', url: `/?tab=create&day=${MON}` });
    for (const made of [undefined, 'older words']) expect(say(made)).toMatchObject({ title: "Today's words are done · 07:00", body: 'Make the video if you have not yet: Hello world line' });
    expect(titles('morning', MON, [post({ date: MON, status: 'idea', pkg })], null)).toEqual(["Today's draft is waiting · 07:00"]);
    expect(titles('morning', MON, [], null)).toEqual(["Today's slot is empty · 07:00"]);
  });
  it('stays quiet on rest days, after posting, or when switched off', () => {
    expect(messagesFor('morning', '2026-12-01', [], null)).toEqual([]); // Tuesday: rest
    expect(messagesFor('morning', MON, [post({ date: MON, status: 'posted' })], null)).toEqual([]);
    expect(messagesFor('morning', MON, [], { notify: { ...defaultSettings.notify, today: false } })).toEqual([]);
  });
});

describe('a tap on a writing reminder', () => {
  const url = (...args: Parameters<typeof messagesFor>) => messagesFor(...args)[0].url;
  it('opens the day it speaks of, so the draft that waits is the one you see', () => {
    expect(url('morning', MON, [post({ date: MON, status: 'idea', pkg })], null)).toBe(`/?tab=create&day=${MON}`);
    expect(url('morning', MON, [], null)).toBe(`/?tab=create&day=${MON}`);
    expect(url('evening9', '2026-11-29', [post({ date: MON, status: 'idea', pkg })], null)).toBe(`/?tab=create&day=${MON}`);
    expect(url('evening9', '2026-11-29', [], null)).toBe(`/?tab=create&day=${MON}`);
  });
});

describe('a day with a reel draft', () => {
  const reels = [{ title: 'Good morning, 2027', day: MON }];
  it('is reminded of the reel, on Plan, and not of the other draft', () => {
    const posts = [post({ date: MON, status: 'idea', pkg })];
    for (const [slot, today] of [['morning', MON], ['evening9', '2026-11-29']] as const) {
      const [m, ...more] = messagesFor(slot, today, posts, null, { reels });
      expect(more).toEqual([]);
      expect(m.body).toContain('Good morning, 2027');
      expect(m.url).toBe('/?tab=plan');
    }
  });
  it('is over once a post went out, and leaves other days alone', () => {
    expect(titles('morning', MON, [post({ date: MON, status: 'posted' })], null, { reels })).toEqual([]);
    expect(titles('morning', '2026-12-02', [], null, { reels })[0]).toMatch(/empty/);
  });
});

describe('Sunday 6pm', () => {
  it("counts next week's open reels and stickers", () => {
    const sun = '2026-11-29';
    expect(messagesFor('sunday', sun, [], null)[0].body).toBe('Next week has 5 posts and 3 story stickers open. One tap writes the drafts.');
    const planned = ['2026-11-30', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06'].map((date) => post({ date }));
    const stories = ['2026-11-30', '2026-12-02', '2026-12-04'].map((date) => post({ date, format: 'story', pkg }));
    // Nothing left to plan; 29 Nov falls between 2-week reviews, so only the weekly recap remains.
    expect(titles('sunday', sun, [...planned, ...stories], null)).toEqual(['Your week in numbers']);
    expect(titles('sunday', '2026-12-13', [...planned, ...stories], null)).not.toContain('Your week in numbers');
  });
});

describe('evenings', () => {
  it('reminds about comments only after an evening post', () => {
    expect(titles('evening8', MON, [post({ date: MON, time: '19:30', status: 'posted' })], null)).toEqual(['Check comments on tonight’s post']);
    expect(titles('evening8', MON, [post({ date: MON, time: '07:00', status: 'posted' })], null)).toEqual([]);
  });
  it("at 9pm, flags tomorrow's empty slot or unreviewed draft", () => {
    const sun = '2026-11-29';
    expect(titles('evening9', sun, [], null)).toEqual(["Tomorrow's slot is still empty"]);
    expect(titles('evening9', sun, [post({ date: MON, status: 'idea', pkg })], null)).toEqual(["Tomorrow's draft isn't Ready yet"]);
    expect(titles('evening9', sun, [post({ date: MON })], null)).toEqual([]);
    expect(titles('evening9', '2026-11-30', [], null)).toEqual([]); // Tuesday is a rest day
  });
});

describe('review Sundays', () => {
  it('adds "Your 2-week review is ready" at 6pm on a review Sunday, until it is done', () => {
    expect(titles('sunday', '2026-12-13', [], null)).toContain('Your 2-week review is ready');
    expect(titles('sunday', '2026-12-20', [], null)).not.toContain('Your 2-week review is ready');
    expect(titles('sunday', '2026-12-13', [], { lastReview: '2026-12-13' })).not.toContain('Your 2-week review is ready');
  });
});

describe('playbook reminders', () => {
  it('7:30 and 8:30am comment checks only after a morning post', () => {
    expect(titles('morning730', MON, [post({ date: MON, status: 'posted' })], null)).toEqual(['Reply to the first comments']);
    expect(titles('morning830', MON, [post({ date: MON, status: 'posted' })], null)).toEqual(['Second comment check']);
    expect(titles('morning730', MON, [post({ date: MON, time: '19:30', status: 'ready' })], null)).toEqual([]);
    expect(slotForIstTime(7, 30, 1)).toBe('morning730');
    expect(slotForIstTime(8, 30, 1)).toBe('morning830');
  });
  it('6:15am adds the gap warning after 2 days without a post', () => {
    const sat = post({ date: '2026-11-28', status: 'posted' });
    const msgs = messagesFor('morning', MON, [sat], null);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toMatch(/2 days since your last post/);
    // On a rest day it comes on its own.
    expect(titles('morning', '2026-12-01', [post({ date: '2026-11-29', status: 'posted' })], null)).toEqual(['2 days since your last post']);
  });
});

describe('comments waiting and the 7:05 story', () => {
  it('says how many comments wait and opens Comments; quiet at 0; plain reminder when unknown', () => {
    const msgs = messagesFor('morning730', MON, [post({ date: MON, status: 'posted' })], null, { waitingComments: 3 });
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ title: '3 comments waiting for a reply', url: '/?tab=comments' });
    expect(titles('evening8', '2026-12-01', [], null, { waitingComments: 1 })).toEqual(['1 comment waiting for a reply']);
    expect(titles('morning830', MON, [post({ date: MON, status: 'posted' })], null, { waitingComments: 0 })).toEqual([]);
    expect(titles('morning730', MON, [post({ date: MON, status: 'posted' })], null, { waitingComments: null })).toEqual(['Reply to the first comments']);
    expect(titles('morning730', MON, [], { notify: { ...defaultSettings.notify, comments: false } }, { waitingComments: 3 })).toEqual([]);
  });
  it('7:05am: reshare to story with the day sticker, until Story done', () => {
    expect(slotForIstTime(7, 5, 1)).toBe('story705');
    const msgs = messagesFor('story705', MON, [post({ date: MON, status: 'posted' })], null);
    expect(msgs[0]).toMatchObject({ title: "Reshare today's reel to your story", tag: 'story' });
    expect(msgs[0].body).toContain('Coffee or tea');
    expect(messagesFor('story705', MON, [post({ date: MON, status: 'posted', storyTier: 'minimum' })], null)[0].body).toBe('One tap: share the post to your story.');
    expect(titles('story705', MON, [post({ date: MON, status: 'posted', storyDone: true })], null)).toEqual([]);
    expect(titles('story705', MON, [post({ date: MON, status: 'empty' })], null)).toEqual([]);
    expect(titles('story705', MON, [post({ date: MON, status: 'posted' })], { notify: { ...defaultSettings.notify, story: false } })).toEqual([]);
  });
});

describe('comment pings', () => {
  it('pings at most twice a day, and only for comments no ping covered', () => {
    const a = commentPing(null, MON, ['1', '2']);
    expect(a.ping).toBe(true);
    const b = commentPing(a.next, MON, ['1', '2']);
    expect(b.ping).toBe(false); // nothing new
    const c = commentPing(b.next, MON, ['1', '2', '3']);
    expect(c.ping).toBe(true);
    expect(commentPing(c.next, MON, ['4']).ping).toBe(false); // already pinged twice today
    expect(commentPing(c.next, '2026-12-01', ['1']).ping).toBe(true); // a new day starts over
    expect(commentPing(null, MON, []).ping).toBe(false);
  });
});
