/**
 * Finds the pictures in an MP4 clip, so they can be decoded one after the other (clipReader.ts). Jumping
 * through a clip with a <video> took 150 to 240 ms a picture on a computer (31 Dec 2026), minutes for a
 * whole reel. Reads H.264 files, whole or stored in pieces ("moof", as Pixabay's newer ones are). Anything
 * else gives null and is played the slow way.
 */
export interface ClipIndex {
  /** For the decoder: "avc1.640033", and its set-up record. */
  codec: string;
  avcC: Uint8Array;
  width: number;
  height: number;
  /** In the order they are stored, which is the order to decode them in. */
  samples: { at: number; size: number; /** seconds */ time: number; key: boolean }[];
}

interface Box {
  type: string;
  from: number;
  to: number;
}

const name = (v: DataView, at: number) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));

function boxes(v: DataView, from: number, to: number): Box[] {
  const out: Box[] = [];
  for (let at = from; at + 8 <= to; ) {
    let size = v.getUint32(at);
    let head = 8;
    if (size === 1) {
      size = Number(v.getBigUint64(at + 8));
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head || at + size > to) break;
    out.push({ type: name(v, at + 4), from: at + head, to: at + size });
    at += size;
  }
  return out;
}

const dig = (v: DataView, box: Box, ...path: string[]): Box | undefined => {
  let at: Box | undefined = box;
  for (const type of path) at = at && boxes(v, at.from, at.to).find((b) => b.type === type);
  return at;
};

type Sample = ClipIndex['samples'][number];
/** Times in the file's own ticks, not yet from 0. */
interface Track extends ClipIndex {
  id: number;
  scale: number;
  /** For a file in pieces: what a picture has when its piece does not say. Null for a whole file. */
  usual: { ticks: number; size: number; flags: number } | null;
}

/** Pure: the video track in a "moov" box's body, with its pictures if it lists them. */
function readTrack(body: ArrayBuffer): Track | null {
  try {
    const v = new DataView(body);
    const moov = { type: 'moov', from: 0, to: body.byteLength };
    const trak = boxes(v, 0, body.byteLength).find((b) => {
      const hdlr = b.type === 'trak' && dig(v, b, 'mdia', 'hdlr');
      return hdlr && name(v, hdlr.from + 8) === 'vide';
    });
    if (!trak) return null;
    // Turned on its side by the phone that filmed it: only the browser's own player turns it back.
    const tkhd = dig(v, trak, 'tkhd')!;
    const id = v.getUint32(tkhd.from + (v.getUint8(tkhd.from) === 1 ? 20 : 12));
    const matrix = tkhd.from + (v.getUint8(tkhd.from) === 1 ? 52 : 40);
    if (v.getUint32(matrix) !== 0x10000 || v.getUint32(matrix + 16) !== 0x10000) return null;
    const mdhd = dig(v, trak, 'mdia', 'mdhd')!;
    const scale = v.getUint32(mdhd.from + (v.getUint8(mdhd.from) === 1 ? 20 : 12));
    const stbl = dig(v, trak, 'mdia', 'minf', 'stbl')!;
    const get = (type: string) => dig(v, stbl, type);

    const entry = boxes(v, get('stsd')!.from + 8, get('stsd')!.to)[0];
    if (!entry || !['avc1', 'avc3'].includes(entry.type)) return null;
    const conf = boxes(v, entry.from + 78, entry.to).find((b) => b.type === 'avcC');
    if (!conf) return null;
    const avcC = new Uint8Array(body.slice(conf.from, conf.to));
    const codec = `avc1.${[...avcC.slice(1, 4)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;

    const track = { id, scale, codec, avcC, width: v.getUint16(entry.from + 24), height: v.getUint16(entry.from + 26) };
    const pieces = dig(v, moov, 'mvex');
    if (pieces) {
      const trex = boxes(v, pieces.from, pieces.to).find((b) => b.type === 'trex' && v.getUint32(b.from + 4) === id);
      return trex ? { ...track, samples: [], usual: { ticks: v.getUint32(trex.from + 12), size: v.getUint32(trex.from + 16), flags: v.getUint32(trex.from + 20) } } : null;
    }

    /** A table of number rows: [count, then `wide` numbers each]. */
    const table = (type: string, wide: number, skip = 4) => {
      const b = get(type);
      if (!b) return null;
      const count = v.getUint32(b.from + skip);
      if (b.from + skip + 4 + count * wide * 4 > b.to) throw new Error('short');
      return { count, at: (row: number, col: number) => v.getUint32(b.from + skip + 4 + (row * wide + col) * 4) };
    };
    const stsz = get('stsz')!;
    const same = v.getUint32(stsz.from + 4);
    const count = v.getUint32(stsz.from + 8);
    const sizes = same ? null : table('stsz', 1, 8)!;
    if (!count) return null;

    const times: number[] = [];
    const stts = table('stts', 2)!;
    for (let r = 0, t = 0; r < stts.count; r++) for (let n = stts.at(r, 0); n > 0 && times.length < count; n--, t += stts.at(r, 1)) times.push(t);
    const ctts = table('ctts', 2);
    if (ctts) for (let r = 0, i = 0; r < ctts.count; r++) for (let n = ctts.at(r, 0); n > 0 && i < count; n--, i++) times[i] += ctts.at(r, 1) | 0;
    if (times.length !== count) return null;

    const stss = table('stss', 1);
    const keys = stss && new Set(Array.from({ length: stss.count }, (_, r) => stss.at(r, 0) - 1));
    const wideAt = get('co64');
    const chunks = wideAt ? null : table('stco', 1)!;
    const chunkCount = wideAt ? v.getUint32(wideAt.from + 4) : chunks!.count;
    const chunkAt = (c: number) => (wideAt ? Number(v.getBigUint64(wideAt.from + 8 + c * 8)) : chunks!.at(c, 0));
    const stsc = table('stsc', 3)!;
    const samples: Sample[] = [];
    for (let c = 0, run = 0; c < chunkCount && samples.length < count; c++) {
      while (run + 1 < stsc.count && stsc.at(run + 1, 0) <= c + 1) run++;
      let at = chunkAt(c);
      for (let n = stsc.at(run, 1); n > 0 && samples.length < count; n--) {
        const i = samples.length;
        const size = sizes ? sizes.at(i, 0) : same;
        samples.push({ at, size, time: times[i], key: !keys || keys.has(i) });
        at += size;
      }
    }
    return samples.length === count ? { ...track, samples, usual: null } : null;
  } catch {
    return null; // cut short or odd
  }
}

/** A picture that needs others before it has this mark. */
const NOT_KEY = 0x10000;

/** Pure: the pictures in one piece. `at` is where its "moof" box starts in the file, `clock` when it starts if it does not say. */
function readPiece(body: ArrayBuffer, at: number, track: Track, clock: number): { samples: Sample[]; clock: number } {
  const v = new DataView(body);
  const samples: Sample[] = [];
  for (const traf of boxes(v, 0, body.byteLength).filter((b) => b.type === 'traf')) {
    const tfhd = dig(v, traf, 'tfhd')!;
    if (v.getUint32(tfhd.from + 4) !== track.id) continue;
    const has = v.getUint32(tfhd.from) & 0xffffff;
    let p = tfhd.from + 8;
    const next = (bit: number, usual: number, bytes = 4) => {
      if (!(has & bit)) return usual;
      p += bytes;
      return bytes === 8 ? Number(v.getBigUint64(p - 8)) : v.getUint32(p - 4);
    };
    const base = next(0x1, at, 8);
    next(0x2, 0);
    const usual = { ticks: next(0x8, track.usual!.ticks), size: next(0x10, track.usual!.size), flags: next(0x20, track.usual!.flags) };
    const tfdt = dig(v, traf, 'tfdt');
    if (tfdt) clock = v.getUint8(tfdt.from) === 1 ? Number(v.getBigUint64(tfdt.from + 4)) : v.getUint32(tfdt.from + 4);
    let from = base;
    for (const trun of boxes(v, traf.from, traf.to).filter((b) => b.type === 'trun')) {
      const says = v.getUint32(trun.from) & 0xffffff;
      const count = v.getUint32(trun.from + 4);
      let q = trun.from + 8;
      const read = (bit: number, other: number) => {
        if (!(says & bit)) return other;
        q += 4;
        return v.getUint32(q - 4);
      };
      if (says & 0x1) from = base + (read(0x1, 0) | 0);
      const firstFlags = read(0x4, -1);
      for (let n = 0; n < count; n++) {
        const ticks = read(0x100, usual.ticks);
        const size = read(0x200, usual.size);
        const own = read(0x400, usual.flags);
        const late = read(0x800, 0) | 0;
        const flags = n === 0 && firstFlags >= 0 ? firstFlags : own;
        samples.push({ at: from, size, time: clock + late, key: !(flags & NOT_KEY) });
        from += size;
        clock += ticks;
      }
    }
  }
  return { samples, clock };
}

/** Reads only a file's lists of pictures, wherever in the file they sit. */
export async function indexOf(file: Blob): Promise<ClipIndex | null> {
  let track: Track | null = null;
  let clock = 0;
  const samples: Sample[] = [];
  try {
    for (let at = 0; at + 8 <= file.size; ) {
      const v = new DataView(await file.slice(at, at + 16).arrayBuffer());
      let size = v.getUint32(0);
      let head = 8;
      if (size === 1 && v.byteLength === 16) {
        size = Number(v.getBigUint64(8));
        head = 16;
      } else if (size === 0) size = file.size - at;
      if (size < head) return null;
      const type = name(v, 4);
      if (type === 'moov') {
        track = readTrack(await file.slice(at + head, at + size).arrayBuffer());
        if (!track) return null;
        samples.push(...track.samples);
        if (!track.usual) break; // it lists them all
      } else if (type === 'moof' && track) {
        const piece = readPiece(await file.slice(at + head, at + size).arrayBuffer(), at, track, clock);
        clock = piece.clock;
        for (const s of piece.samples) samples.push(s);
      }
      at += size;
    }
  } catch {
    return null; // cut short or odd
  }
  if (!track || !samples[0]?.key || samples.some((s) => s.at + s.size > file.size)) return null;
  const { codec, avcC, width, height, scale } = track;
  const first = samples.reduce((n, s) => Math.min(n, s.time), Infinity);
  return { codec, avcC, width, height, samples: samples.map((s) => ({ ...s, time: (s.time - first) / scale })) };
}
