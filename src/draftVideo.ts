import { INKS, lum, needOf, shadowsOf, type Ink, type Need, type Shadow } from './ink';
import type { Mp4Sound } from './mp4';
import { readClip, type ClipReader } from './clipReader';
import { keptClip } from './draftStore';
import { drawVeil, fillWith, loadReelFonts, pack, REEL, type MadeReel } from './reelVideo';
import { atSpot, boxFor, nameFont, type NameBox } from './nameSpot';
import { FPS, LETTERS, lineAt, markFor, markOn, momentAt, SAFE, timeline, type DraftLine, type DraftMark, type DraftPart, type ReelDraft } from './reelDraft';

/** Draws a reel draft (reelDraft.ts) and makes the video from it, on the phone. */

const { width: W, height: H } = REEL;
/** The widest a line may be. A longer one gets smaller letters. */
const WIDEST = 920;

interface Laid {
  line: DraftLine;
  font: string;
  y: number;
  /** The words or letters of a line that comes in by them, and where each starts. Empty for other lines. */
  pieces: { text: string; x: number }[];
}
export interface Layout {
  lines: Laid[];
  /** The page's name. */
  mark: { text: string; size: number; box: NameBox; turn: number; strength: number; still: boolean } | null;
  shadow: Shadow;
  /** Where the words start and end, the page's name included. */
  top: number;
  bottom: number;
}

/** One letter as a reader sees it: an emoji is often several characters. */
const lettersOf = (text: string) => (typeof Intl.Segmenter === 'function' ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment) : Array.from(text));

/** Cuts a line where it comes in. The font must be set. Each piece stands exactly where it does in the whole line. */
function cut(ctx: CanvasRenderingContext2D, line: DraftLine): Laid['pieces'] {
  if (line.move !== 'words' && line.move !== 'typed') return [];
  const text = line.text.trim();
  const wide = (s: string) => ctx.measureText(s).width;
  const left = (W - wide(text)) / 2;
  let before = '';
  return (line.move === 'words' ? (text.match(/\S+\s*/g) ?? []) : lettersOf(text)).map((piece) => {
    before += piece;
    return { text: piece, x: left + wide(before) - wide(piece) };
  });
}

/** Sets a part's lines under each other around its middle. The room between them follows the size of the letters. `each`: other parts may have the name somewhere else. */
export function layOut(ctx: CanvasRenderingContext2D, part: Pick<DraftPart, 'lines' | 'place' | 'shadow'>, mark: DraftMark, handle: string, each = false): Layout {
  const rows = part.lines
    .filter((l) => l.text.trim())
    .map((line) => {
      const font = (px: number) => LETTERS[line.letters].font.replace('{}', px.toFixed(1));
      ctx.font = font(line.size);
      const size = line.size * Math.min(1, WIDEST / Math.max(1, ctx.measureText(line.text.trim()).width));
      ctx.font = font(size);
      return { line, font: font(size), size, pieces: cut(ctx, line) };
    });
  let y = 0;
  const lines = rows.map((r, i) => {
    y += i ? r.size * 0.72 + rows[i - 1].size * 0.26 + 30 : r.size * 0.72;
    return { line: r.line, font: r.font, pieces: r.pieces, y };
  });
  const tall = rows.length ? y + rows[rows.length - 1].size * 0.26 : 0;
  const top = part.place * H - tall / 2;
  const set = { lines: lines.map((l) => ({ ...l, y: Math.round(l.y + top) })), shadow: part.shadow ?? 'none', top, bottom: top + tall };
  const text = markOn(part, mark, handle);
  if (!text) return { ...set, mark: null };
  const { size, strength } = mark;
  ctx.font = nameFont(size);
  const wide = ctx.measureText(text).width;
  if (mark.spot) return { ...set, mark: { text, size, strength, box: boxFor(mark.spot, wide, size, REEL), turn: mark.spot.turn, still: !each } };
  // Low: always at one height, just above what Instagram puts at the foot. Words that reach so far push it down.
  const low = SAFE.bottom * H - 12;
  const under = Math.round(set.bottom + mark.size + 34);
  const still = mark.place === 'low' || !rows.length;
  const markY = still ? Math.max(low, rows.length ? under : 0) : under;
  const box = { x: W / 2, y: markY - size * 0.33, halfW: wide / 2, halfH: size * 0.6 };
  return { ...set, ...(still ? {} : { bottom: markY + size * 0.3 }), mark: { text, size, strength, box, turn: 0, still: still && !each } };
}

/** Pure: words that sit where Instagram puts its own buttons and text. */
export const outside = (l: Layout) => l.lines.length > 0 && (l.top < SAFE.top * H - 8 || l.bottom > SAFE.bottom * H + 8);

/** `t` is the seconds into the part, or 'all' to see every line in its place. */
export function drawWords(ctx: CanvasRenderingContext2D, layout: Layout, ink: Ink, t: number | 'all', part: { seconds: number; first: boolean; last: boolean }) {
  shadowsOf(ctx, ink, layout.shadow, () => writeWords(ctx, layout, ink, t, part));
  writeWords(ctx, layout, ink, t, part);
}
function writeWords(ctx: CanvasRenderingContext2D, layout: Layout, ink: Ink, t: number | 'all', part: { seconds: number; first: boolean; last: boolean }) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = INKS[ink].fill;
  for (const { line, font, y, pieces } of layout.lines) {
    const { alpha, below, scale, each } = t === 'all' ? { alpha: 1, below: 0, scale: 1, each: null } : lineAt(line, t, part, pieces.length);
    if (alpha <= 0) continue;
    ctx.globalAlpha = alpha;
    ctx.font = font;
    if (each) {
      ctx.textAlign = 'left';
      pieces.forEach((p, n) => {
        ctx.globalAlpha = alpha * each[n];
        if (each[n] > 0) ctx.fillText(p.text, p.x, y);
      });
      ctx.textAlign = 'center';
    } else if (scale !== 1) {
      ctx.save();
      ctx.translate(W / 2, y);
      ctx.scale(scale, scale);
      ctx.fillText(line.text.trim(), 0, 0);
      ctx.restore();
    } else ctx.fillText(line.text.trim(), W / 2, y + below);
  }
  const { mark } = layout;
  if (mark) {
    // Under the words, or in its own place on each part, it comes and goes with the words. Otherwise it simply stays, through every change.
    const { alpha } = t === 'all' || mark.still ? { alpha: 1 } : lineAt({ at: 0 }, t, part);
    ctx.globalAlpha = alpha * mark.strength;
    ctx.font = nameFont(mark.size);
    atSpot(ctx, mark.box, mark.turn, mark.size, (y) => ctx.fillText(mark.text, 0, y));
  }
  ctx.restore();
}

/** The clip's picture and its even shade; no words yet. */
export function drawPicture(ctx: CanvasRenderingContext2D, picture: CanvasImageSource, pw: number, ph: number, shade: number, layout: Layout, ink: Ink) {
  fillWith(ctx, picture, pw, ph, W, H);
  if (layout.lines.length) drawVeil(ctx, { amount: shade, end: Math.max(0, Math.min(layout.bottom, H - 420)), ink });
}

/** What is behind the words, from a picture without them (ink.ts says how much shade that needs). */
export function needBehind(canvas: HTMLCanvasElement, layout: Layout): Need {
  const small = Object.assign(document.createElement('canvas'), { width: 108, height: 192 });
  const c = small.getContext('2d', { alpha: false, willReadFrequently: true })!;
  c.drawImage(canvas, 0, 0, 108, 192);
  const from = Math.max(0, Math.floor(layout.top / 10));
  const rows = Math.max(1, Math.min(192 - from, Math.ceil((layout.bottom - layout.top) / 10)));
  return needOf(c.getImageData(8, from, 92, rows).data, c.getImageData(0, 0, 108, 192).data);
}

/** Pure: how much shade makes words this easy to read, for the slider. */
export function shadeFor(need: Need, ink: Ink): number {
  const { light, rgb, veil } = INKS[ink];
  const own = lum(rgb[0], rgb[1], rgb[2]) + 0.05;
  const back = light ? need.high : need.low;
  for (let shade = 0; shade < 0.8; shade += 0.02) {
    const mixed = veil.map((v) => back * 255 * (1 - shade) + v * shade);
    const behind = lum(mixed[0], mixed[1], mixed[2]) + 0.05;
    if ((light ? own / behind : behind / own) >= (light ? 3 : 4.5)) return Math.round(shade * 100) / 100;
  }
  return 0.8;
}

/** The draft's music, cut to the reel's length and faded out at the end. Null when this browser cannot write sound. */
export async function soundFor(file: string, seconds: number): Promise<Mp4Sound | null> {
  const rate = 48_000;
  const channels = 2;
  const settings: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: channels, bitrate: 192_000 };
  if (typeof AudioEncoder === 'undefined' || !(await AudioEncoder.isConfigSupported(settings).catch(() => null))?.supported) return null;
  const res = await fetch(file);
  if (!res.ok) throw new Error('The music did not come through. Try again, or turn it off.');
  const room = new OfflineAudioContext(channels, Math.ceil(seconds * rate), rate);
  const source = room.createBufferSource();
  source.buffer = await room.decodeAudioData(await res.arrayBuffer());
  const gain = room.createGain();
  source.connect(gain).connect(room.destination);
  // Music as long as the reel has its own ending. Cut short, it needs one.
  if (source.buffer.duration > seconds + 0.2) {
    gain.gain.setValueAtTime(1, Math.max(0, seconds - 1.5));
    gain.gain.linearRampToValueAtTime(0, seconds);
  }
  source.start();
  const played = await room.startRendering();

  const frames: Uint8Array[] = [];
  let config: Uint8Array | undefined;
  let failed: Error | undefined;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d && !config) config = (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer)).slice();
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push(data);
    },
    error: (e) => (failed ??= e),
  });
  try {
    encoder.configure(settings);
    for (let at = 0; at < played.length; at += rate) {
      const n = Math.min(rate, played.length - at);
      const data = new Float32Array(n * channels);
      for (let c = 0; c < channels; c++) data.set(played.getChannelData(c).subarray(at, at + n), c * n);
      const sound = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: channels, timestamp: Math.round((at / rate) * 1e6), data });
      encoder.encode(sound);
      sound.close();
    }
    await encoder.flush();
    if (failed) throw failed;
    return config && frames.length ? { rate, channels, config, frames } : null;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

export interface MadeDraft extends MadeReel {
  /** False when music was wanted and this browser could not put it in. */
  sound: boolean;
}

/** Makes the whole reel. `bare` leaves the words and their shade off, to finish it in Edits. */
export async function makeDraft(draft: ReelDraft, canvas: HTMLCanvasElement, host: HTMLElement | null, handle: string, bare: boolean, onStep: (part: number) => void, signal: AbortSignal): Promise<MadeDraft> {
  await loadReelFonts();
  const { parts, ink } = draft;
  const times = timeline(parts);
  const count = times[times.length - 1].to;
  const ruler = document.createElement('canvas').getContext('2d')!;
  const layouts = parts.map((p) => layOut(ruler, bare ? { ...p, lines: [] } : p, markFor(draft, p), bare ? '' : handle, draft.markEach));
  const sound = draft.sound && draft.soundOn ? await soundFor(draft.sound.file, count / FPS) : null;
  // Only the clip on screen and the one that melts into it are open: a phone cannot hold many.
  const open = new Map<number, ClipReader>();
  const close = (keep: (n: number) => boolean) => {
    for (const [n, r] of open) {
      if (keep(n)) continue;
      r.close();
      open.delete(n);
    }
  };
  const show = async (ctx: CanvasRenderingContext2D, n: number, i: number) => {
    const part = parts[n];
    let reader = open.get(n);
    if (!reader) {
      const file = part.clip && (await keptClip(part.clip));
      if (!file) throw new Error(`Part ${n + 1} has no clip on this phone yet.`);
      open.set(n, (reader = await readClip(file, part.start, host)));
    }
    const { picture, width, height } = await reader.at(part.start + ((i - times[n].from) / FPS) * part.speed);
    drawPicture(ctx, picture, width, height, part.shade, layouts[n], ink);
  };
  try {
    const made = await pack(canvas, { fps: FPS, count, cuts: times.map((t) => t.from), sound: sound ?? undefined, onStep, signal, fresh: () => close(() => false) }, async (ctx, i) => {
      const { n, into, melt } = momentAt(draft, times, i);
      ctx.globalAlpha = 1;
      if (into < melt) {
        await show(ctx, n - 1, i);
        ctx.globalAlpha = (into + 1) / (melt + 1);
      } else close((k) => k === n);
      try {
        await show(ctx, n, i);
      } finally {
        ctx.globalAlpha = 1;
      }
      drawWords(ctx, layouts[n], ink, into / FPS, { seconds: parts[n].seconds, first: n === 0, last: n === parts.length - 1 });
    });
    return { ...made, sound: !!sound || !draft.sound || !draft.soundOn };
  } finally {
    close(() => false);
  }
}
