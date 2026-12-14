import { describe, expect, it } from 'vitest';
import { batchJobs } from './batch';
import { buildWeek } from './week';
import { defaultSettings } from './settings';
import type { Post } from './db';
import type { CreateResponse } from './contracts';

const pkg = { kind: 'story', frames: [{ type: 'plain', image: 'sky', placement: 'middle' }] } as CreateResponse;

function post(p: Partial<Post> & Pick<Post, 'date'>): Post {
  return {
    id: `id-${p.date}-${p.format ?? 'reel'}`,
    time: '07:00',
    format: 'reel',
    theme: 'x',
    status: 'ready',
    created_at: '',
    updated_at: '',
    deleted_at: null,
    ...p,
  };
}

// Week of Mon 30 Nov 2026: reels Mon, Wed, Fri, Sat, Sun; sticker stories Mon, Wed, Fri.
const MON = '2026-11-30';
const jobsFor = (posts: Post[], today: string, firstAsk: 'send' | 'save' = 'send') =>
  batchJobs(buildWeek(MON, defaultSettings, posts), today, firstAsk).map((j) => `${j.date.slice(5)} ${j.format}${j.ask ? ` ${j.ask}` : ''}`);

describe('Plan my week: which slots get drafts', () => {
  it('fills every reel slot and sticker story of an empty week, alternating the ask', () => {
    expect(jobsFor([], MON)).toEqual([
      '11-30 reel send',
      '11-30 story',
      '12-02 reel save',
      '12-02 story',
      '12-04 reel send',
      '12-04 story',
      '12-05 carousel save', // the monthly carousel: always a Save, and the reels keep alternating
      '12-06 reel save',
    ]);
  });

  it('starts the ask from the one used less recently', () => {
    expect(jobsFor([], MON, 'save')[0]).toBe('11-30 reel save');
  });

  it('skips days before today', () => {
    expect(jobsFor([], '2026-12-02')[0]).toBe('12-02 reel send');
    expect(jobsFor([], '2026-12-02')).toHaveLength(6);
  });

  it('keeps Ready, Posted and existing drafts, but fills a bare Idea and reuses its row', () => {
    const posts = [
      post({ date: '2026-11-30', status: 'posted' }),
      post({ date: '2026-12-02', status: 'idea', pkg }), // already a draft
      post({ date: '2026-12-04', status: 'ready' }),
      post({ date: '2026-12-05', status: 'idea', idea: 'rain on the window' }),
      post({ date: '2026-11-30', format: 'story', pkg }), // Monday's sticker frames exist
    ];
    const week = buildWeek(MON, defaultSettings, posts);
    const jobs = batchJobs(week, MON, 'send');
    expect(jobs.map((j) => `${j.date.slice(5)} ${j.format}`)).toEqual(['12-02 story', '12-04 story', '12-05 carousel', '12-06 reel']);
    const sat = jobs.find((j) => j.date === '2026-12-05')!;
    expect(sat.idea).toBe('rain on the window');
    expect(sat.existingId).toBe('id-2026-12-05-reel');
  });

  it('gives image Thursdays an image draft, in the ask rotation, with no sticker story', () => {
    const week = buildWeek('2026-12-07', defaultSettings, []); // Thu 10 Dec is an image Thursday
    expect(week.find((d) => d.date === '2026-12-10')?.slot?.format).toBe('image');
    const jobs = batchJobs(week, '2026-12-07', 'send').map((j) => `${j.date.slice(5)} ${j.format}${j.ask ? ` ${j.ask}` : ''}`);
    expect(jobs).toContain('12-10 image send');
    expect(jobs.filter((j) => j.startsWith('12-10'))).toHaveLength(1);
    expect(jobs.filter((j) => / (reel|image) /.test(j))).toHaveLength(6); // 5 reels + 1 image
  });

  it('gives each sticker story its sticker as the idea', () => {
    const story = batchJobs(buildWeek(MON, defaultSettings, []), MON, 'send').find((j) => j.format === 'story')!;
    expect(story.idea).toBe('Poll sticker: Coffee or tea this morning? ☕🍵');
  });
});

describe('replan the week', () => {
  it('rewrites drafts not Ready yet, keeps Ready and posted ones, and keeps a remake its line', () => {
    const reelPkg = { kind: 'reel' } as unknown as CreateResponse;
    const posts = [
      post({ date: '2026-12-14', status: 'posted' }),
      post({ date: '2026-12-16', status: 'idea', pkg: reelPkg, remakeOf: 'Everything that is out of your control…' }), // Wed remake draft
      post({ date: '2026-12-18', status: 'ready' }),
      post({ date: '2026-12-19', status: 'idea', pkg: reelPkg }),
    ];
    const week = buildWeek('2026-12-14', defaultSettings, posts);
    const plain = batchJobs(week, '2026-12-14', 'send').filter((j) => j.format !== 'story');
    const redo = batchJobs(week, '2026-12-14', 'send', false, ['next remake'], [], 2, true).filter((j) => j.format !== 'story');
    expect(plain.map((j) => j.date.slice(5))).toEqual(['12-17', '12-20']); // only the open slots
    expect(redo.map((j) => j.date.slice(5))).toEqual(['12-16', '12-17', '12-19', '12-20']); // plus the two drafts
    expect(redo.find((j) => j.date === '2026-12-16')).toMatchObject({ remakeOf: 'Everything that is out of your control…', existingId: 'id-2026-12-16-reel' });
    // Ticking "also rewrite Ready" adds Friday's Ready post; the posted Monday is never touched.
    const withReady = batchJobs(week, '2026-12-14', 'send', false, ['next remake'], [], 2, 'ready').filter((j) => j.format !== 'story');
    expect(withReady.map((j) => j.date.slice(5))).toEqual(['12-16', '12-17', '12-18', '12-19', '12-20']);
  });
});
