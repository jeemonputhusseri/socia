import { describe, expect, it } from 'vitest';
import { inLook, lookFor } from './draftLook';
import { NO_NEED, type Need } from './ink';
import { newPart, ReelDraft } from './reelDraft';

const need = (low: number, high: number): Need => ({ ...NO_NEED, low, high });

describe('the look Socia picks for a draft', () => {
  it('leaves dark, calm clips as they are, without a shadow', () => {
    expect(lookFor({ a: need(0.05, 0.2), b: need(0, 0.3) })).toEqual({ ink: 'plain-light', parts: { a: { shade: 0, shadow: 'none' }, b: { shade: 0, shadow: 'none' } } });
  });
  it('darkens only the clip that needs it, and leaves the words on the calm one clean', () => {
    const look = lookFor({ calm: need(0.05, 0.2), bright: need(0.2, 0.75) })!;
    expect(look.parts.calm).toEqual({ shade: 0, shadow: 'none' });
    expect(look.parts.bright.shadow).toBe('soft');
    expect(look.parts.bright.shade).toBeGreaterThan(0.1);
  });
  it('gives the strong shadow when a clip is nearly white, and never hides the clip', () => {
    const look = lookFor({ dark: need(0, 0.1), white: need(0.1, 1) })!;
    expect(look.parts.white.shadow).toBe('strong');
    expect(look.parts.white.shade).toBeLessThanOrEqual(0.6);
  });
  it('writes deep words when every clip is pale', () => {
    expect(lookFor({ a: need(0.9, 1), b: need(0.85, 1) })).toMatchObject({ ink: 'plain-deep', parts: { a: { shadow: 'none' } } });
  });
  it('has nothing to say without clips', () => expect(lookFor({})).toBeNull());
});

it('puts the look on once, and leaves a clip that was changed meanwhile alone', () => {
  const clip = (id: string) => ({ from: 'phone' as const, id, name: '' });
  const seen = ReelDraft.parse({ id: 'x', title: 'x', createdAt: '2027-01-01T00:00:00.000Z', tune: true, parts: [{ ...newPart('a'), clip: clip('1') }, { ...newPart('b'), clip: clip('2') }] });
  const now = { ...seen, parts: [seen.parts[0], { ...seen.parts[1], clip: clip('3'), shade: 0.12 }] };
  const after = inLook(now, seen, { ink: 'warm-light', parts: { a: { shade: 0.4, shadow: 'soft' }, b: { shade: 0.2, shadow: 'soft' } } });
  expect(after.tune).toBeUndefined();
  expect(after.parts.map((p) => [p.shade, p.shadow])).toEqual([[0.4, 'soft'], [0.12, undefined]]);
});
