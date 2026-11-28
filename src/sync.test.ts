import { describe, expect, it } from 'vitest';
import { newerRemote, type RemoteRow } from './sync';
import type { Post } from './db';

const row = (id: string, updated_at: string): RemoteRow => ({
  id,
  data: { id } as Post,
  updated_at,
  deleted_at: null,
  server_updated_at: '2026-11-29T00:00:00Z',
});

describe('newerRemote (last edit wins, per post)', () => {
  const local = new Map([
    ['a', { updated_at: '2026-11-28T10:00:00.000Z' }],
    ['b', { updated_at: '2026-11-28T12:00:00.000Z' }],
  ]);

  it('takes posts this device has never seen', () => {
    expect(newerRemote(local, [row('c', '2026-11-01T00:00:00Z')]).map((r) => r.id)).toEqual(['c']);
  });

  it('takes a remote edit newer than the local one, keeps the local one when it is newer', () => {
    const out = newerRemote(local, [row('a', '2026-11-28T11:00:00.000Z'), row('b', '2026-11-28T11:00:00.000Z')]);
    expect(out.map((r) => r.id)).toEqual(['a']);
  });

  it('ignores an identical stamp (nothing to change)', () => {
    expect(newerRemote(local, [row('a', '2026-11-28T10:00:00.000Z')])).toEqual([]);
  });

  it('compares instants, not strings, so +00:00 and Z stamps agree', () => {
    expect(newerRemote(local, [row('a', '2026-11-28T10:00:00+00:00')])).toEqual([]);
    expect(newerRemote(local, [row('a', '2026-11-28T15:31:00+05:30')])).toHaveLength(1); // 10:01 UTC
  });
});
