import { describe, expect, it } from 'vitest';
import { compact, istDateTime, lineKey, reconcile, unlinkGone, usualViews, type IgMediaRow, tokenWarning } from './stats';
import type { Post } from './db';

function post(p: Partial<Post> & Pick<Post, 'id' | 'date'>): Post {
  return { time: '07:00', format: 'reel', theme: 'Calm', status: 'ready', created_at: '', updated_at: '', deleted_at: null, ...p };
}

function media(m: Partial<IgMediaRow> & Pick<IgMediaRow, 'id' | 'posted_at'>): IgMediaRow {
  return {
    media_type: 'VIDEO',
    product_type: 'REELS',
    permalink: `https://www.instagram.com/reel/${m.id}/`,
    first_line: null,
    views: 1200,
    reach: 900,
    likes: 80,
    comments: 4,
    shares: 30,
    saves: 12,
    insights_at: '2026-11-29T00:31:00Z',
    ...m,
  };
}

describe('istDateTime', () => {
  it("reads Instagram's +0000 timestamps as India time", () => {
    expect(istDateTime('2026-11-27T14:00:32+0000')).toEqual({ date: '2026-11-27', time: '19:30' });
    expect(istDateTime('2026-11-27T20:00:00+0000')).toEqual({ date: '2026-11-28', time: '01:30' });
  });
});

describe('lineKey', () => {
  it('ignores emoji, punctuation, case and curly quotes', () => {
    expect(lineKey("If it’s out of your control, let it be out of your mind too. 🌿")).toBe(lineKey("if it's out of your control let it be out of your mind too"));
  });
  it('keeps only the first 40 characters', () => {
    expect(lineKey('a'.repeat(60))).toHaveLength(40);
  });
});

describe('reconcile', () => {
  const sat = post({ id: 'sat', date: '2026-11-28', status: 'ready', firstLine: "If it's out of your control, let it be out of your mind too." });

  it('marks the matching post Posted, with its numbers and the real posting time', () => {
    const [change, ...rest] = reconcile([sat], [media({ id: '111', posted_at: '2026-11-28T01:42:00+0000', first_line: "If it's out of your control, let it be out of your mind too. 🌿" })]);
    expect(rest).toHaveLength(0);
    expect(change).toMatchObject({ id: 'sat', igId: '111', status: 'posted', time: '07:12', stats: { views: 1200, shares: 30 } });
  });

  it("matches a post made the day after it was planned, but not three days later", () => {
    const next = reconcile([sat], [media({ id: '1', posted_at: '2026-11-29T02:00:00+0000', first_line: sat.firstLine! })]);
    expect(next[0].id).toBe('sat');
    const late = reconcile([sat], [media({ id: '1', posted_at: '2026-12-01T02:00:00+0000', first_line: sat.firstLine! })]);
    expect(late[0].id).toBe('ig-1');
  });

  it('gives a post made outside the app its own Untagged row', () => {
    const [row] = reconcile([sat], [media({ id: '222', posted_at: '2026-11-20T01:30:00+0000', first_line: 'Something else entirely', product_type: 'FEED', media_type: 'IMAGE' })]);
    expect(row).toMatchObject({ id: 'ig-222', date: '2026-11-20', time: '07:00', theme: 'Untagged', status: 'posted', format: 'image', igId: '222' });
  });

  it('changes nothing when the numbers are the same, and updates when they grow', () => {
    const m = media({ id: '111', posted_at: '2026-11-28T01:42:00+0000', first_line: sat.firstLine! });
    const linked = { ...sat, ...reconcile([sat], [m])[0] } as Post;
    expect(reconcile([linked], [m])).toHaveLength(0);
    const grown = reconcile([linked], [{ ...m, views: 5000 }]);
    expect(grown).toHaveLength(1);
    expect(grown[0].stats?.views).toBe(5000);
    expect(grown[0].time).toBe(linked.time);
  });

  it('never links two Instagram posts to the same app post', () => {
    const out = reconcile(
      [sat],
      [
        media({ id: 'a', posted_at: '2026-11-28T01:42:00+0000', first_line: sat.firstLine! }),
        media({ id: 'b', posted_at: '2026-11-28T03:00:00+0000', first_line: sat.firstLine! }),
      ],
    );
    expect(out.map((o) => o.id)).toEqual(['sat', 'ig-b']);
  });

  it('links a post whose line was changed on Instagram when it is the only one planned that day', () => {
    const [row] = reconcile([sat], [media({ id: '333', posted_at: '2026-11-28T01:35:00+0000', first_line: 'A softer version of the line' })]);
    expect(row).toMatchObject({ id: 'sat', igId: '333', status: 'posted', firstLine: 'A softer version of the line', time: '07:05' });
    // Two planned that day: too unsure, it stays Untagged.
    const two = reconcile([sat, post({ id: 'sat2', date: '2026-11-28', status: 'idea' })], [media({ id: '333', posted_at: '2026-11-28T01:35:00+0000', first_line: 'Other' })]);
    expect(two[0].id).toBe('ig-333');
  });

  it('moves an earlier Untagged row onto the day plan', () => {
    const untagged = post({ id: 'ig-444', date: '2026-11-28', status: 'posted', theme: 'Untagged', igId: '444', firstLine: 'Other' });
    const out = reconcile([sat, untagged], [media({ id: '444', posted_at: '2026-11-28T01:35:00+0000', first_line: 'Other' })]);
    expect(out.find((o) => o.id === 'ig-444')?.deleted_at).toBeTruthy();
    expect(out.find((o) => o.id === 'sat')).toMatchObject({ igId: '444', status: 'posted' });
  });

  it('leaves story rows alone', () => {
    const story = post({ id: 'st', date: '2026-11-28', format: 'story', firstLine: sat.firstLine });
    expect(reconcile([story], [media({ id: 'x', posted_at: '2026-11-28T01:42:00+0000', first_line: sat.firstLine! })])[0].id).toBe('ig-x');
  });
});

describe('a post taken down and put up again (31 December 2026)', () => {
  const line = 'Another year comes to an end. Thank you, 2026.';
  // Planned as the Thursday carousel; the first, removed reel took its place, the real one stood apart.
  const plan = post({ id: 'thu', date: '2026-12-31', time: '07:03', format: 'carousel', theme: 'Gentle reminders', status: 'posted', prePostStatus: 'ready', igId: 'first', firstLine: line, stats: { views: 0 } });
  const real = post({ id: 'ig-real', date: '2026-12-31', time: '07:12', theme: 'Untagged', status: 'posted', igId: 'real', firstLine: line, stats: { views: 13_000 } });
  const media1 = media({ id: 'real', posted_at: '2026-12-31T01:42:00+0000', first_line: 'Another line', views: 13_000 });

  it('lets go of the one that is gone, and keeps the plan', () => {
    const [back, ...rest] = unlinkGone([plan, real], new Set(['first']));
    expect(rest).toEqual([]);
    expect(back).toMatchObject({ id: 'thu', status: 'ready', format: 'carousel', igId: undefined, stats: undefined });
  });
  it('leaves the real reel as a reel: it is not the planned carousel', () => {
    const [back] = unlinkGone([plan, real], new Set(['first']));
    const out = reconcile([back as Post, real], [media1]);
    expect(out.every((o) => o.id === 'ig-real' && !o.deleted_at && o.format === 'reel')).toBe(true);
  });
  it('removes a gone post that Socia only knew from Instagram, and takes it back if it returns', () => {
    const [off] = unlinkGone([real], new Set(['real']));
    expect(off.deleted_at).toBeTruthy();
    expect(reconcile([off as Post], [media1])[0]).toMatchObject({ id: 'ig-real', deleted_at: null });
  });
});

describe('the kind of post', () => {
  it('is what is on Instagram, also for one linked before', () => {
    const linked = post({ id: 'a', date: '2026-12-31', format: 'carousel', status: 'posted', igId: '1', firstLine: 'x' });
    expect(reconcile([linked], [media({ id: '1', posted_at: '2026-12-31T01:30:00+0000' })])[0].format).toBe('reel');
  });
  it('stays as planned when Instagram does not say', () => {
    const plan = post({ id: 'a', date: '2026-12-31', format: 'carousel', firstLine: 'x' });
    expect(reconcile([plan], [media({ id: '1', posted_at: '2026-12-31T01:30:00+0000', media_type: null, product_type: null })])[0]).toMatchObject({ id: 'a', format: 'carousel' });
  });
});

describe('usualViews', () => {
  const withViews = (date: string, views: number) => post({ id: date, date, status: 'posted', stats: { views } });
  it('needs at least 5 earlier posts', () => {
    expect(usualViews([1, 2, 3, 4].map((d) => withViews(`2026-11-0${d}`, 100)), '2026-11-28')).toBeNull();
  });
  it('is the median of the 90 days before, excluding the day itself', () => {
    const posts = [100, 200, 300, 400, 500].map((v, i) => withViews(`2026-11-0${i + 1}`, v)).concat(withViews('2026-11-28', 9999));
    expect(usualViews(posts, '2026-11-28')).toBe(300);
  });
});

describe('compact', () => {
  it('shortens big numbers', () => {
    expect([compact(950), compact(1250), compact(12_400), compact(2_000_000), compact(null)]).toEqual(['950', '1.3K', '12K', '2M', '–']);
  });
});

describe('the Instagram token warning', () => {
  const now = Date.parse('2026-12-27T00:00:00Z');
  const t = (renewedAt: string, expiresAt: string | null) => tokenWarning({ renewedAt, expiresAt }, now);
  it('says nothing while the server renews it', () => {
    expect(tokenWarning(null, now)).toBeNull();
    expect(t('2026-12-18T00:30:00Z', '2027-02-16T00:30:00Z')).toBeNull();
    expect(t('2026-11-28T00:30:00Z', null)).toBeNull();
    expect(t('2026-11-12T00:30:00Z', '2027-01-11T00:30:00Z')).toBeNull();
  });
  it('warns when renewing keeps failing, and when it has run out', () => {
    expect(t('2026-11-07T00:30:00Z', '2027-01-06T00:30:00Z')).toMatch(/runs out in 10 days\. The server could not renew/);
    expect(t('2026-10-28T12:00:00Z', null)).toMatch(/runs out today/);
    expect(t('2026-10-01T00:00:00Z', null)).toMatch(/has run out/);
  });
});
