import { describe, expect, it } from 'vitest';
import { cropTo, PHOTO, topOf } from './photoWords';

describe('cropTo', () => {
  it('keeps all of a 4:5 photo', () => expect(cropTo(1600, 2000)).toEqual({ x: 0, y: 0, w: 1600, h: 2000 }));
  it('cuts the sides of a wide one, and slides along them', () => {
    expect(cropTo(4000, 2000)).toEqual({ x: 1200, y: 0, w: 1600, h: 2000 });
    expect(cropTo(4000, 2000, 1).x).toBe(2400);
  });
  it('cuts the top and foot of a tall one', () => {
    expect(cropTo(1080, 1920)).toEqual({ x: 0, y: 285, w: 1080, h: 1350 });
    expect(cropTo(1080, 1920, 0).y).toBe(0);
  });
});

describe('topOf', () => {
  it('keeps the words inside the picture and off the name at its foot', () => {
    for (const h of [80, 320, 420]) {
      expect(topOf('top', h)).toBeGreaterThan(100);
      expect(topOf('bottom', h) + h).toBeLessThan(PHOTO.height - 150);
      expect(topOf('middle', h)).toBeGreaterThan(topOf('top', h));
      expect(topOf('bottom', h)).toBeGreaterThan(topOf('middle', h));
    }
  });
});
