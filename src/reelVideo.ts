import type { Card } from './cards';
import { mp4, type Mp4Picture, type Mp4Track } from './mp4';

/**
 * Lays text over a clip and gives back a finished reel (BACKLOG.md, 1). It steps through the clip one
 * picture at a time, so a slow phone takes longer but never drops a picture. Recording the clip while
 * it played kept 11 pictures of 300 on a busy computer (27 Dec 2026).
 */
export const REEL = { width: 1080, height: 1920, longest: 10 };

export interface ReelText {
  /** The package's on-screen cards, in seconds. */
  cards: Card[];
  /** The script line under the hook; '' for none. */
  greeting: string;
  /** The page's name, small, near the bottom; '' for none. */
  handle: string;
  look: Look;
}

/** What is on screen at one moment. */
export interface Words {
  line: string;
  greeting: string;
}

/** Pure: the cards fitted to the finished reel: the first from the first picture, the last to the end. */
export function fitCards(cards: Card[], seconds: number): Card[] {
  const sorted = cards.filter((c) => c.text.trim() && c.to > c.from).sort((a, b) => a.from - b.from);
  if (!sorted.length || seconds <= 0) return [];
  const planned = Math.max(...sorted.map((c) => c.to));
  const k = planned > seconds ? seconds / planned : 1; // a short clip shortens every card alike
  return sorted.map((c, i) => ({
    text: c.text.trim(),
    from: i === 0 ? 0 : c.from * k,
    to: i === sorted.length - 1 ? seconds : c.to * k,
  }));
}

/** Pure: the words at a moment. The greeting shows with the hook, and again for the last second. */
export function wordsAt(cards: Card[], greeting: string, seconds: number, time: number): Words {
  // Where two cards overlap, the later one has begun, so it wins.
  const at = cards.reduce((found, c, i) => (time >= c.from && time < c.to ? i : found), -1);
  const greet = at === 0 || !cards.length || time >= seconds - 1;
  return { line: cards[at]?.text ?? '', greeting: greet ? greeting.trim() : '' };
}

/** Pure: how long each clip runs when they are joined: all of it, or a fair share of the longest reel. */
export function shares(lengths: number[], longest = REEL.longest): number[] {
  const out = lengths.map(() => 0);
  let left = longest;
  // Shortest first: what a short clip does not need goes to the others.
  const order = lengths.map((_, i) => i).sort((a, b) => lengths[a] - lengths[b]);
  order.forEach((i, done) => {
    out[i] = Math.min(lengths[i], left / (order.length - done));
    left -= out[i];
  });
  return out;
}

/** Words that belong with the next one: a line reads better when it does not end on them. */
const LEANS = new Set('a an the and or but of to in on at for with from by is are was be your you my our its it\'s i we that this not'.split(' '));

/** Pure: words broken into the fewest lines no wider than `width`, evened out, and broken where the sentence pauses. */
export function wrapLines(text: string, width: number, measure: (s: string) => number): string[] {
  return text.split('\n').flatMap((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const even = (lines: number) => measure(words.join(' ')) / lines;
    /** The best way to set the words from `from` on in exactly `lines` lines; undefined when they do not fit. */
    const best = (from: number, lines: number, target: number): { cost: number; lines: string[] } | undefined => {
      let found: { cost: number; lines: string[] } | undefined;
      for (let to = from + 1; to <= words.length - (lines - 1); to++) {
        const line = words.slice(from, to).join(' ');
        const wide = measure(line);
        if (wide > width && to > from + 1) break;
        if (lines === 1 && to < words.length) continue;
        const rest = lines === 1 ? { cost: 0, lines: [] } : best(to, lines - 1, target);
        if (!rest) continue;
        const last = words[to - 1];
        const pause = to === words.length ? 0 : /[.,;:!?…]$/.test(last) ? -0.04 : LEANS.has(last.toLowerCase()) ? 0.06 : 0;
        const cost = ((wide - target) / width) ** 2 + pause + rest.cost;
        if (!found || cost < found.cost) found = { cost, lines: [line, ...rest.lines] };
      }
      return found;
    };
    for (let lines = 1; lines < words.length; lines++) {
      const set = best(0, lines, even(lines));
      if (set) return set.lines;
    }
    return words;
  });
}

export interface Seen {
  /** The picture's moment in the clip, in seconds. */
  time: number;
  /** How many pictures the browser had shown by then. */
  count: number;
}

/**
 * Pure: the clip's own pictures a second, from what was seen while it played. The browser's count of
 * pictures gives it, if every gap also fits that rate (a busy phone's count can be short). Failing that,
 * the rate that fits the gaps best. 24 is what the video tools make; 30 is the safe answer. Fast clips
 * are halved.
 */
export function clipRate(seen: Seen[]): number {
  const gaps = seen.slice(1).map((s, i) => s.time - seen[i].time).filter((g) => g > 0.005);
  if (!gaps.length) return 30;
  const off = (rate: number) => gaps.reduce((n, g) => n + Math.abs(g * rate - Math.round(g * rate)), 0) / gaps.length;
  const rates = [24, 25, 30, 50, 60];
  const [a, b] = [seen[0], seen[seen.length - 1]];
  const counted = (b.count - a.count) / (b.time - a.time);
  let rate = b.time - a.time > 0.4 ? rates.find((r) => Math.abs(counted - r) < r * 0.02 && off(r) < 0.06) : undefined;
  if (!rate && gaps.length >= 3) {
    const best = Math.min(...rates.map(off));
    if (best < 0.06) rate = rates.find((r) => off(r) < best + 0.01); // 25 also fits 50: the slower one is the clip's own
  }
  rate ??= 30;
  return rate > 30 ? rate / 2 : rate;
}

/** Two looks the page already uses. Its own covers show no winner (405 reels, 27 Dec 2026), so it is a matter of taste. */
export const LOOKS = {
  classic: { label: 'Classic', font: '700 {}px Merriweather, Georgia, serif', size: 80 },
  modern: { label: 'Modern', font: '600 {}px Poppins, Arial, sans-serif', size: 84 },
} as const;
export type Look = keyof typeof LOOKS;

/** The look picked last, kept on this phone. */
const LOOK_KEY = 'socia.reelLook';
export function savedLook(): Look {
  try {
    return localStorage.getItem(LOOK_KEY) === 'modern' ? 'modern' : 'classic';
  } catch {
    return 'classic';
  }
}
export function keepLook(look: Look) {
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    // not kept: the first look is used next time
  }
}

const FONT_SHEET =
  'https://fonts.googleapis.com/css2?family=Dancing+Script:wght@700&family=Inter:wght@500&family=Merriweather:wght@700&family=Poppins:wght@600&display=swap';
let fonts: Promise<void> | undefined;
/** The page's text style (scenes.ts TEXT_STYLE), loaded only when a reel is made. Without a connection plain fonts are used. */
export function loadReelFonts(): Promise<void> {
  fonts ??= (async () => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: FONT_SHEET });
    const loaded = new Promise<void>((yes, no) => {
      link.onload = () => yes();
      link.onerror = () => no(new Error('fonts'));
      setTimeout(() => no(new Error('fonts')), 8000);
    });
    document.head.append(link);
    await loaded;
    await Promise.all(['700 80px Merriweather', '600 80px Poppins', '700 92px "Dancing Script"', '500 30px Inter'].map((f) => document.fonts.load(f)));
  })().catch(() => {
    fonts = undefined; // tried again for the next clip
  });
  return fonts;
}

/** Writes a line twice: a wide soft shadow, then a tight dark one for a firm edge. */
export function putWords(c: CanvasRenderingContext2D, text: string, x: number, y: number) {
  Object.assign(c, { shadowColor: 'rgba(0,0,0,.4)', shadowBlur: 40, shadowOffsetY: 4 });
  c.fillText(text, x, y, 880);
  Object.assign(c, { shadowColor: 'rgba(0,0,0,.6)', shadowBlur: 10, shadowOffsetY: 2 });
  c.fillText(text, x, y, 880);
}

/**
 * White, centred words in the upper third, clear of what Instagram puts on top (its first 14% and its right
 * side) and inside the profile grid's 3:4 crop. Gives back where the words end.
 */
export function drawWords(canvas: HTMLCanvasElement, words: Words, handle: string, look: Look): number {
  const { width: W, height: H } = REEL;
  canvas.width = W; // also clears it
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  Object.assign(c, { textAlign: 'center', fillStyle: '#fff' });
  const put = (text: string, y: number) => putWords(c, text, W / 2, y);
  const { font, size: largest } = LOOKS[look];
  let size = largest + 4;
  let lines: string[];
  // Three lines when they fit at a good size, else four; smaller only when even that is not enough.
  do {
    size -= 4;
    c.font = font.replace('{}', String(size));
    lines = wrapLines(words.line, 840, (s) => c.measureText(s).width);
  } while (size > 44 && (lines.length > (size > largest - 12 ? 3 : 4) || lines.some((l) => c.measureText(l).width > 860)));
  let y = 390;
  for (const l of lines) {
    put(l, y);
    y += size * 1.34;
  }
  c.font = '700 92px "Dancing Script", cursive';
  if (words.greeting) put(words.greeting, (y += 40));
  const end = y + 30;
  c.font = '500 30px Inter, sans-serif';
  c.globalAlpha = 0.9;
  if (handle) put(handle, H - 400);
  return end;
}

/** The darkening is a warm brown, not black: black turns a pale morning grey. Its lightness is 18 of 255. */
export const SHADE = [32, 15, 6];
const SHADE_GREY = 18 / 255;

/**
 * Pure: how much to darken a picture (0 to 0.45) so white words on it keep a contrast of 3 to 1, the
 * accessibility rule for large text, on all but its brightest 5%.
 */
export function shadeFor(pixels: Uint8ClampedArray): number {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const light: number[] = [];
  for (let i = 0; i + 3 < pixels.length; i += 4) light.push(0.2126 * lin(pixels[i] / 255) + 0.7152 * lin(pixels[i + 1] / 255) + 0.0722 * lin(pixels[i + 2] / 255));
  if (!light.length) return 0;
  const l = light.sort((a, b) => a - b)[Math.floor(light.length * 0.95)];
  const grey = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  return grey <= 0.584 ? 0 : (grey - 0.584) / (grey - SHADE_GREY); // 0.584 is the lightest grey that white stands out from, 3 to 1
}

/** The darkening behind the words of one clip: `amount` down to `end`, then fading out. */
export interface Shade {
  amount: number;
  end: number;
}

/** Looks at the start, middle and end of the part of a clip that is used, where the words will be. */
export async function shadeOf(shot: Shot, end: number): Promise<Shade> {
  const small = Object.assign(document.createElement('canvas'), { width: 108, height: 192 });
  const c = small.getContext('2d', { alpha: false, willReadFrequently: true })!;
  let amount = 0;
  for (const part of [0, 0.5, 1]) {
    await goTo(shot.video, Math.max(0, Math.min(shot.start + shot.seconds * part, shot.video.duration - 0.05)));
    fillFrame(c, shot.video, 108, 192);
    const top = Math.round((300 / REEL.height) * 192);
    amount = Math.max(amount, shadeFor(c.getImageData(11, top, 86, Math.max(1, Math.round((end / REEL.height) * 192) - top)).data));
  }
  return { amount, end };
}

/** The clip fills the frame: its sides or top are cut if it has another shape. */
function fillFrame(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, width: number, height: number) {
  const { videoWidth: vw, videoHeight: vh } = video;
  if (!vw || !vh) return;
  const s = Math.max(width / vw, height / vh);
  ctx.drawImage(video, (width - vw * s) / 2, (height - vh * s) / 2, vw * s, vh * s);
}

/** The clip, the darkening where it is needed, then the words. */
export function drawReel(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, words: HTMLCanvasElement, shade: Shade) {
  fillFrame(ctx, video, REEL.width, REEL.height);
  if (shade.amount > 0) {
    const fade = shade.end + 420;
    const g = ctx.createLinearGradient(0, 0, 0, fade);
    // Eased, so no edge shows where it stops.
    for (const [at, part] of [[shade.end / fade, 1], [(shade.end + 140) / fade, 0.7], [(shade.end + 280) / fade, 0.25], [1, 0]]) g.addColorStop(at, `rgba(${SHADE},${shade.amount * part})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, REEL.width, fade);
  }
  ctx.drawImage(words, 0, 0);
}

/** One picked clip, and the part of it that goes in the reel. */
export interface Shot {
  video: HTMLVideoElement;
  start: number;
  seconds: number;
}

/** Waits while the phone shows another app: a hidden page may not load pictures. */
const inView = () =>
  document.hidden
    ? new Promise<void>((yes) => {
        const seen = () => {
          if (document.hidden) return;
          document.removeEventListener('visibilitychange', seen);
          yes();
        };
        document.addEventListener('visibilitychange', seen);
      })
    : Promise.resolve();

/** Plays the start of the clip to learn how many pictures a second it has. */
async function rateOf(video: HTMLVideoElement): Promise<number> {
  if (!('requestVideoFrameCallback' in video)) return 30;
  await goTo(video, 0);
  const seen: Seen[] = [];
  let on = true;
  const tick = (_: number, m: VideoFrameCallbackMetadata) => {
    seen.push({ time: m.mediaTime, count: m.presentedFrames });
    if (on) video.requestVideoFrameCallback(tick);
  };
  video.requestVideoFrameCallback(tick);
  await video.play().catch(() => undefined);
  for (let waited = 0; waited < 2500 && seen.length < 12 && !video.ended; waited += 100) await new Promise((r) => setTimeout(r, 100));
  on = false;
  video.pause();
  return clipRate(seen);
}

/** Moves to a moment in the clip and waits until that picture can be drawn. */
export function goTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((yes, no) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', done);
      yes();
    };
    const late = () => {
      if (document.hidden) {
        timer = setTimeout(late, 10_000); // not the clip's fault: the page is out of sight
        return;
      }
      video.removeEventListener('seeked', done);
      no(new Error('The clip stopped part of the way. Try another clip.'));
    };
    let timer = setTimeout(late, 10_000);
    video.addEventListener('seeked', done);
    video.currentTime = time;
  });
}

async function encoderSettings(fps: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of ['avc1.640028', 'avc1.4D0028', 'avc1.42E028']) {
    const config: VideoEncoderConfig = { codec, width: REEL.width, height: REEL.height, bitrate: 10_000_000, framerate: fps, avc: { format: 'avc' } };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return config;
  }
  return null;
}
export const canMakeReels = async () => !!(await encoderSettings(30));

export interface MadeReel {
  blob: Blob;
  fps: number;
  pictures: number;
}

/** Joins the shots, lays the words over them, and packs the video. `signal` stops it when the screen is left. */
export async function makeReel(shots: Shot[], text: ReelText, canvas: HTMLCanvasElement, onStep: (part: number) => void, signal: AbortSignal): Promise<MadeReel> {
  if (!shots.length) throw new Error('Pick a clip first.');
  await loadReelFonts();
  const fps = await rateOf(shots[0].video);
  const config = await encoderSettings(fps);
  if (!config) throw new Error('This browser cannot make videos. Try Chrome.');
  const counts = shots.map((s) => Math.max(1, Math.floor(s.seconds * fps + 0.01)));
  const count = counts.reduce((a, b) => a + b, 0);
  const seconds = count / fps;
  const cards = fitCards(text.cards, seconds);
  const drawn = new Map<string, HTMLCanvasElement>(); // each set of words is drawn once
  let end = 0;
  const layer = (time: number) => {
    const words = wordsAt(cards, text.greeting, seconds, time);
    const key = JSON.stringify(words);
    let made = drawn.get(key);
    if (!made) {
      made = document.createElement('canvas');
      end = Math.max(end, drawWords(made, words, text.handle, text.look));
      drawn.set(key, made);
    }
    return made;
  };
  for (const c of cards) layer(c.from); // drawn now, to know how far down the words go
  const shades: Shade[] = [];
  for (const shot of shots) shades.push(await shadeOf(shot, end));
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const pictures: Mp4Picture[] = [];
  let track: Mp4Track | undefined;
  let failed: Error | undefined;
  let lastTime = -1;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const d = meta?.decoderConfig;
      if (d?.description && !track) {
        const src = d.description;
        const bytes = ArrayBuffer.isView(src) ? new Uint8Array(src.buffer, src.byteOffset, src.byteLength) : new Uint8Array(src);
        track = { width: REEL.width, height: REEL.height, fps, avcC: bytes.slice(), color: d.colorSpace };
      }
      if (chunk.timestamp <= lastTime) failed ??= new Error('This phone gave the pictures out of order.');
      lastTime = chunk.timestamp;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      pictures.push({ data, key: chunk.type === 'key' });
    },
    error: (e) => {
      failed ??= e;
    },
  });
  try {
    encoder.configure(config);
    let i = 0;
    for (const [n, shot] of shots.entries()) {
      for (let k = 0; k < counts[n]; k++, i++) {
        await inView();
        signal.throwIfAborted();
        // The middle of a picture's time, so rounding never lands on its neighbour.
        await goTo(shot.video, Math.min(shot.start + (k + 0.5) / fps, shot.video.duration - 0.001));
        drawReel(ctx, shot.video, layer(i / fps), shades[n]);
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
        // A full picture every 2 seconds, and at each cut.
        encoder.encode(frame, { keyFrame: k === 0 || i % Math.round(fps * 2) === 0 });
        frame.close();
        while (encoder.encodeQueueSize > 4 && !failed) await new Promise((r) => setTimeout(r, 4));
        if (failed) throw failed;
        onStep((i + 1) / count);
      }
    }
    await encoder.flush();
    if (failed) throw failed;
    if (!track || pictures.length !== count) throw new Error('The phone did not finish the video. Please try again.');
    return { blob: new Blob([mp4(track, pictures) as Uint8Array<ArrayBuffer>], { type: 'video/mp4' }), fps, pictures: count };
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
