import { describe, expect, it } from 'vitest';
import { mp4 } from './mp4';

const track = { width: 1080, height: 1920, fps: 24, avcC: new Uint8Array([1, 100, 0, 40]) };
const pictures = [
  { data: new Uint8Array([1, 2, 3]), key: true },
  { data: new Uint8Array([4, 5]), key: false },
  { data: new Uint8Array([6, 7, 8, 9]), key: true },
];

const HOLDS = new Set(['moov', 'trak', 'mdia', 'minf', 'dinf', 'stbl']);
/** Every box by its path, with where its body starts and ends. */
function boxes(b: Uint8Array, from = 0, to = b.length, path = ''): Record<string, [number, number]> {
  const v = new DataView(b.buffer, b.byteOffset);
  const out: Record<string, [number, number]> = {};
  let at = from;
  while (at < to) {
    const size = v.getUint32(at);
    expect(size).toBeGreaterThanOrEqual(8);
    const name = path + String.fromCharCode(...b.slice(at + 4, at + 8));
    out[name] = [at + 8, at + size];
    if (HOLDS.has(name.split('/').at(-1)!)) Object.assign(out, boxes(b, at + 8, at + size, name + '/'));
    at += size;
  }
  expect(at).toBe(to);
  return out;
}

describe('mp4', () => {
  const file = mp4(track, pictures);
  const v = new DataView(file.buffer);
  const at = boxes(file);
  const stbl = 'moov/trak/mdia/minf/stbl/';

  it('puts the index before the pictures, and points at the first one', () => {
    expect(Object.keys(at).filter((k) => !k.includes('/'))).toEqual(['ftyp', 'moov', 'mdat']);
    const first = v.getUint32(at[stbl + 'stco'][0] + 8);
    expect(first).toBe(at.mdat[0]);
    expect([...file.slice(first)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('gives each picture the same time, its size, and marks the full ones', () => {
    const [mdhd] = at['moov/trak/mdia/mdhd'];
    expect(v.getUint32(mdhd + 16) / v.getUint32(mdhd + 12)).toBeCloseTo(3 / 24);
    const [stsz] = at[stbl + 'stsz'];
    expect([0, 1, 2].map((i) => v.getUint32(stsz + 12 + i * 4))).toEqual([3, 2, 4]);
    const [stss] = at[stbl + 'stss'];
    expect([v.getUint32(stss + 4), v.getUint32(stss + 8), v.getUint32(stss + 12)]).toEqual([2, 1, 3]);
  });

  it('refuses a video that cannot start', () => {
    expect(() => mp4(track, [])).toThrow();
    expect(() => mp4(track, pictures.slice(1))).toThrow();
  });
});
