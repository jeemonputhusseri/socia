/**
 * Packs H.264 pictures from the browser's own encoder (WebCodecs) into a plain MP4 file: one video
 * track, a sound track if there is one, the index before the pictures. Small on purpose: only what a reel needs.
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

/** Sound from the browser's own AAC encoder. */
export interface Mp4Sound {
  rate: number;
  channels: number;
  /** The encoder's set-up record (decoderConfig.description, an "AudioSpecificConfig"). */
  config: Uint8Array;
  /** Each holds 1024 samples. */
  frames: Uint8Array[];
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

/** Pure: how many pictures, and how many pieces of sound, go in each run: about a second of each, side by side, so a player never has to jump. */
function runs(pictures: number, fps: number, sound?: Mp4Sound): [number, number][] {
  if (!sound?.frames.length) return [[pictures, 0]];
  const out: [number, number][] = [];
  const each = Math.round(fps);
  for (let p = 0, s = 0; p < pictures || s < sound.frames.length; ) {
    const p2 = Math.min(pictures, p + each);
    const s2 = p2 === pictures ? sound.frames.length : Math.min(sound.frames.length, Math.ceil(((p2 / fps) * sound.rate) / 1024));
    out.push([p2 - p, s2 - s]);
    [p, s] = [p2, s2];
  }
  return out;
}

/** Where a track's samples sit in the file: one chunk for each run that has some. */
const places = (counts: number[], at: number[]) => {
  const used = counts.flatMap((n, i) => (n ? [[n, at[i]]] : []));
  return [full('stsc', 0, u32(used.length), used.flatMap(([n], i) => [...u32(i + 1), ...u32(n), ...u32(1)])), full('stco', 0, u32(used.length), used.flatMap(([, a]) => u32(a)))];
};

export function mp4(track: Mp4Track, pictures: Mp4Picture[], sound?: Mp4Sound): Uint8Array {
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
  const side = runs(pictures.length, track.fps, sound);
  const body: Uint8Array[] = [];
  const pictureAt: number[] = [];
  const soundAt: number[] = [];
  let bytes = 0;
  const put = (part: Uint8Array) => {
    body.push(part);
    bytes += part.length;
  };
  side.reduce(
    ([p, s], [ps, ss]) => {
      pictureAt.push(bytes);
      for (let i = p; i < p + ps; i++) put(pictures[i].data);
      soundAt.push(bytes);
      for (let i = s; i < s + ss; i++) put(sound!.frames[i]);
      return [p + ps, s + ss];
    },
    [0, 0],
  );
  const soundTrack = (firstAt: number) => {
    if (!sound?.frames.length) return [];
    const { rate, channels, config, frames } = sound;
    const ticks = frames.length * 1024;
    const conf = [0x05, config.length, ...config];
    const dec = [0x04, 13 + conf.length, 0x40, 0x15, 0, 0, 0, ...u32(0), ...u32(0), ...conf];
    const es = [0x03, 3 + dec.length + 3, 0, 2, 0, ...dec, 0x06, 1, 2];
    return [
      box(
        'trak',
        full('tkhd', 3, u32(0), u32(0), u32(2), u32(0), u32(Math.min(length, Math.round((ticks / rate) * scale))), zeros(12), u16(0x100), u16(0), MATRIX, u32(0), u32(0)),
        box(
          'mdia',
          full('mdhd', 0, u32(0), u32(0), u32(rate), u32(ticks), u16(0x55c4), u16(0)),
          full('hdlr', 0, u32(0), text('soun'), zeros(12), text('Sound'), [0]),
          box(
            'minf',
            full('smhd', 0, zeros(4)),
            box('dinf', full('dref', 0, u32(1), full('url ', 1))),
            box(
              'stbl',
              full('stsd', 0, u32(1), box('mp4a', zeros(6), u16(1), zeros(8), u16(channels), u16(16), zeros(4), u32(rate * 65536), full('esds', 0, es))),
              full('stts', 0, u32(1), u32(frames.length), u32(1024)),
              full('stsz', 0, u32(0), u32(frames.length), frames.flatMap((f) => u32(f.length))),
              ...places(side.map(([, n]) => n), soundAt.map((a) => a + firstAt)),
            ),
          ),
        ),
      ),
    ];
  };
  const moov = (firstAt: number) =>
    box(
      'moov',
      full('mvhd', 0, u32(0), u32(0), u32(scale), u32(length), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(sound?.frames.length ? 3 : 2)),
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
              full('stsz', 0, u32(0), u32(pictures.length), pictures.flatMap((p) => u32(p.data.length))),
              ...places(side.map(([n]) => n), pictureAt.map((a) => a + firstAt)),
            ),
          ),
        ),
      ),
      ...soundTrack(firstAt),
    );
  const ftyp = box('ftyp', text('isom'), u32(512), text('isom'), text('iso2'), text('avc1'), text('mp41'));
  // The index holds the place of the first picture, and its own size does not change with that number.
  const firstAt = ftyp.length + moov(0).length + 8;
  return join([ftyp, moov(firstAt), box('mdat', ...body)]);
}
