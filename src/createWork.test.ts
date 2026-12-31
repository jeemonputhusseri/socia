import { describe, expect, it } from 'vitest';
import { baseOf, dropWork, keepWork, postToOpen, readWorks, workFor, type Work } from './createWork';
import { tooMany } from './madeFiles';
import { defaultSettings } from './settings';
import { sampleReel } from '../netlify/lib/sample';
import { readKept, writeKept } from './kept';
import type { Post } from './db';

const TODAY = '2027-01-01';
const box = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), size: () => m.size };
};
const post = (p: Partial<Post>): Post => ({ id: 'sun', date: '2027-01-03', time: '07:00', format: 'reel', theme: 'Calm', status: 'idea', caption: 'Keep smiling.', created_at: '', updated_at: '', deleted_at: null, ...p });
const work = (w: Partial<Work>): Work => ({ id: 'a', at: 1, date: '2027-01-03', format: 'reel', mode: 'socia', idea: 'rain on the window', quote: '', quoteBy: '', lineType: null, fromIdea: null, remakeOf: '', pkg: null, caption: '', draftAsk: null, openedId: null, base: '', ...w });

describe('work kept in Create', () => {
  it('comes back, newest first, until its day has passed or it is let go', () => {
    const s = box();
    keepWork(work({ id: 'old', date: '2026-12-31' }), '2026-12-30', s);
    keepWork(work({ id: 'a' }), TODAY, s);
    keepWork(work({ id: 'b', at: 2 }), TODAY, s);
    expect(readWorks(TODAY, s).map((w) => w.id)).toEqual(['b', 'a']);
    dropWork('b', TODAY, s);
    expect(readWorks(TODAY, s).map((w) => w.id)).toEqual(['a']);
  });
  it('keeps nothing when nothing is written', () => {
    const s = box();
    keepWork(work({}), TODAY, s);
    keepWork(work({ idea: '  ' }), TODAY, s);
    expect(readWorks(TODAY, s)).toEqual([]);
  });
  it('is not stopped by a broken store', () => {
    expect(readWorks(TODAY, { getItem: () => 'not json', setItem: () => {} })).toEqual([]);
  });

  const sun = post({});
  const changed = work({ openedId: 'sun', base: baseOf(sun), caption: 'Keep smiling today.' });
  it('brings back your changes to a draft when that draft opens, and no others', () => {
    expect(workFor([changed], [sun], { date: sun.date, story: false, opens: sun })?.id).toBe('a');
    expect(workFor([work({})], [sun], { date: sun.date, story: false, opens: sun })).toBeUndefined();
    expect(workFor([changed], [sun], { date: '2027-01-04', story: false })).toBeUndefined();
    expect(workFor([changed], [sun])?.id).toBe('a');
  });
  it('never covers a post that went out, was removed, or was saved again elsewhere', () => {
    for (const now of [post({ status: 'posted' }), post({ deleted_at: 'x' }), post({ caption: 'Written again by Replan.' })]) expect(workFor([changed], [now])).toBeUndefined();
  });
});

describe('typed text', () => {
  it('is kept until it is sent or emptied', () => {
    const s = box();
    writeKept('todo', 'call the printer', '', s);
    expect(readKept('todo', '', s)).toBe('call the printer');
    writeKept('todo', '', '', s);
    expect(s.size()).toBe(0);
    expect(readKept('todo', '', s)).toBe('');
  });
});

describe('the post a reminder opens', () => {
  const draft = post({ pkg: sampleReel });
  it('is the one written for that day, the Ready one first', () => {
    expect(postToOpen([draft], [], defaultSettings, draft.date)?.id).toBe('sun');
    expect(postToOpen([draft, post({ id: 'ready', status: 'ready', pkg: sampleReel })], [], defaultSettings, draft.date)?.id).toBe('ready');
    for (const p of [post({}), post({ pkg: sampleReel, status: 'posted' }), post({ pkg: sampleReel, format: 'story' }), post({ pkg: sampleReel, deleted_at: 'x' })]) expect(postToOpen([p], [], defaultSettings, p.date)).toBeUndefined();
  });
  it('is the reel or the photo on a day with both, as the reminder asked', () => {
    const tue = '2027-01-05';
    const both = [post({ date: tue, pkg: sampleReel }), post({ id: 'photo', date: tue, time: '19:00', format: 'image', status: 'ready', pkg: sampleReel })];
    expect(postToOpen(both, [], defaultSettings, tue)?.id).toBe('sun');
    expect(postToOpen(both, [], defaultSettings, tue, 'image')?.id).toBe('photo');
    expect(postToOpen(both.slice(0, 1), [], defaultSettings, tue, 'image')).toBeUndefined();
  });
  it('gives way to changes that were left in Create', () => {
    expect(postToOpen([draft], [work({ pkg: sampleReel, openedId: 'sun', base: baseOf(draft) })], defaultSettings, draft.date)).toBeUndefined();
    expect(postToOpen([draft], [work({ pkg: sampleReel })], defaultSettings, draft.date)?.id).toBe('sun');
    // Another idea typed for it, and not written: the post still opens.
    expect(postToOpen([draft], [work({ idea: 'tea', openedId: 'sun', base: baseOf(draft) })], defaultSettings, draft.date)?.id).toBe('sun');
  });
});

describe('finished videos on this phone', () => {
  it('lets the oldest go when there are too many', () => {
    expect(tooMany([{ url: 'a', at: 1 }, { url: 'c', at: 3 }, { url: 'b', at: 2 }], 2)).toEqual(['a']);
  });
});
