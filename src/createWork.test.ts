import { describe, expect, it } from 'vitest';
import { baseOf, dropWork, keepWork, readWorks, workFor, type Work } from './createWork';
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
