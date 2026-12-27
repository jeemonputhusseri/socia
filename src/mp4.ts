/**
 * Packs H.264 pictures from the browser's own encoder (WebCodecs) into a plain MP4 file: one video
 * track, no sound, the index before the pictures. Small on purpose: only what a reel needs.
 */
export interface Mp4Picture {
  data: Uint8Array;
  /** Can be shown without the pictures before it. */
  key: boolean;
}

export interface Mp4Track {
  width: number;
  height: number;
  /** Pictures a second; every picture is shown for the same time. */
  fps: number;
  /** The encoder's set-up record (decoderConfig.description, an "avcC" box body). */
  avcC: Uint8Array;
  color?: { primaries?: string | null; transfer?: string | null; matrix?: string | null; fullRange?: boolean | null };
}

type Part = number[] | Uint8Array;
const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const zeros = (n: number) => new Array<number>(n).fill(0);

function join(parts: Part[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const box = (type: string, ...parts: Part[]) => {
  const body = join(parts);
  return join([u32(body.length + 8), text(type), body]);
};
/** A box with a version byte and three flag bytes in front. */
const full = (type: string, flags: number, ...parts: Part[]) => box(type, u32(flags), ...parts);

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);
/** The numbers the MP4 standard gives these names (ISO 23091-2). */
const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13 };
const MATRICES: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };

function colour(c: Mp4Track['color']): Part[] {
  const [p, t, m] = [PRIMARIES[c?.primaries ?? ''], TRANSFER[c?.transfer ?? ''], MATRICES[c?.matrix ?? '']];
  if (p === undefined || t === undefined || m === undefined) return [];
  return [box('colr', text('nclx'), u16(p), u16(t), u16(m), [c?.fullRange ? 128 : 0])];
}

export function mp4(track: Mp4Track, pictures: Mp4Picture[]): Uint8Array {
  if (!pictures.length || !pictures[0].key) throw new Error('A video must start with a full picture.');
  const { width, height } = track;
  const step = 1000; // each picture lasts 1000 ticks, so 29.97 a second stays exact
  const scale = Math.round(track.fps * step);
  const length = pictures.length * step;

  const avc1 = box(
    'avc1',
    zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff),
    box('avcC', track.avcC),
    ...colour(track.color),
  );
  const moov = (firstAt: number) =>
    box(
      'moov',
      full('mvhd', 0, u32(0), u32(0), u32(scale), u32(length), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)),
      box(
        'trak',
        full('tkhd', 3, u32(0), u32(0), u32(1), u32(0), u32(length), zeros(16), MATRIX, u32(width * 65536), u32(height * 65536)),
        box(
          'mdia',
          full('mdhd', 0, u32(0), u32(0), u32(scale), u32(length), u16(0x55c4), u16(0)),
          full('hdlr', 0, u32(0), text('vide'), zeros(12), text('Video'), [0]),
          box(
            'minf',
            full('vmhd', 1, zeros(8)),
            box('dinf', full('dref', 0, u32(1), full('url ', 1))),
            box(
              'stbl',
              full('stsd', 0, u32(1), avc1),
              full('stts', 0, u32(1), u32(pictures.length), u32(step)),
              full('stss', 0, u32(pictures.filter((p) => p.key).length), pictures.flatMap((p, i) => (p.key ? u32(i + 1) : []))),
              // All pictures sit in one run, right after each other.
              full('stsc', 0, u32(1), u32(1), u32(pictures.length), u32(1)),
              full('stsz', 0, u32(0), u32(pictures.length), pictures.flatMap((p) => u32(p.data.length))),
              full('stco', 0, u32(1), u32(firstAt)),
            ),
          ),
        ),
      ),
    );
  const ftyp = box('ftyp', text('isom'), u32(512), text('isom'), text('iso2'), text('avc1'), text('mp41'));
  // The index holds the place of the first picture, and its own size does not change with that number.
  const firstAt = ftyp.length + moov(0).length + 8;
  return join([ftyp, moov(firstAt), box('mdat', ...pictures.map((p) => p.data))]);
}
