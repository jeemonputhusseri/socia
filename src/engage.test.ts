import { describe, expect, it } from 'vitest';
import { firstOnes, readEngage } from './comments';
import { postAge } from './components/EngageSection';

describe('readEngage', () => {
  it('reads options, the post and the note', () => {
    const post = { id: '9', caption: 'Hi', mediaType: 'IMAGE', timestamp: '2026-12-19T01:00:00+0000' };
    expect(readEngage({ comment: 'a', options: ['a', 'b'], post, note: '' })).toEqual({ options: ['a', 'b'], post });
    expect(readEngage({ comment: 'a', post: null, note: 'Needs a token' })).toEqual({ options: ['a'], post: null, note: 'Needs a token' });
    expect(readEngage(null)).toEqual({ options: [], post: null });
  });
});

describe('postAge', () => {
  const now = new Date('2026-12-20T06:00:00Z');
  it('says how old their post is', () => {
    expect(postAge('2026-12-20T05:30:00Z', now)).toBe('just now');
    expect(postAge('2026-12-20T01:00:00Z', now)).toBe('5h ago');
    expect(postAge('2026-12-19T03:00:00Z', now)).toBe('yesterday');
    expect(postAge('2026-12-16T03:00:00Z', now)).toBe('4 days ago');
    expect(postAge('nonsense', now)).toBe('');
  });
});

describe('the first comments of a long list', () => {
  const post = (id: string, n: number) => ({ mediaId: id, permalink: null, firstLine: null, postedAt: '', waiting: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, text: 'x', username: 'a', timestamp: '', likeCount: 0 })) });
  const ids = (n: number) => firstOnes([post('a', 3), post('b', 4), post('c', 1)], n).map((p) => p.waiting.map((c) => c.id).join(' '));
  it('counts over the posts, and leaves out a post with none of them', () => {
    expect(ids(5)).toEqual(['a0 a1 a2', 'b0 b1']);
    expect(ids(3)).toEqual(['a0 a1 a2']);
    expect(ids(20)).toEqual(['a0 a1 a2', 'b0 b1 b2 b3', 'c0']);
  });
});
