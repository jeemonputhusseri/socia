import { describe, expect, it } from 'vitest';
import { askContext } from './askContext';
import { defaultSettings } from './settings';
import type { Post } from './db';

const post = (date: string, views: number, extra: Partial<Post> = {}): Post => ({
  id: date, date, time: '07:00', format: 'reel', theme: 'Calm slow morning', status: 'posted', ask: 'send',
  firstLine: 'Let the quiet morning hold you a little longer.', stats: { views, shares: 20, saves: 5, likes: 100, watchMs: 4800 },
  created_at: '', updated_at: '', deleted_at: null, ...extra,
});

describe('what Jamzy knows', () => {
  const posts = ['2026-11-28', '2026-11-30', '2026-12-02', '2026-12-04'].map((d, i) => post(d, 2000 + i * 500));
  const comments = {
    ok: true,
    posts: [{ mediaId: 'm1', permalink: null, firstLine: 'Let the quiet morning', postedAt: '', waiting: [{ id: 'c1', lastId: 'c1', text: 'secret words from meera', username: 'meera_k', timestamp: '', likeCount: 0 }] }],
    totals: { fromOthers: 5, replied: 4, waiting: 1, followUps: 0 },
  };
  const text = askContext(posts, { ...defaultSettings, pageName: 'life.is.beautiful_._' }, '2026-12-05', { comments });

  it('includes the page, the plan, the posts with numbers and the targets', () => {
    expect(text).toContain('PAGE: @life.is.beautiful_._');
    expect(text).toContain('THIS WEEK:');
    expect(text).toContain('2026-12-04 Fri 07:00 reel');
    expect(text).toContain('3500 views');
    expect(text).toContain('4.8s watch');
    expect(text).toContain('PLAYBOOK TARGETS');
    expect(text).toContain('COMMENTS: 1 new waiting');
  });
  it('never includes commenters’ names or their words', () => {
    expect(text).not.toContain('meera');
    expect(text).not.toContain('secret words');
  });
  it('stays small enough to send', () => {
    expect(text.length).toBeLessThan(24001);
  });
});
