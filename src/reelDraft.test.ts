import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { serverItems, type Item, type RemoteItem } from './items';
import { draftFromLink, draftLink, LINK, lengthOf, lineAt, markOn, meltInto, MOVE_KEYS, neverHere, setRight, newPart, ReelDraft, timeline, wordsOf, momentAt } from './reelDraft';

const draft = ReelDraft.parse({
  id: 'test-1',
  title: 'A test',
  createdAt: '2026-12-31T10:00:00.000Z',
  parts: [
    { ...newPart('a'), seconds: 3.125, lines: [{ text: 'Good morning ☀️', letters: 'italic', size: 200 }, { text: '2027.', letters: 'serif', size: 330 }] },
    { ...newPart('b'), seconds: 1.875 },
  ],
});

describe('a draft as a link', () => {
  it('comes back the same, and never holds what a link cannot', async () => {
    const link = await draftLink(draft, 'https://example.com');
    expect(link).toMatch(/^https:\/\/example\.com\/#reel=[\w-]+$/);
    expect(await draftFromLink(link)).toEqual(draft);
  });
  it('gives nothing for a cut, empty or other link', async () => {
    const link = await draftLink(draft, 'https://example.com');
    for (const bad of [link.slice(0, -20), `https://example.com/${LINK}`, 'https://example.com/#other', '', `${LINK}%%%`]) expect(await draftFromLink(bad)).toBeNull();
  });
  it('refuses clips and music from anywhere else, and a link that unpacks to far too much', async () => {
    const clip = { from: 'pixabay', id: 1, page: 'https://pixabay.com/videos/x-1/', file: 'https://cdn.pixabay.com/video/x.mp4', bytes: 10 } as const;
    const withClip = (patch: object) => ({ ...draft, parts: [{ ...draft.parts[0], clip: { ...clip, ...patch } }] }) as ReelDraft;
    expect(await draftFromLink(await draftLink(withClip({}), ''))).not.toBeNull();
    expect(await draftFromLink(await draftLink(withClip({ file: 'https://evil.example/x.mp4' }), ''))).toBeNull();
    expect(await draftFromLink(await draftLink(withClip({ page: 'javascript:alert(1)' }), ''))).toBeNull();
    expect(await draftFromLink(await draftLink({ ...draft, sound: { file: 'https://evil.example/x.m4a', name: 'x' } }, ''))).toBeNull();
    const huge = new Blob([new Uint8Array(3_000_000).fill(32)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const packed = Buffer.from(await new Response(huge).arrayBuffer()).toString('base64url');
    expect(await draftFromLink(LINK + packed)).toBeNull();
  });
});

describe('a draft that was set right again', () => {
  const again: ReelDraft = { ...draft, title: 'Better', day: '2027-01-01', resetAt: '2027-01-01T10:00:00.000Z' };
  const here = (updated_at: string, more: Partial<ReelDraft> = {}, deleted_at: string | null = null) => new Map<string, Item>([['reel:test-1', { id: 'reel:test-1', kind: 'reel', data: { ...draft, ...more }, updated_at, deleted_at, dirty: 0 }]]);
  it('takes the place of an untouched copy', () => {
    expect(setRight([again], here(draft.createdAt)).map((i) => [i.id, i.data, i.updated_at, i.dirty])).toEqual([['reel:test-1', again, again.resetAt, 1]]);
  });
  it('keeps the day the owner chose, and the copy they had changed', () => {
    const [now, before] = setRight([again], here('2027-01-01T09:00:00.000Z', { title: 'Mine', day: '2027-01-05' }));
    expect(now.data).toMatchObject({ title: 'Better', day: '2027-01-05' });
    expect(before).toMatchObject({ id: 'reel:test-1-before', data: { id: 'test-1-before', title: 'Mine (before)', day: null } });
  });
  it('leaves alone what was changed later, removed, never here, or not reset', () => {
    expect(setRight([again], here('2027-01-01T10:00:01.000Z'))).toEqual([]);
    expect(setRight([again], here(again.resetAt!))).toEqual([]); // not a second time
    expect(setRight([again], here(draft.createdAt, {}, draft.createdAt))).toEqual([]);
    expect(setRight([again], new Map())).toEqual([]);
    expect(setRight([draft], here(draft.createdAt))).toEqual([]);
  });
});
describe('the shadow behind the words', () => {
  it('is kept part by part, and one that Socia does not know is refused', async () => {
    const mixed = { ...draft, parts: [{ ...draft.parts[0], shadow: 'none' as const }, { ...draft.parts[1], shadow: 'strong' as const }] };
    expect((await draftFromLink(await draftLink(mixed, '')))?.parts.map((p) => p.shadow)).toEqual(['none', 'strong']);
    expect(ReelDraft.safeParse({ ...draft, parts: [{ ...draft.parts[0], shadow: 'huge' }] }).success).toBe(false);
  });
  it('adds nothing to a draft from before, so a video made from it still counts as made', () => {
    expect(draft.parts.some((p) => 'shadow' in p)).toBe(false);
  });
});

describe('timing', () => {
  it('adds the parts up to whole pictures with none lost', () => {
    const t = timeline([{ seconds: 3.125 }, { seconds: 3.125 }, { seconds: 1.875 }]);
    expect(t).toEqual([{ from: 0, to: 94 }, { from: 94, to: 188 }, { from: 188, to: 244 }]);
    expect(lengthOf(draft)).toBe(5);
  });
  it('keeps a change between parts short on short parts, and has none before the first', () => {
    expect(meltInto({ ...draft, melt: 0.4 }, 0)).toBe(0);
    expect(meltInto({ ...draft, melt: 0.4 }, 1)).toBe(0.4);
    expect(meltInto({ ...draft, melt: 1 }, 1)).toBeCloseTo(0.625);
  });
  it('shows the cover from the first picture, brings later lines in, and clears them before the next part', () => {
    const part = { seconds: 3, first: true, last: false };
    expect(lineAt({ at: 0 }, 0, part)).toMatchObject({ alpha: 1, below: 0 });
    expect(lineAt({ at: 0 }, 0, { ...part, first: false }).alpha).toBe(0);
    expect(lineAt({ at: 1 }, 0.9, part).alpha).toBe(0);
    expect(lineAt({ at: 1 }, 1.6, part)).toMatchObject({ alpha: 1, below: 0 });
    expect(lineAt({ at: 1 }, 2.99, part).alpha).toBeLessThan(0.02);
    expect(lineAt({ at: 1 }, 3, { ...part, last: true }).alpha).toBe(1);
  });
  it('still shows a line that was set to come in after its part now ends', () => {
    expect(lineAt({ at: 9 }, 2.55, { seconds: 3, first: false, last: false }).alpha).toBeGreaterThan(0.9);
  });
  it('brings every animation in: nothing before its time, all of it well before the words leave', () => {
    for (const seconds of [0.8, 3])
      for (const move of MOVE_KEYS) {
        const part = { seconds, first: false, last: false };
        const shown = (t: number) => {
          const { alpha, each } = lineAt({ at: 0.2, move }, t, part, 20);
          return alpha * (each ? Math.min(...each) : 1);
        };
        expect(shown(0.1), move).toBe(0);
        expect(shown(seconds * 0.85), move).toBeGreaterThan(0.75);
        expect(shown(seconds), move).toBe(0);
      }
  });
  it('brings words and letters in one after the other, and all at once on the cover', () => {
    const part = { seconds: 3, first: true, last: false };
    expect(lineAt({ at: 0.5, move: 'typed' }, 0.6, part, 4).each).toEqual([1, 1, 0, 0]);
    const [one, two, three] = lineAt({ at: 0.5, move: 'words' }, 0.9, part, 3).each!;
    expect(one > two && two > three && three === 0).toBe(true);
    for (const move of MOVE_KEYS) expect(lineAt({ at: 0, move }, 0, part, 4)).toEqual({ alpha: 1, below: 0, scale: 1, each: null });
  });
  it('gives the words in reading order', () => {
    expect(wordsOf(draft)).toBe('Good morning ☀️\n2027.\n\nYour words');
  });
});

describe('drafts from the server', () => {
  it('come in once: one that is here, or was removed, is left alone', () => {
    expect(neverHere([draft], new Set()).map((i) => i.id)).toEqual(['reel:test-1']);
    expect(neverHere([draft], new Set(['reel:test-1']))).toEqual([]);
  });
  it('never beat what the owner did to them on another phone', () => {
    const [fresh] = neverHere([draft], new Set());
    const row = (deleted_at: string | null): RemoteItem => ({ id: fresh.id, kind: 'reel', data: { ...draft, title: 'Mine' }, updated_at: '2026-12-31T10:00:05.000Z', deleted_at, server_updated_at: '2026-12-31T10:00:06.000Z' });
    const have = new Map([[fresh.id, fresh]]);
    expect(serverItems(have, [row(null)])).toMatchObject([{ data: { title: 'Mine' } }]);
    expect(serverItems(have, [row('2026-12-31T10:00:05.000Z')])).toMatchObject([{ deleted_at: '2026-12-31T10:00:05.000Z' }]);
  });
});

describe('the page name', () => {
  it('is soft and under the words on a draft from before there was a choice', () => {
    expect(draft.mark).toEqual({ place: 'under', size: 40, strength: 0.6 });
  });
  it('is left off when switched off, unknown, or already in the words', () => {
    const [part] = draft.parts;
    expect(markOn(part, draft.mark, '@page')).toBe('@page');
    expect(markOn(part, { ...draft.mark, place: 'off' }, '@page')).toBe('');
    expect(markOn(part, draft.mark, '')).toBe('');
    expect(markOn({ lines: [{ ...part.lines[0], text: 'From @Page' }] }, draft.mark, '@page')).toBe('');
  });
});

describe('the drafts in docs/drafts', () => {
  it.each(readdirSync('docs/drafts').filter((f) => f.endsWith('.json')))('%s can be opened, and its music is there', (name) => {
    const d = ReelDraft.parse(JSON.parse(readFileSync(`docs/drafts/${name}`, 'utf8')));
    expect(new Set(d.parts.map((p) => p.id)).size).toBe(d.parts.length);
    if (d.sound) expect(readFileSync(`public${d.sound.file}`).length).toBeGreaterThan(1000);
  });
});

describe('the moment on screen', () => {
  const d = { melt: 0.4, parts: [newPart('a'), newPart('b')].map((p) => ({ ...p, seconds: 2 })) };
  const times = timeline(d.parts);
  it('says which part shows, and for how long it melts in', () => {
    expect(momentAt(d, times, 0)).toEqual({ n: 0, into: 0, melt: 0 });
    expect(momentAt(d, times, 59)).toEqual({ n: 0, into: 59, melt: 0 });
    expect(momentAt(d, times, 60)).toEqual({ n: 1, into: 0, melt: 12 });
    expect(momentAt(d, times, 119)).toEqual({ n: 1, into: 59, melt: 12 });
    expect(momentAt({ ...d, melt: 0 }, times, 60).melt).toBe(0);
  });
});
