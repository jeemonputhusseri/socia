import { describe, expect, it } from 'vitest';
import type { Post } from './db';
import { againstUsual, byMonth, findPosts, mostViews } from './logRows';

const post = (id: string, date: string, x: Partial<Post> = {}): Post => ({
  id, date, time: '07:00', format: 'reel', theme: 'Calm', status: 'posted', firstLine: `Line ${id}`,
  created_at: '', updated_at: '', deleted_at: null, ...x,
});
const ids = (l: Post[]) => l.map((p) => p.id);

describe('the Log list', () => {
  const rows = [
    post('a', '2026-12-30', { firstLine: 'Smile, a fresh cup.', hashtags: ['#goodmorning'], stats: { views: 9000 } }),
    post('b', '2026-12-02', { screenText: 'Every sunrise\nis a new page', firstLine: 'Good morning', format: 'carousel', theme: 'Joy' }),
    post('c', '2026-11-20', { format: 'image', stats: { views: 12000 } }),
  ];
  it('finds a post by its words, theme, kind, hashtag or month, in any order', () => {
    expect(ids(findPosts(rows, 'CUP smile'))).toEqual(['a']);
    expect(ids(findPosts(rows, 'sunrise is'))).toEqual(['b']);
    expect(ids(findPosts(rows, 'joy'))).toEqual(['b']);
    expect(ids(findPosts(rows, 'photo november'))).toEqual(['c']);
    expect(ids(findPosts(rows, '#goodmorning'))).toEqual(['a']);
    expect(findPosts(rows, 'nothing like it')).toEqual([]);
    expect(findPosts(rows, '  ')).toBe(rows);
  });
  it('puts the most viewed first and leaves out posts without numbers', () => {
    expect(ids(mostViews(rows))).toEqual(['c', 'a']);
    expect(ids(rows)).toEqual(['a', 'b', 'c']);
  });
  it('groups by month and opens only enough of the newest ones', () => {
    const many = [post('n', '2027-01-01'), ...Array.from({ length: 14 }, (_, i) => post(`d${i}`, '2026-12-10')), post('o', '2026-11-01')];
    expect(byMonth(many).map((g) => [g.month, g.posts.length, g.open])).toEqual([['2027-01', 1, true], ['2026-12', 14, true], ['2026-11', 1, false]]);
    expect(byMonth([])).toEqual([]);
  });
  it('says nothing against usual with too few posts to compare', () => {
    expect(againstUsual(rows[0], rows)).toBeNull();
    const five = Array.from({ length: 5 }, (_, i) => post(`u${i}`, '2026-12-10', { stats: { views: 6000 } }));
    expect(againstUsual(rows[0], [...five, rows[0]])).toBe(1.5);
  });
});
