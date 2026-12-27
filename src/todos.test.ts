import { describe, expect, it } from 'vitest';
import { dueLabel, openTodos, STUDY_TODOS, withTodos } from './todos';

describe('to do list', () => {
  it('seeds the study jobs once and keeps what is already there', () => {
    const once = withTodos(undefined);
    expect(once).toHaveLength(STUDY_TODOS.length);
    const ticked = once.map((t) => (t.id === 'study-bio' ? { ...t, doneAt: '2026-12-19T10:00:00Z' } : t));
    const twice = withTodos([...ticked, { id: 'own-1', text: 'Mine' }]);
    expect(twice).toHaveLength(STUDY_TODOS.length + 1);
    expect(twice.find((t) => t.id === 'study-bio')?.doneAt).toBe('2026-12-19T10:00:00Z');
  });

  it('gives an open seeded job the current wording, and leaves a done one as it was', () => {
    const open = withTodos([{ id: 'study-name', text: 'old', copy: 'Life is Beautiful | Good Morning Quotes ☀️' }]);
    expect(open.find((t) => t.id === 'study-name')?.copy).toBe('Life is Beautiful | Good Morning & Life Quotes ☀️');
    const done = withTodos([{ id: 'study-name', text: 'old', copy: 'old name', doneAt: 'x' }]);
    expect(done.find((t) => t.id === 'study-name')?.copy).toBe('old name');
  });

  it('puts away retired jobs that were still open, and keeps done ones', () => {
    const list = withTodos([{ id: 'house-billing', text: 'Google billing' }]);
    expect(list.find((t) => t.id === 'house-billing')?.deletedAt).toBeTruthy();
    expect(list.some((t) => t.id === 'house-anthropic')).toBe(true);
    const done = withTodos([{ id: 'house-billing', text: 'Google billing', doneAt: 'x' }]);
    expect(done.find((t) => t.id === 'house-billing')?.deletedAt).toBeUndefined();
  });

  it('puts away the token job, which the server does itself', () => {
    expect(openTodos(withTodos([{ id: 'house-token', text: 'Refresh the Instagram token', due: '2027-01-20' }])).some((t) => t.id === 'house-token')).toBe(false);
  });

  it('lists open jobs soonest first, undated last, and leaves out done and removed ones', () => {
    const list = [
      { id: 'a', text: 'no date' },
      { id: 'b', text: 'later', due: '2027-01-20' },
      { id: 'c', text: 'soon', due: '2026-12-20' },
      { id: 'd', text: 'done', due: '2026-12-19', doneAt: 'x' },
      { id: 'e', text: 'removed', deletedAt: 'x' },
    ];
    expect(openTodos(list).map((t) => t.id)).toEqual(['c', 'b', 'a']);
  });

  it('says when each is due', () => {
    expect(dueLabel('2026-12-19', '2026-12-19')).toEqual({ text: 'Today', late: false });
    expect(dueLabel('2026-12-20', '2026-12-19')).toEqual({ text: 'Tomorrow', late: false });
    expect(dueLabel('2027-01-20', '2026-12-19')).toEqual({ text: 'By Wed 20 Jan', late: false });
    expect(dueLabel('2026-12-17', '2026-12-19')).toEqual({ text: '2 days late', late: true });
    expect(dueLabel(undefined, '2026-12-19')).toBeNull();
  });

  it('keeps the copy texts to the voice rules: no long dashes', () => {
    for (const t of STUDY_TODOS) expect(`${t.text} ${t.detail ?? ''} ${t.copy ?? ''}`).not.toMatch(/[—–]/);
  });
});
