import { describe, expect, it } from 'vitest';
import { needsYou, shortWarning } from './needs';
import { defaultSettings, type Settings } from './settings';
import type { Post } from './db';

const calm: Settings = { ...defaultSettings, todos: [], profileSetup: { pinned: true, highlight: true }, lastReview: '2026-12-27', accountCheck: '2027-01' };
const ids = (today: string, settings: Settings, o: { thisWeek?: boolean; posts?: Post[]; warnings?: string[] } = {}) =>
  needsYou({ today, thisWeek: o.thisWeek ?? true, settings, posts: o.posts ?? [], warnings: o.warnings ?? [] }).map((n) => n.id);

describe('needs you', () => {
  it('is empty when nothing waits', () => {
    expect(ids('2027-02-03', { ...calm, accountCheck: '2027-02' })).toEqual([]);
  });

  it('lists what waits, warnings first and reading last', () => {
    const s: Settings = { ...calm, lastReview: null, profileSetup: undefined, accountCheck: undefined, todos: [{ id: 'a', text: 'Change the bio', due: '2026-12-20' }] };
    expect(ids('2026-12-27', s, { warnings: ['Nothing is written for the next 3 days. Use Plan my week, or write one now.'] })).toEqual(['warning', 'review', 'todo', 'festival', 'profile']);
    expect(ids('2027-01-03', { ...calm, accountCheck: undefined })).toEqual(['festival', 'account', 'recap']);
  });

  it('counts the jobs in one line and says how many are late', () => {
    const todos = [{ id: 'a', text: 'Later', due: '2027-01-20' }, { id: 'b', text: 'Change the bio', due: '2026-12-20' }, { id: 'c', text: 'Done', doneAt: 'x' }];
    const line = needsYou({ today: '2026-12-27', thisWeek: true, settings: { ...calm, todos }, posts: [], warnings: [] }).find((n) => n.id === 'todo')!;
    expect(line.title).toBe('2 jobs on your list');
    expect(line.detail).toBe('1 late · First: Change the bio');
    expect(line.urgent).toBe(true);
  });

  it('drops the festival once something is written for it', () => {
    const post = { id: 'p', date: '2027-01-01', time: '07:00', format: 'reel', theme: 'x', status: 'idea', created_at: '', updated_at: '', deleted_at: null } as Post;
    expect(ids('2026-12-28', calm)).toContain('festival');
    expect(ids('2026-12-28', calm, { posts: [post] })).not.toContain('festival');
    expect(ids('2026-12-28', calm, { posts: [{ ...post, status: 'empty' }] })).toContain('festival');
  });

  it('shows only its warnings for another week', () => {
    expect(ids('2026-12-27', { ...calm, lastReview: null }, { thisWeek: false, warnings: ['Two hard-day posts less than 14 days apart.'] })).toEqual(['warning']);
  });

  it('cuts a warning to its first sentence, never inside a time or a number', () => {
    expect(shortWarning('1 post this week went out outside 6:30 to 7:15am (Sat 8:10am). On-time reels got more.')).toEqual({ title: '1 post this week went out outside 6:30 to 7:15am (Sat 8:10am).', detail: 'On-time reels got more.' });
    expect(shortWarning('2 carousels in December. They did 0.28x your usual.').title).toBe('2 carousels in December.');
    expect(shortWarning('Two hard-day posts less than 14 days apart.')).toEqual({ title: 'Two hard-day posts less than 14 days apart.' });
  });
});
