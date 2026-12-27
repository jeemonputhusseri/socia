import { describe, expect, it } from 'vitest';
import { INKS, lum, needOf, NO_NEED, pickInk, veilFor, type Ink } from './ink';

const plain = (rgb: number[]) => new Uint8ClampedArray(Array.from({ length: 400 }, (_, i) => [...rgb, 255][i % 4]));
const picture = (behind: number[], whole = behind) => needOf(plain(behind), plain(whole));
const names = Object.keys(INKS) as Ink[];

/** The contrast of the words on a picture once its veil is on. */
const contrast = (behind: number[], ink: Ink) => {
  const a = veilFor(picture(behind), ink);
  const L = (c: number[]) => lum(c[0], c[1], c[2]) + 0.05;
  const [one, two] = [L(behind.map((v, i) => v * (1 - a) + INKS[ink].veil[i] * a)), L(INKS[ink].rgb)];
  return Math.max(one, two) / Math.min(one, two);
};

describe('the colour of the words', () => {
  it('every colour stays readable on any picture', () => {
    for (const p of [[0, 0, 0], [70, 45, 30], [128, 128, 128], [200, 170, 130], [90, 140, 60], [150, 190, 240], [246, 234, 219], [255, 255, 255]])
      for (const ink of names) expect(contrast(p, ink), `${ink} on ${p}`).toBeGreaterThan(INKS[ink].light ? 2.75 : 4.1);
  });
  it('gets no veil where it needs none', () => {
    for (const ink of names) expect(veilFor(picture(INKS[ink].light ? [40, 40, 40] : [250, 250, 250]), ink)).toBe(0);
  });
  it.each([
    [[246, 234, 219], 'warm-deep'], // a pale beige wall
    [[232, 244, 228], 'green-deep'],
    [[222, 236, 250], 'blue-deep'],
    [[252, 228, 232], 'rose-deep'],
    [[250, 250, 250], 'plain-deep'],
    [[90, 55, 30], 'warm-light'], // dark wood
    [[40, 80, 45], 'green-light'],
    [[30, 50, 90], 'blue-light'],
    [[60, 60, 60], 'plain-light'],
    [[70, 155, 235], 'blue-light'], // a strong blue sky
  ])('goes with the picture: %o gets %s', (rgb, ink) => expect(pickInk([picture(rgb)])).toBe(ink));
  it('takes the strongest colour, not the largest', () => {
    const wall = plain([246, 234, 219]);
    const whole = new Uint8ClampedArray([...wall, ...wall, ...wall, ...wall, ...plain([214, 70, 110])]);
    expect(pickInk([needOf(wall, whole)])).toBe('rose-deep');
  });
  it('is light when one of the pictures is dark, and white when there is nothing to go by', () => {
    expect(pickInk([picture([246, 234, 219]), picture([50, 30, 20])])).toBe('warm-light');
    expect(pickInk([])).toBe('plain-light');
    expect(pickInk([NO_NEED])).toBe('plain-light');
  });
});
