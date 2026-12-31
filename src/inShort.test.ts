import { describe, expect, it } from 'vitest';
import type { Insight } from './analytics';
import type { Post } from './db';
import { inShort } from './inShort';

const win: Insight = { text: 'Posts asking "Save this for…": 1.4× your usual across 9 posts', tone: 'good', lift: 1.4 };
const weak: Insight = { text: 'Joy posts: 0.6× your usual across 8 posts', tone: 'warn', lift: 0.6 };
const base = { days: 30, followers: 61600, change: 480, best: null, now: [], longer: [] };

describe('Numbers in short', () => {
  it('says who came and who left', () => {
    expect(inShort(base).people).toEqual({ text: '480 followers gained in 30 days', under: '61,600 followers now', tone: 'good' });
    expect(inShort({ ...base, change: -1 }).people).toMatchObject({ text: '1 follower lost in 30 days', tone: 'bad' });
    expect(inShort({ ...base, change: 0 }).people.text).toBe('No change in followers in 30 days');
    expect(inShort({ ...base, change: null }).people.text).toBe('61,600 followers');
    expect(inShort({ ...base, change: null, followers: null }).people.text).toBe('Not known yet');
  });
  it('names the best post', () => {
    const post = { theme: 'Calm', firstLine: 'Smile.' } as Post;
    expect(inShort({ ...base, best: { post, views: '20K', ratio: 1.84 } }).best).toEqual({ text: 'Smile.', under: '20K views, 1.8× your usual' });
    expect(inShort({ ...base, best: { post, views: '20K', ratio: null } }).best?.under).toBe('20K views');
  });
  it('says what to do more of, from the last 90 days when the period cannot tell', () => {
    expect(inShort({ ...base, now: [weak, win], longer: [] }).more).toEqual({ text: 'Posts asking "Save this for…"', under: '1.4× your usual across 9 posts', tone: 'good' });
    expect(inShort({ ...base, now: [weak], longer: [win] }).more.under).toBe('1.4× your usual across 9 posts, in the last 90 days');
    expect(inShort({ ...base, now: [weak], longer: [weak] }).more).toMatchObject({ text: 'Keep the mix as it is', tone: 'muted' });
  });
});
