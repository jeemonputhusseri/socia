import { describe, expect, it } from 'vitest';
import { boxFor, covered, dragged, NameSpot, quickSpot } from './nameSpot';
import { draftFromLink, draftLink, markFor, newPart, ReelDraft, SAFE } from './reelDraft';
import { madeKey } from './made';

const reel = { width: 1080, height: 1920 };
const inside = (b: ReturnType<typeof boxFor>, of = reel) => b.x - b.halfW >= 0 && b.x + b.halfW <= of.width && b.y - b.halfH >= 0 && b.y + b.halfH <= of.height;

describe('the page name in any place', () => {
  it('stays whole on the picture, however it is placed or turned', () => {
    for (const of of [reel, { width: 1080, height: 1350 }])
      for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) for (let turn = -180; turn <= 180; turn += 15) expect(inside(boxFor({ x, y, turn }, 700, 64, of), of)).toBe(true);
  });
  it('is as tall as it was wide when it reads up the side', () => {
    const flat = boxFor({ x: 0.5, y: 0.5, turn: 0 }, 400, 40, reel);
    const up = boxFor({ x: 0.5, y: 0.5, turn: -90 }, 400, 40, reel);
    expect(up.halfH).toBeCloseTo(flat.halfW);
    expect(up.halfW).toBeCloseTo(flat.halfH);
  });
  it('has nine quick places that Instagram leaves free, in every direction', () => {
    for (const turn of [0, -90, 90, 30])
      for (const col of [0, 1, 2] as const)
        for (const row of [0, 1, 2] as const) {
          const spot = quickSpot(col, row, boxFor({ x: 0, y: 0, turn }, 600, 40, reel), turn, reel, SAFE);
          expect(covered(boxFor(spot, 600, 40, reel), reel, SAFE)).toBe(false);
        }
  });
  it('says when Instagram may cover it', () => {
    expect(covered(boxFor({ x: 0.5, y: 0.9, turn: 0 }, 400, 40, reel), reel, SAFE)).toBe(true);
    expect(covered(boxFor({ x: 0.5, y: 0.05, turn: 0 }, 400, 40, reel), reel, SAFE)).toBe(true);
  });
  it('catches the middle when dragged, and never leaves the picture', () => {
    expect(dragged(0.51, 0.3, 0).x).toBe(0.5);
    expect(NameSpot.safeParse(dragged(-3, 9, 90)).success).toBe(true);
  });
});

describe('for the whole reel or part by part', () => {
  const part = newPart('a');
  const draft = ReelDraft.parse({ id: 'd', title: 'T', parts: [part, { ...newPart('b'), mark: { place: 'low', spot: { x: 0, y: 0.5, turn: -90 } } }], createdAt: '2027-01-01T00:00:00.000Z' });
  it('uses the reel’s own name until each part is set by itself', () => {
    expect(markFor(draft, draft.parts[1])).toBe(draft.mark);
    const each = { ...draft, markEach: true };
    expect(markFor(each, each.parts[1])).toMatchObject({ spot: { turn: -90 }, size: 40, strength: 0.6 });
    expect(markFor(each, each.parts[0])).toBe(draft.mark);
  });
  it('keeps both in a link', async () => {
    expect(await draftFromLink(await draftLink({ ...draft, markEach: true }, 'https://x'))).toEqual({ ...draft, markEach: true });
  });
  it('needs a new video when that choice changes, and not when nothing did', () => {
    expect(madeKey({ ...draft, markEach: true })).not.toEqual(madeKey(draft));
    expect(madeKey({ ...draft, markEach: false })).toEqual(madeKey(draft));
  });
});
