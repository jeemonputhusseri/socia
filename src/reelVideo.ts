import type { Card } from './cards';
import { INKS, needOf, putWords, shadowsOf, together, veilFor, type Ink, type Need, type Shadow } from './ink';
import { atSpot, boxFor, NAME_SIZE, nameFont, widthOf, type NameSpot } from './nameSpot';
import { mp4, type Mp4Picture, type Mp4Sound, type Mp4Track } from './mp4';
import { lineAt, STEP, type Move } from './reelDraft';

/**
 * Lays text over a clip and gives back a finished reel (BACKLOG.md, 1). It steps through the clip one
 * picture at a time, so a slow phone takes longer but never drops a picture. Recording the clip while
 * it played kept 11 pictures of 300 on a busy computer (27 Dec 2026).
 */
export const REEL = { width: 1080, height: 1920, longest: 10 };

/**
 * Everything is laid out on REEL's 1080 x 1920, and the video is made larger: 2K (1440 x 2560), so letters and
 * clips stay sharp. A phone that cannot do that makes 1080 x 1920. Instagram takes reels up to 1920 wide and
 * 25 Mbps (its API page, read 1 Jan 2027), so 24 is as little loss as it allows.
 */
const SIZES = [
  { scale: 4 / 3, bitrate: 24_000_000, codecs: ['avc1.640032', 'avc1.640033', 'avc1.4D0032', 'avc1.42E032'] },
  { scale: 1, bitrate: 20_000_000, codecs: ['avc1.640028', 'avc1.4D0028', 'avc1.42E028'] },
];

export interface ReelText {
  /** The package's on-screen cards, in seconds. */
  cards: Card[];
  /** The script line under the hook; '' for none. */
  greeting: string;
  /** The page's name, small, signed under the words; '' for none. */
  handle: string;
  /** Where the name goes; right under the words when there is none. */
  spot?: NameSpot | null;
  look: Look;
  ink: Ink;
  /** 'none' also leaves the picture behind the words as it is. */
  shadow: Shadow;
  /** How each set of words comes in. */
  move: Move;
}

/** Pure: a video with nothing on it, to finish in another app. It gets no veil either. */
export const wordless = (t: ReelText) => !t.cards.length && !t.greeting && !t.handle;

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

/** Pure: the words at a moment. The greeting shows with the hook, and again for the last second. Soft has it above the quote, so there it stays: the quote would jump. */
export function wordsAt(cards: Card[], greeting: string, seconds: number, time: number, look: Look): Words {
  // Where two cards overlap, the later one has begun, so it wins.
  const at = cards.reduce((found, c, i) => (time >= c.from && time < c.to ? i : found), -1);
  const greet = look === 'soft' || at === 0 || !cards.length || time >= seconds - 1;
  return { line: cards[at]?.text ?? '', greeting: greet ? greeting.trim() : '' };
}

/** How far the words have come in. */
export interface Coming {
  /** The line: as in lineAt (reelDraft.ts). */
  alpha: number;
  below: number;
  scale: number;
  each: number[] | null;
  greeting: number;
}
/** All of them in their place. */
export const ALL_IN: Coming = { alpha: 1, below: 0, scale: 1, each: null, greeting: 1 };
const isIn = (c: Coming) => c.alpha === 1 && c.scale === 1 && !c.below && !c.each && c.greeting === 1;

/** The words are all there by this part of their time, so there is time left to read them. */
const IN_BY = 0.45;

/**
 * Pure: how far the words are in at a moment. Each card's words come in as it starts and leave before the next
 * one; the last ones stay. The greeting follows the line. The first picture of the reel has them all: it is the cover.
 */
export function comingAt(cards: Card[], seconds: number, time: number, look: Look, move: Move): Coming {
  if (move === 'none' || time <= 0) return ALL_IN;
  const i = cards.findLastIndex((c) => time >= c.from && time < c.to); // as in wordsAt
  const open = { seconds: 1000, first: false, last: true };
  const fade = (from: number, pace = 1) => lineAt({ at: 0, move: 'fade' }, (time - from) * pace, open).alpha;
  if (i < 0) return { ...ALL_IN, greeting: fade(cards.length ? seconds - 1 : 0) };
  const { from, to, text } = cards[i];
  const pieces = piecesOf(text, move).length;
  const need = 0.5 + (STEP[move] ?? 0) * Math.max(0, pieces - 1);
  const pace = Math.max(1, need / ((to - from) * IN_BY));
  const line = lineAt({ at: 0, move }, (time - from) * pace, open, pieces);
  const leave = lineAt({ at: 0, move: 'none' }, time - from, { seconds: to - from, first: true, last: i === cards.length - 1 }).alpha;
  // Soft has the greeting above the line, where it stays for the whole reel. Elsewhere it signs off under the line.
  const greeting = look === 'soft' ? (i ? 1 : fade(from)) : leave * (i ? fade(Math.max(from, seconds - 1)) : fade(from + need / pace, pace));
  return { ...line, alpha: line.alpha * leave, greeting };
}

/** One letter as a reader sees it: an emoji is often several characters. */
const lettersOf = (text: string) => (typeof Intl.Segmenter === 'function' ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment) : Array.from(text));
/** Pure: the words or letters a line comes in by; none for one that comes in whole. */
export const piecesOf = (text: string, move: Move): string[] => (move === 'words' ? (text.match(/\S+\s*/g) ?? []) : move === 'typed' ? lettersOf(text) : []);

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
    type Lines = { cost: number; lines: string[] } | undefined;
    let known = new Map<string, Lines>(); // each part is worked out once, or a very long text would hang the phone
    /** The best way to set the words from `from` on in exactly `lines` lines; undefined when they do not fit. */
    const best = (from: number, lines: number, target: number): Lines => {
      const key = `${from} ${lines}`;
      if (known.has(key)) return known.get(key);
      let found: Lines;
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
      known.set(key, found);
      return found;
    };
    for (let lines = 1; lines < words.length; lines++) {
      known = new Map();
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

/** Three looks, in letters the page already uses. Its own covers show no winner (405 reels, 27 Dec 2026), so it is a matter of taste. `size` is for photos; a reel fits its own (setQuote). */
export const LOOKS = {
  classic: { label: 'Classic', font: '700 {}px Merriweather, Georgia, serif', size: 80 },
  modern: { label: 'Modern', font: '600 {}px Poppins, Arial, sans-serif', size: 84 },
  soft: { label: 'Soft', font: '700 {}px Quicksand, "Trebuchet MS", sans-serif', size: 84 },
} as const;
export type Look = keyof typeof LOOKS;
export const LOOK_KEYS = Object.keys(LOOKS) as Look[];

/** Pure: the colour of a reel's version. Modern is plain white or charcoal, so the three differ in more than their letters. Each also has its own place for the greeting (drawWords). */
export const versionInk = (look: Look, pick: Ink): Ink => (look !== 'modern' ? pick : pick.endsWith('deep') ? 'plain-deep' : 'plain-light');

/** The look picked last, kept on this phone. */
const LOOK_KEY = 'socia.reelLook';
export function savedLook(): Look {
  try {
    return LOOK_KEYS.find((l) => l === localStorage.getItem(LOOK_KEY)) ?? 'classic';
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

/** Lines sit closer than in body text, so the quote reads as one block and the room goes to larger letters. */
const LEADING: Record<Look, number> = { classic: 1.25, modern: 1.22, soft: 1.22 };

/** Pure: the largest size at which the quote fits three lines. Four only when three would need letters under 68 (8 or 9 of 50 past quotes). */
export function setQuote(text: string, width: number, measure: (s: string, size: number) => number): { size: number; lines: string[] } {
  for (const [from, to, most] of [[96, 68, 3], [88, 44, 4]])
    for (let size = from; size >= to; size -= 2) {
      const lines = wrapLines(text, width, (s) => measure(s, size));
      if (lines.length <= most && lines.every((l) => measure(l, size) <= width)) return { size, lines };
    }
  return { size: 44, lines: wrapLines(text, width, (s) => measure(s, 44)) };
}
/** Pure: the greeting signs off under the quote: about its size, never the larger of the two at a glance. */
export const greetingSize = (quote: number) => Math.max(64, Math.min(92, Math.round(quote * 1.05)));

const FONT_SHEET =
  'https://fonts.googleapis.com/css2?family=Dancing+Script:wght@700&family=Inter:wght@500&family=Instrument+Serif:ital@1&family=Merriweather:wght@400;700&family=Poppins:wght@600&family=Quicksand:wght@700&display=swap';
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
    await Promise.all(['700 80px Merriweather', '400 80px Merriweather', 'italic 400 80px "Instrument Serif"', '600 80px Poppins', '700 80px Quicksand', '700 92px "Dancing Script"', '500 30px Inter'].map((f) => document.fonts.load(f)));
  })().catch(() => {
    fonts = undefined; // tried again for the next clip
  });
  return fonts;
}

/**
 * Centred words in the upper half, clear of what Instagram puts on top (its first 14%, last 35% and right
 * side) and inside the profile grid's 3:4 crop. The page's name signs off right under them, unless it was given
 * a place of its own. Gives back where the words end. With `moving`, the words are as far in as it says.
 */
export function drawWords(canvas: HTMLCanvasElement, words: Words, handle: string, look: Look, ink: Ink, spot?: NameSpot | null, shadow: Shadow = 'strong', scale = 1, moving?: Moving): number {
  const { width: W, height: H } = REEL;
  canvas.width = W * scale; // also clears it
  canvas.height = H * scale;
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.textAlign = 'center';
  const rows: Row[] = [];
  const put = (text: string, y: number, greeting = false) => (moving ? void rows.push({ text, y, greeting, font: c.font, spacing: c.letterSpacing }) : putWords(c, text, W / 2, y, ink, shadow));
  const { font } = LOOKS[look];
  const { size, lines } = setQuote(words.line, 860, (s, px) => {
    c.font = font.replace('{}', String(px));
    return c.measureText(s).width;
  });
  const greeting = greetingSize(size);
  const script = `700 ${greeting}px "Dancing Script", cursive`;
  // The tops of the letters stay at one height, whatever their size.
  let y = 330;
  if (words.greeting && look === 'soft') {
    c.font = script;
    put(words.greeting, (y += greeting * 0.75), true);
    y += 64;
  }
  c.font = font.replace('{}', String(size));
  y += size * 0.75;
  lines.forEach((l, i) => put(l, (y += i ? size * LEADING[look] : 0)));
  if (words.greeting && look === 'classic') {
    c.font = script;
    put(words.greeting, (y += greeting * 1.45), true);
  }
  if (words.greeting && look === 'modern') {
    c.font = font.replace('{}', '40');
    c.letterSpacing = '6px';
    put(words.greeting.toUpperCase(), (y += 100), true);
    c.letterSpacing = '0px';
  }
  if (moving) {
    // All the shadows first, or a later word's shadow would lie on an earlier word.
    shadowsOf(c, ink, shadow, () => writeRows(c, rows, moving, ink));
    writeRows(c, rows, moving, ink);
  }
  c.font = nameFont(NAME_SIZE);
  c.globalAlpha = 0.6; // the owner's choice (28 Dec 2026); at half strength so small a name is lost on pale or busy clips
  if (handle && spot) atSpot(c, boxFor(spot, widthOf(handle, NAME_SIZE), NAME_SIZE, REEL), spot.turn, NAME_SIZE, (at) => putWords(c, handle, 0, at, ink, shadow));
  else if (handle) putWords(c, handle, W / 2, (y += 88), ink, shadow);
  return Math.round(y + 40);
}

/** Words that come in: how, and how far they are. */
export interface Moving {
  move: Move;
  coming: Coming;
}
interface Row {
  text: string;
  y: number;
  greeting: boolean;
  font: string;
  spacing: string;
}
function writeRows(c: CanvasRenderingContext2D, rows: Row[], { move, coming }: Moving, ink: Ink) {
  const lines = rows.filter((r) => !r.greeting);
  const middle = lines.reduce((n, r) => n + r.y, 0) / Math.max(1, lines.length); // the lines grow as one block
  const x = REEL.width / 2;
  let n = 0;
  for (const { text, y, greeting, font, spacing } of rows) {
    c.save();
    c.fillStyle = INKS[ink].fill;
    c.font = font;
    c.letterSpacing = spacing;
    c.globalAlpha = greeting ? coming.greeting : coming.alpha;
    if (greeting) c.fillText(text, x, y, 880);
    else if (coming.each) {
      const pieces = piecesOf(text, move);
      const each = coming.each.slice(n, (n += pieces.length));
      const left = x - c.measureText(text).width / 2;
      const whole = each.findIndex((e) => e < 1);
      const full = whole < 0 ? pieces.length : whole;
      c.textAlign = 'left';
      // What is there already is written in one go.
      if (full) c.fillText(pieces.slice(0, full).join(''), left, y);
      for (let i = full; i < pieces.length && each[i] > 0; i++) {
        c.globalAlpha = coming.alpha * each[i];
        c.fillText(pieces[i], left + c.measureText(pieces.slice(0, i).join('')).width, y);
      }
    } else {
      c.translate(x, middle + coming.below);
      c.scale(coming.scale, coming.scale);
      c.fillText(text, 0, y - middle, 880);
    }
    c.restore();
  }
}

/** The veil behind the words of one clip: `amount` down to `end`, then fading out. */
export interface Shade {
  amount: number;
  end: number;
  ink: Ink;
}

/** What a clip looks like behind the words: the worst of the start, middle and end of the part that is used. */
export async function needsOf(shot: Shot, end: number): Promise<Need> {
  const small = Object.assign(document.createElement('canvas'), { width: 108, height: 192 });
  const c = small.getContext('2d', { alpha: false, willReadFrequently: true })!;
  const words: Need[] = [];
  const bottom = Math.round((end / REEL.height) * 192);
  for (const part of [0, 0.5, 1]) {
    await goTo(shot.video, Math.max(0, Math.min(shot.start + shot.seconds * part, shot.video.duration - 0.05)));
    fillFrame(c, shot.video, 108, 192);
    words.push(needOf(c.getImageData(11, 30, 86, Math.max(1, bottom - 30)).data, c.getImageData(0, 0, 108, 192).data));
  }
  return together(words);
}

/** A picture fills the frame: its sides or top are cut if it has another shape. */
export function fillWith(ctx: CanvasRenderingContext2D, picture: CanvasImageSource, pw: number, ph: number, width: number, height: number) {
  if (!pw || !ph) return;
  const s = Math.max(width / pw, height / ph);
  ctx.drawImage(picture, (width - pw * s) / 2, (height - ph * s) / 2, pw * s, ph * s);
}
const fillFrame = (ctx: CanvasRenderingContext2D, video: HTMLVideoElement, width: number, height: number) => fillWith(ctx, video, video.videoWidth, video.videoHeight, width, height);

/** Tones the picture down from the top to `end`, then eases off, so no edge shows where it stops. */
export function drawVeil(ctx: CanvasRenderingContext2D, { amount, end, ink }: Shade) {
  if (amount <= 0) return;
  const fade = end + 420;
  const g = ctx.createLinearGradient(0, 0, 0, fade);
  for (const [at, part] of [[end / fade, 1], [(end + 140) / fade, 0.7], [(end + 280) / fade, 0.25], [1, 0]]) g.addColorStop(at, `rgba(${INKS[ink].veil},${amount * part})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, REEL.width, fade);
}

/** The clip, the veil where it is needed, then the words. */
export function drawReel(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, words: HTMLCanvasElement, shade: Shade) {
  fillFrame(ctx, video, REEL.width, REEL.height);
  drawVeil(ctx, shade);
  ctx.drawImage(words, 0, 0, REEL.width, REEL.height);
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

/** What this phone can make, the largest first. */
async function encoderSettings(fps: number): Promise<{ scale: number; config: VideoEncoderConfig }[]> {
  if (typeof VideoEncoder === 'undefined') return [];
  const out: { scale: number; config: VideoEncoderConfig }[] = [];
  for (const { scale, bitrate, codecs } of SIZES)
    for (const codec of codecs) {
      const config: VideoEncoderConfig = { codec, width: REEL.width * scale, height: REEL.height * scale, bitrate, framerate: fps, avc: { format: 'avc' } };
      if (!(await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) continue;
      out.push({ scale, config });
      break;
    }
  return out;
}
export const canMakeReels = async () => (await encoderSettings(30)).length > 0;

export interface MadeReel {
  blob: Blob;
  fps: number;
  pictures: number;
  width: number;
  height: number;
}
/** The made video in a few words: its length, size and weight. */
export const factsOf = ({ blob, fps, pictures, width, height }: MadeReel) => `${(pictures / fps).toFixed(1)} seconds · ${width > REEL.width ? '2K, ' : ''}${width} x ${height} · ${(blob.size / 1e6).toFixed(1)} MB`;

/** Gives the words at a moment, as a picture to lay over the clip. Words that stand still are drawn once. */
export function layersOf(text: ReelText, cards: Card[], seconds: number): (time: number, scale: number) => HTMLCanvasElement {
  const drawn = new Map<string, HTMLCanvasElement>();
  const aside = document.createElement('canvas'); // for words on the move
  return (time, scale) => {
    const words = wordsAt(cards, text.greeting, seconds, time, text.look);
    const coming = comingAt(cards, seconds, time, text.look, text.move);
    const still = isIn(coming);
    const key = JSON.stringify([words, scale]);
    const had = still && drawn.get(key);
    if (had) return had;
    const made = still ? document.createElement('canvas') : aside;
    drawWords(made, words, text.handle, text.look, text.ink, text.spot, text.shadow, scale, text.move === 'none' ? undefined : { move: text.move, coming });
    if (still) drawn.set(key, made);
    return made;
  };
}

/** Joins the shots, lays the words over them, and packs the video. `signal` stops it when the screen is left. */
export async function makeReel(shots: Shot[], text: ReelText, canvas: HTMLCanvasElement, onStep: (part: number) => void, signal: AbortSignal): Promise<MadeReel> {
  if (!shots.length) throw new Error('Pick a clip first.');
  await loadReelFonts();
  const fps = await rateOf(shots[0].video);
  const counts = shots.map((s) => Math.max(1, Math.floor(s.seconds * fps + 0.01)));
  const count = counts.reduce((a, b) => a + b, 0);
  const seconds = count / fps;
  const cards = fitCards(text.cards, seconds);
  const layer = layersOf(text, cards, seconds);
  let end = 0;
  // Drawn once aside, to know how far down the words go.
  for (const c of cards) end = Math.max(end, drawWords(document.createElement('canvas'), wordsAt(cards, text.greeting, seconds, c.from, text.look), text.handle, text.look, text.ink, text.spot));
  const seen: Need[] = [];
  for (const shot of shots) seen.push(await needsOf(shot, end));
  const shades = seen.map((n): Shade => ({ amount: wordless(text) || text.shadow === 'none' ? 0 : veilFor(n, text.ink), end, ink: text.ink }));
  const starts = counts.map((_, n) => counts.slice(0, n).reduce((a, b) => a + b, 0));
  return pack(canvas, { fps, count, cuts: starts, onStep, signal }, async (ctx, i, scale) => {
    const n = starts.findLastIndex((s) => s <= i);
    const shot = shots[n];
    // The middle of a picture's time, so rounding never lands on its neighbour.
    await goTo(shot.video, Math.min(shot.start + (i - starts[n] + 0.5) / fps, shot.video.duration - 0.001));
    drawReel(ctx, shot.video, layer(i / fps, scale), shades[n]);
  });
}

export interface PackJob {
  fps: number;
  /** How many pictures the video has. */
  count: number;
  /** The pictures at which a new clip starts: those are kept whole. */
  cuts: number[];
  sound?: Mp4Sound;
  onStep: (part: number) => void;
  signal: AbortSignal;
  /** Called before the first picture, and again when it starts over at a smaller size. */
  fresh?: () => void;
}
/** Draws picture `i` as if on REEL's frame; `scale` is how much larger it really is. */
type Draw = (ctx: CanvasRenderingContext2D, i: number, scale: number) => Promise<void>;

/** The phone's video maker gave up. A smaller video may still work. */
class TooMuch extends Error {}

/** Has every picture drawn, one by one, and packs them into a video. `shown` is the picture on the screen, which follows along. */
export async function pack(shown: HTMLCanvasElement, job: PackJob, draw: Draw): Promise<MadeReel> {
  const sizes = await encoderSettings(job.fps);
  if (!sizes.length) throw new Error('This browser cannot make videos. Try Chrome.');
  for (const [n, { scale, config }] of sizes.entries()) {
    try {
      job.fresh?.();
      return await packAt(shown, job, draw, scale, config);
    } catch (e) {
      if (!(e instanceof TooMuch) || job.signal.aborted || n === sizes.length - 1) throw e;
    }
  }
  throw new Error('It did not work. Please try again.');
}

async function packAt(shown: HTMLCanvasElement, { fps, count, cuts, sound, onStep, signal }: PackJob, draw: Draw, scale: number, config: VideoEncoderConfig): Promise<MadeReel> {
  const { width, height } = config;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = 'high';
  const screen = shown.getContext('2d', { alpha: false });
  const whole = new Set(cuts);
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
        track = { width, height, fps, avcC: bytes.slice(), color: d.colorSpace };
      }
      if (chunk.timestamp <= lastTime) failed ??= new Error('This phone gave the pictures out of order.');
      lastTime = chunk.timestamp;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      pictures.push({ data, key: chunk.type === 'key' });
    },
    error: (e) => {
      failed ??= new TooMuch(e.message || 'This phone could not make the video.');
    },
  });
  try {
    encoder.configure(config);
    for (let i = 0; i < count; i++) {
      await inView();
      signal.throwIfAborted();
      await draw(ctx, i, scale);
      screen?.drawImage(canvas, 0, 0, shown.width, shown.height);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      // A full picture every 2 seconds, and at each cut.
      try {
        encoder.encode(frame, { keyFrame: whole.has(i) || i % Math.round(fps * 2) === 0 });
      } catch (e) {
        failed ??= new TooMuch((e as Error).message); // it has stopped by itself
      } finally {
        frame.close();
      }
      while (encoder.encodeQueueSize > 4 && !failed) await new Promise((r) => setTimeout(r, 4));
      if (failed) throw failed;
      onStep((i + 1) / count);
    }
    await encoder.flush().catch((e: Error) => (failed ??= new TooMuch(e.message)));
    if (failed) throw failed;
    if (!track || pictures.length !== count) throw new TooMuch('The phone did not finish the video. Please try again.');
    return { blob: new Blob([mp4(track, pictures, sound) as Uint8Array<ArrayBuffer>], { type: 'video/mp4' }), fps, pictures: count, width, height };
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}
