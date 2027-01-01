import { describe, expect, it } from 'vitest';
import type { FoundPhoto } from './contracts';
import { photoTerms, pickPhotos } from './photos';

const photo = (id: number, more: Partial<FoundPhoto> = {}): FoundPhoto => ({ id, page: '', by: '', ai: false, people: false, picture: '', file: '', ...more });
const ids = (m: Map<number, FoundPhoto>) => [...m].map(([i, p]) => [i, p.id]);

describe('pickPhotos', () => {
  it('goes round the searches and never gives the same photo twice', () => {
    const a = [photo(1), photo(2), photo(3)];
    const b = [photo(1), photo(4)];
    expect(ids(pickPhotos([0, 1, 2, 3], [a, b], new Set(), () => 0))).toEqual([[0, 1], [1, 4], [2, 2], [3, 3]]);
  });

  it('passes over used ones, AI, people and brands, and leaves a slide out when nothing fits', () => {
    const list = [photo(1), photo(2, { ai: true }), photo(3, { people: true }), photo(4)];
    expect(ids(pickPhotos([0, 1], [list], new Set([1]), () => 0))).toEqual([[0, 4]]);
    expect(pickPhotos([0], [], new Set()).size).toBe(0);
  });
});

it('has search words also when the post has none', () => {
  expect(photoTerms([' tea ', 'tea', ''])).toEqual(['tea']);
  expect(photoTerms([]).length).toBeGreaterThan(1);
});
