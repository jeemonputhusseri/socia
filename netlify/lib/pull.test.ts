import { describe, expect, it } from 'vitest';
import { goneIds, insightTargets, istDay, normaliseTs, noteGone, readGone, shouldRefresh } from './pull';
import { firstLineOf, type IgMedia } from './instagram';

const now = new Date('2026-11-29T00:30:00Z');
const m = (id: string, timestamp: string): IgMedia => ({ id, timestamp });

describe('insightTargets', () => {
  const listed = [m('old', '2026-09-01T01:30:00+0000'), m('new', '2026-11-28T01:30:00+0000'), m('mid', '2026-11-20T01:30:00+0000')];

  it('on the first pull, wants every post, newest first', () => {
    expect(insightTargets(listed, new Map(), now).map((x) => x.id)).toEqual(['new', 'mid', 'old']);
  });

  it('later, refreshes only recent posts whose numbers are a day old, and never old ones', () => {
    const known = new Map<string, string | null>([
      ['old', '2026-11-01T00:00:00Z'],
      ['new', '2026-11-28T23:00:00Z'], // fetched 1.5 hours ago
      ['mid', '2026-11-27T00:30:00Z'], // 2 days ago
    ]);
    expect(insightTargets(listed, known, now).map((x) => x.id)).toEqual(['mid']);
  });
});

describe('shouldRefresh', () => {
  it('waits at least a day, renews at 20 days, or sooner when expiry is near', () => {
    expect(shouldRefresh('2026-11-28T12:00:00Z', null, now)).toBe(false);
    expect(shouldRefresh('2026-11-20T00:00:00Z', null, now)).toBe(false);
    expect(shouldRefresh('2026-11-05T00:00:00Z', null, now)).toBe(true);
    expect(shouldRefresh('2026-11-20T00:00:00Z', '2026-12-05T00:00:00Z', now)).toBe(true);
  });
});

describe('posts taken down', () => {
  const row = (id: string, posted_at: string, product_type = 'REELS') => ({ id, posted_at, product_type });
  const listed = [m('new', '2026-12-31T01:42:00+0000'), m('old', '2026-12-01T01:30:00+0000')];
  it('finds one that was stored and is not in the list any more', () => {
    const stored = [row('new', '2026-12-31T01:42:00+00:00'), row('first', '2026-12-31T01:33:00+00:00'), row('old', '2026-12-01T01:30:00+00:00')];
    expect(goneIds(stored, listed, [])).toEqual(['first']);
  });
  it('says nothing of stories, or of posts older than the list goes', () => {
    expect(goneIds([row('st', '2026-12-30T01:33:00+00:00', 'STORY'), row('2024', '2024-05-01T01:30:00+00:00')], listed, [])).toEqual([]);
  });
  it('remembers, and takes back one that returned', () => {
    expect(goneIds([], listed, ['x', 'new'])).toEqual(['x']);
  });
  it('does not believe an empty list, or many gone at once', () => {
    const many = Array.from({ length: 6 }, (_, i) => row(`p${i}`, `2026-12-1${i}T01:30:00+00:00`));
    expect(goneIds(many, listed, ['x'])).toEqual(['x']);
    expect(goneIds(many, [], ['x'])).toEqual(['x']);
  });
  it('is written down once, and only when something changed', async () => {
    let kept: string | null = null;
    const writes: string[] = [];
    const answer = (data: unknown) => {
      const q: any = { select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: () => q, then: (ok: (r: unknown) => void) => ok({ data, error: null }) };
      return q;
    };
    const db: any = {
      from: (table: string) =>
        table === 'ig_media'
          ? answer([row('new', '2026-12-31T01:42:00+00:00'), row('first', '2026-12-31T01:33:00+00:00')])
          : { ...answer(kept && { value: kept }), upsert: async (r: { name: string; value: string }) => (writes.push(`${r.name} ${(kept = r.value)}`), { error: null }) },
    };
    await noteGone(db, listed);
    await noteGone(db, listed);
    expect(writes).toEqual(['gone ["first"]']);
  });
  it('reads what is stored, or nothing', () => {
    expect([readGone('["a"]'), readGone('oops'), readGone(null)]).toEqual([['a'], [], []]);
  });
});

describe('small helpers', () => {
  it('normalises Instagram timestamps and finds the India day', () => {
    expect(normaliseTs('2026-11-27T14:00:32+0000')).toBe('2026-11-27T14:00:32+00:00');
    expect(istDay(new Date('2026-11-28T19:00:00Z'))).toBe('2026-11-29');
  });
  it('takes the first non-empty caption line', () => {
    expect(firstLineOf('\n  Good morning 🌸  \nsecond')).toBe('Good morning 🌸');
    expect(firstLineOf(undefined)).toBeNull();
  });
});
