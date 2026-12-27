import { mp4, type Mp4Picture, type Mp4Track } from './mp4';

/**
 * Lays text over a clip and gives back a finished reel (BACKLOG.md, 1). It steps through the clip one
 * picture at a time, so a slow phone takes longer but never drops a picture. Recording the clip while
 * it played kept 11 pictures of 300 on a busy computer (27 Dec 2026).
 */
export const REEL = { width: 1080, height: 1920, longest: 10 };

export interface ReelWords {
  line: string;
  greeting: string;
  handle: string;
}

/** Pure: words broken into lines no wider than `width`, evened out so no word is left alone at the end. */
export function wrapLines(text: string, width: number, measure: (s: string) => number): string[] {
  const fill = (max: number) =>
    text.split('\n').flatMap((part) => {
      const lines: string[] = [];
      let line = '';
      for (const word of part.trim().split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (line && measure(next) > max) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      return line ? [...lines, line] : lines;
    });
  let best = fill(width);
  // The narrowest width that keeps the same number of lines gives the most even ones.
  for (let w = width * 0.97; w > width * 0.4; w *= 0.97) {
    const tighter = fill(w);
    if (tighter.length > best.length || tighter.some((l) => measure(l) > w)) break;
    best = tighter;
  }
  return best;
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

const FONTS = ['600 78px Lora', '600 84px "Dancing Script"', '400 30px Inter'];
export const loadReelFonts = () => Promise.all(FONTS.map((f) => document.fonts.load(f))).then(() => undefined, () => undefined);

/** White text in the upper third, clear of Instagram's own buttons (top 250, bottom 350, right side). */
export function drawWords(canvas: HTMLCanvasElement, words: ReelWords) {
  const { width: W, height: H } = REEL;
  canvas.width = W; // also clears it
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  Object.assign(c, { textAlign: 'center', fillStyle: '#fff', shadowColor: 'rgba(0,0,0,.55)', shadowBlur: 24, shadowOffsetY: 3 });
  let size = 82;
  let lines: string[];
  do {
    size -= 4;
    c.font = `600 ${size}px Lora, Georgia, serif`;
    lines = wrapLines(words.line, 840, (s) => c.measureText(s).width);
  } while (size > 44 && (lines.length > 5 || lines.some((l) => c.measureText(l).width > 860)));
  let y = 400;
  for (const l of lines) {
    c.fillText(l, W / 2, y, 860);
    y += size * 1.3;
  }
  c.font = '600 84px "Dancing Script", cursive';
  if (words.greeting.trim()) c.fillText(words.greeting.trim(), W / 2, y + 40, 860);
  c.font = '400 30px Inter, sans-serif';
  c.globalAlpha = 0.85;
  c.fillText(words.handle, W / 2, H - 400);
}

/** The clip fills the 9:16 frame (its sides or top are cut if it has another shape), then the text. */
export function drawReel(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, words: HTMLCanvasElement) {
  const { videoWidth: vw, videoHeight: vh } = video;
  if (!vw || !vh) return;
  const s = Math.max(REEL.width / vw, REEL.height / vh);
  ctx.drawImage(video, (REEL.width - vw * s) / 2, (REEL.height - vh * s) / 2, vw * s, vh * s);
  ctx.drawImage(words, 0, 0);
}

export const reelSeconds = (video: HTMLVideoElement) => Math.min(video.duration || 0, REEL.longest);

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
function goTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((yes, no) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', done);
      yes();
    };
    const timer = setTimeout(() => {
      video.removeEventListener('seeked', done);
      no(new Error('The clip stopped part of the way. Try another clip.'));
    }, 10_000);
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

export async function makeReel(video: HTMLVideoElement, canvas: HTMLCanvasElement, words: HTMLCanvasElement, onStep: (part: number) => void): Promise<MadeReel> {
  const fps = await rateOf(video);
  const config = await encoderSettings(fps);
  if (!config) throw new Error('This browser cannot make videos. Try Chrome.');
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
    const count = Math.max(1, Math.floor(reelSeconds(video) * fps + 0.01));
    for (let i = 0; i < count; i++) {
      // The middle of a picture's time, so rounding never lands on its neighbour.
      await goTo(video, Math.min((i + 0.5) / fps, video.duration - 0.001));
      drawReel(ctx, video, words);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % Math.round(fps * 2) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 4 && !failed) await new Promise((r) => setTimeout(r, 4));
      if (failed) throw failed;
      onStep((i + 1) / count);
    }
    await encoder.flush();
    if (failed) throw failed;
    if (!track || pictures.length !== count) throw new Error('The phone did not finish the video. Please try again.');
    return { blob: new Blob([mp4(track, pictures) as Uint8Array<ArrayBuffer>], { type: 'video/mp4' }), fps, pictures: count };
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
