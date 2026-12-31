import { describe, expect, it } from 'vitest';
import { reconcile, unlinkStories, type IgMediaRow } from './stats';
import { sampleReel } from '../netlify/lib/sample';
import type { Post } from './db';

const story: IgMediaRow = {
  id: 'story1',
  posted_at: '2026-12-09T01:35:00+0000',
  media_type: 'IMAGE',
  product_type: 'STORY',
  permalink: 'https://www.instagram.com/stories/x/story1',
  first_line: null,
  views: 200,
  reach: 180,
  likes: null,
  comments: null,
  shares: 1,
  saves: null,
  insights_at: '2026-12-09T17:30:00Z',
};

const planned: Post = {
  id: 'p1',
  date: '2026-12-09',
  time: '07:00',
  format: 'reel',
  theme: 'Calm',
  status: 'ready',
  firstLine: 'A planned reel line',
  caption: 'A planned reel line\n\nBody.',
  pkg: sampleReel,
  created_at: '',
  updated_at: '',
  deleted_at: null,
} as unknown as Post;

describe('unlinkStories', () => {
  it('undoes what an older app did: a story taken for the day’s planned reel', () => {
    // The old app matched the story by date (one planned post that day).
    const [wrong] = reconcile([planned], [{ ...story, product_type: 'FEED', media_type: 'VIDEO' }]);
    expect(wrong.status).toBe('posted');
    expect(wrong.prePostStatus).toBe('ready');

    const [fixed] = unlinkStories([wrong as Post], new Set(['story1']));
    expect(fixed.status).toBe('ready');
    expect(fixed.igId).toBeUndefined();
    expect(fixed.stats).toBeUndefined();
    expect(fixed.permalink).toBeUndefined();
    expect(fixed.postedCaption).toBeUndefined();
  });

  it('falls back to a draft when the old status was never recorded', () => {
    const wrong = { ...planned, status: 'posted', igId: 'story1', stats: { views: 200 } } as Post;
    expect(unlinkStories([wrong], new Set(['story1']))[0].status).toBe('idea');
  });

  it('removes an Untagged post that was made from a story, and leaves real posts alone', () => {
    const untagged = { ...planned, id: 'ig-story1', igId: 'story1', theme: 'Untagged', status: 'posted' } as Post;
    const real = { ...planned, id: 'p2', igId: 'reel9', status: 'posted' } as Post;
    const out = unlinkStories([untagged, real], new Set(['story1']));
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('ig-story1');
    expect(out[0].deleted_at).toBeTruthy();
  });

  it('a story never links to a post in the current reconcile', () => {
    expect(reconcile([planned], [story])).toEqual([]);
  });
});
