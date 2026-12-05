import { describe, expect, it } from 'vitest';
import { explainPost, standout } from './why';
import type { Post } from './db';

let n = 0;
const reel = (date: string, stats: Post['stats'], extra: Partial<Post> = {}): Post => ({
  id: `p${n++}`, date, time: '07:00', format: 'reel', theme: 'Calm slow morning', status: 'posted',
  firstLine: 'Let the quiet morning hold you a little longer today.', ask: 'send', stats,
  created_at: '', updated_at: '', deleted_at: null, ...extra,
});

describe('why a post did well', () => {
  const usual = [1, 2, 3, 4].map((i) => reel(`2026-12-0${i}`, { views: 2000, shares: 14, saves: 6, likes: 120, watchMs: 4000 }));
  it('names shares as the reason when they jump', () => {
    const star = reel('2026-12-05', { views: 9000, shares: 270, saves: 30, likes: 560, watchMs: 4200 }, { theme: 'Reframe a weakness', time: '19:30' });
    const w = explainPost(star, [...usual, star]);
    expect(w.verdict).toBe('standout');
    expect(w.summary).toMatch(/^4\.5× your usual views\. The main reason: shares per 1,000 views was 4.3× usual/);
    expect(w.traits.join(' ')).toMatch(/19:30.*around 07:00/);
    expect(w.traits.join(' ')).toMatch(/none of your other recent posts used/);
    expect(standout([...usual, star], '2026-12-06')?.id).toBe(star.id);
  });
  it('explains a weak post by its weakest rate, and waits for enough posts', () => {
    const weak = reel('2026-12-05', { views: 900, shares: 6, saves: 3, likes: 50, watchMs: 2400 });
    expect(explainPost(weak, [...usual, weak]).summary).toMatch(/0\.5× your usual views\. The main reason: average watch time was only 0\.6× usual/);
    expect(explainPost(weak, [usual[0], weak]).verdict).toBe('unknown');
  });
});
