import { describe, expect, it } from 'vitest';
import type { Post } from './db';
import { sampleReel } from '../netlify/lib/sample';
import { defaultSettings } from './settings';
import { planDays } from './next';
import { ReelDraft } from './reelDraft';
import { idOf, movesFor, openAfter, rivalsOn } from './reelDays';

const MON = '2027-01-04'; // from this week: a reel every day, and a photo or carousel on Tuesday and Thursday
const post = (date: string, patch: Partial<Post> = {}): Post => ({
  id: date, date, time: '07:00', format: 'reel', theme: 'Calm', status: 'idea', pkg: sampleReel, created_at: '', updated_at: '', deleted_at: null, ...patch,
});
const draft = (id: string, day: string | null = MON) =>
  ReelDraft.parse({ id, title: id, day, createdAt: '2026-12-31T10:00:00.000Z', parts: [{ id: 'a', clip: null, seconds: 5, lines: [] }] });
const on = (posts: Post[], drafts: ReelDraft[]) => planDays(MON, defaultSettings, posts, drafts)[0];
const go = (keep: string, posts: Post[], drafts: ReelDraft[]) => movesFor(keep, rivalsOn(on(posts, drafts)), MON, defaultSettings, posts, drafts).map((m) => [idOf(m.what), m.to]);

describe('two posts for one day', () => {
  it('lists all that wait for it, also a second draft', () => {
    expect(rivalsOn(on([post(MON)], [draft('a'), draft('b')])).map(idOf)).toEqual(['a', 'b', MON]);
  });
  it('has nothing to choose without a draft, or once the day is posted', () => {
    expect(rivalsOn(on([post(MON)], []))).toEqual([]);
    expect(rivalsOn(on([post(MON, { status: 'posted', igId: '1' })], [draft('a')]))).toEqual([]);
  });
  it('moves the one that was not picked to the next open day', () => {
    expect(go('a', [post(MON)], [draft('a')])).toEqual([[MON, '2027-01-05']]);
    expect(go(MON, [post(MON)], [draft('a')])).toEqual([['a', '2027-01-05']]);
  });
  it('passes over days with a written post or a draft, and never gives two the same day', () => {
    const posts = [post(MON), post('2027-01-05')];
    const drafts = [draft('a'), draft('b'), draft('c', '2027-01-06')];
    expect(go('a', posts, drafts)).toEqual([['b', '2027-01-07'], [MON, '2027-01-08']]);
  });
  it('keeps the evening photo apart from the reel of that day', () => {
    const photo = post('2027-01-05', { id: 'photo', format: 'image' });
    expect(openAfter(MON, 'reel', defaultSettings, [photo], [])).toBe('2027-01-05');
    expect(openAfter(MON, 'image', defaultSettings, [], [draft('a', '2027-01-05')])).toBe('2027-01-05');
    expect(openAfter(MON, 'image', defaultSettings, [photo], [])).toBe('2027-01-07');
  });
  it('gives no day when none is planned', () => {
    const none = { ...defaultSettings, slots: [], postDays: { ...defaultSettings.postDays, weekdays: [] } };
    expect(openAfter(MON, 'reel', none, [], [])).toBeNull();
  });
});
