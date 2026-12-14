import { describe, expect, it } from 'vitest';
import { featureOf, mergeProblems } from './problems';
import { readProblems } from '../netlify/lib/problems';

describe('recent problems', () => {
  it('names the feature from the server address', () => {
    expect(featureOf('/api/comments?refresh=1')).toBe('Comments');
    expect(featureOf('https://socia-jp.netlify.app/.netlify/functions/review-background')).toBe('Review (background)');
  });

  it('keeps one copy of a failure seen by both logs, newest first, last 14 days', () => {
    const now = Date.parse('2026-12-14T12:00:00Z');
    const server = [{ at: '2026-12-14T10:00:00Z', where: 'Create', message: 'Gemini is busy right now' }];
    const local = [
      { at: '2026-12-14T10:00:20Z', where: 'Create', message: 'Gemini is busy right now' },
      { at: '2026-12-14T11:00:00Z', where: 'Comments', message: 'No connection to the server' },
      { at: '2026-11-01T10:00:00Z', where: 'Old', message: 'old' },
    ];
    const out = mergeProblems(local, server, now);
    expect(out.map((p) => p.where)).toEqual(['Comments', 'Create']);
  });

  it('reads stored server rows, skipping broken ones', () => {
    const rows = [{ value: '{"at":"2026-12-14T09:00:00Z","where":"Idea","message":"x"}' }, { value: 'nope' }, { value: '{"at":"2026-12-14T10:00:00Z","where":"Ask","message":"y"}' }];
    expect(readProblems(rows).map((p) => p.where)).toEqual(['Ask', 'Idea']);
  });
});
