import { describe, expect, it } from 'vitest';
import { mp4 } from './mp4';
import { indexOf } from './mp4Read';

const track = { width: 1080, height: 1920, fps: 30, avcC: new Uint8Array([1, 100, 0, 40, 255]) };
const pictures = Array.from({ length: 70 }, (_, i) => ({ data: new Uint8Array(3 + (i % 5)).fill(i), key: i % 30 === 0 }));
const sound = { rate: 48_000, channels: 2, config: new Uint8Array([17, 144]), frames: Array.from({ length: 110 }, (_, i) => new Uint8Array(4 + (i % 3)).fill(200)) };
const asFile = (b: Uint8Array) => new Blob([b as Uint8Array<ArrayBuffer>]);

describe('reading a clip', () => {
  // Read by what the maker writes: with sound, the pictures lie in several runs with sound between them.
  it.each([['without sound', undefined], ['with sound in between', sound]])('finds every picture %s', async (_, s) => {
    const file = mp4(track, pictures, s);
    const index = (await indexOf(asFile(file)))!;
    expect(index).toMatchObject({ codec: 'avc1.640028', width: 1080, height: 1920 });
    expect([...index.avcC]).toEqual([...track.avcC]);
    expect(index.samples).toHaveLength(70);
    index.samples.forEach((p, i) => {
      expect([...file.slice(p.at, p.at + p.size)]).toEqual([...pictures[i].data]);
      expect(p.time).toBeCloseTo(i / 30);
      expect(p.key).toBe(i % 30 === 0);
    });
  });
  it('finds the pictures of a file stored in pieces', async () => {
    const u32 = (...n: number[]) => n.flatMap((x) => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255]);
    const box = (type: string, ...body: number[][]) => [...u32(body.flat().length + 8), ...[...type].map((c) => c.charCodeAt(0)), ...body.flat()];
    // The set-up of a whole file, with its lists emptied and the mark that pieces follow.
    const whole = mp4(track, pictures.slice(0, 1));
    const moovAt = Buffer.from(whole).indexOf('moov', 0, 'latin1') - 4;
    const moov = [...whole.slice(moovAt + 8, moovAt + new DataView(whole.buffer).getUint32(moovAt))];
    const head = [...whole.slice(0, moovAt), ...box('moov', moov, box('mvex', box('trex', u32(0, 1, 1, 1000, 0, 0x10000))))];
    const piece = (start: number, sizes: number[], late: number[]) => {
      const make = (offset: number) =>
        box('moof', box('mfhd', u32(0, 1)), box('traf', box('tfhd', u32(0x20000, 1)), box('tfdt', u32(0, start)), box('trun', u32(0xa05, sizes.length, offset, 0x2000000), sizes.flatMap((n, i) => u32(n, late[i])))));
      return [...make(make(0).length + 8), ...box('mdat', sizes.flatMap((n, i) => new Array<number>(n).fill(i + 1)))];
    };
    const file = new Uint8Array([...head, ...piece(0, [5, 3, 4], [1000, 2000, 0]), ...piece(3000, [2, 6], [1000, 1000])]);
    const { samples, codec } = (await indexOf(asFile(file)))!;
    expect(codec).toBe('avc1.640028');
    expect(samples.map((s) => [...file.slice(s.at, s.at + s.size)])).toEqual([[1, 1, 1, 1, 1], [2, 2, 2], [3, 3, 3, 3], [1, 1], [2, 2, 2, 2, 2, 2]]);
    expect(samples.map((s) => s.key)).toEqual([true, false, false, true, false]);
    // Shown in another order than stored, and counted from the first one shown.
    expect(samples.map((s) => Math.round(s.time * 30))).toEqual([0, 2, 1, 3, 4]);
  });
  it('gives nothing for a file that is not a video, or is cut short', async () => {
    const file = mp4(track, pictures);
    expect(await indexOf(asFile(new Uint8Array(500).fill(7)))).toBeNull();
    expect(await indexOf(asFile(new Uint8Array()))).toBeNull();
    expect(await indexOf(asFile(file.slice(0, 300)))).toBeNull();
  });
});

describe('the sound track', () => {
  it('keeps each piece whole, about a second beside its pictures', () => {
    const file = mp4(track, pictures, sound);
    const count = (tag: string) => Buffer.from(file).toString('latin1').split(tag).length - 1;
    expect([count('mp4a'), count('soun'), count('vide')]).toEqual([1, 1, 1]);
    // Everything that went in is in the file, once.
    const media = [...pictures.map((p) => p.data), ...sound.frames].reduce((n, d) => n + d.length, 0);
    expect(file.length - (Buffer.from(file).indexOf('mdat', 0, 'latin1') + 4)).toBe(media);
  });
});
