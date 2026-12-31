/**
 * The colour of the words on a picture. Socia picks one that goes with the picture's own strongest colour: a
 * light tint on a dark or busy picture, a deep shade on a pale one. Where even that would be hard to read, a
 * thin veil goes behind the words.
 */

/** Each kind of picture has a light and a deep colour. The veil behind one is a tone of the other. */
const FAMILIES = {
  plain: { light: ['White', '#ffffff'], deep: ['Charcoal', '#2b2a2d'] },
  warm: { light: ['Cream', '#fff1d9'], deep: ['Brown', '#3b2216'] },
  green: { light: ['Sage', '#e6f4df'], deep: ['Forest green', '#1c3a28'] },
  blue: { light: ['Sky', '#e0effc'], deep: ['Navy', '#1b2f4d'] },
  rose: { light: ['Blush', '#ffe4e6'], deep: ['Wine', '#511d2e'] },
} as const;
export type Family = keyof typeof FAMILIES;
const NAMES = Object.keys(FAMILIES) as Family[];

/** A colour for the words, by name: "warm-deep" is brown. */
export type Ink = `${Family}-${'light' | 'deep'}`;
interface Colour {
  label: string;
  fill: string;
  rgb: number[];
  veil: number[];
  light: boolean;
}

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], part: number) => a.map((v, i) => Math.round(v + (b[i] - v) * part));
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const unlin = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
/** How light a colour looks, 0 to 1. */
export const lum = (r: number, g: number, b: number) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);

export const INKS = Object.fromEntries(
  (['light', 'deep'] as const).flatMap((tone) =>
    NAMES.map((f) => {
      const [label, fill] = FAMILIES[f][tone];
      // Behind light words, a dark warm tone and never plain black, which turns a pale morning grey.
      const veil = tone === 'deep' ? mix(rgbOf(FAMILIES[f].light[1]), [255, 255, 255], 0.3) : f === 'plain' ? [32, 15, 6] : mix(rgbOf(FAMILIES[f].deep[1]), [0, 0, 0], 0.5);
      return [`${f}-${tone}`, { label, fill, rgb: rgbOf(fill), veil, light: tone === 'light' } satisfies Colour];
    }),
  ),
) as Record<Ink, Colour>;

/** What matters about a picture: how dark and how light it is where the words go, and its colours. */
export interface Need {
  /** The lightness (0 to 1) that only 5% there is darker than, and lighter than. */
  low: number;
  high: number;
  /** How much of each colour the whole picture has; strong colours count for more. */
  hues: Record<Family, number>;
}
export const NO_NEED: Need = { low: 0, high: 0, hues: { plain: 0, warm: 0, green: 0, blue: 0, rose: 0 } };

const familyOf = (hue: number): Family => (hue < 18 || hue >= 285 ? 'rose' : hue < 68 ? 'warm' : hue < 165 ? 'green' : 'blue');

/** Pure: reads the pixels behind the words, and those of the whole picture. */
export function needOf(behind: Uint8ClampedArray, whole: Uint8ClampedArray): Need {
  const light: number[] = [];
  for (let i = 0; i + 3 < behind.length; i += 4) light.push(lum(behind[i], behind[i + 1], behind[i + 2]));
  light.sort((a, b) => a - b);
  const at = (part: number) => (light.length ? unlin(light[Math.floor(light.length * part)]) : 0);
  const hues = { ...NO_NEED.hues };
  const count = whole.length / 4;
  for (let i = 0; i + 3 < whole.length; i += 4) {
    const [r, g, b] = [whole[i], whole[i + 1], whole[i + 2]];
    const top = Math.max(r, g, b);
    const strong = (top - Math.min(r, g, b)) / 255;
    if (!strong) continue;
    const turn = top === r ? (g - b) / 255 / strong : top === g ? 2 + (b - r) / 255 / strong : 4 + (r - g) / 255 / strong;
    hues[familyOf((turn * 60 + 360) % 360)] += strong ** 2 / count;
  }
  return { low: at(0.05), high: at(0.95), hues };
}

/** Pure: several pictures, or moments of one, as one: the worst of their light, all of their colours. */
export function together(needs: Need[]): Need {
  if (!needs.length) return NO_NEED;
  const hues = { ...NO_NEED.hues };
  for (const n of needs) for (const f of NAMES) hues[f] += n.hues[f] / needs.length;
  return { low: Math.min(...needs.map((n) => n.low)), high: Math.max(...needs.map((n) => n.high)), hues };
}

/**
 * Pure: how much veil (0 to 1) the picture needs so words in this colour stay readable on it. Light words need
 * 3 to 1, the accessibility rule for large words; deep ones have no dark shadow to help them, so 4.5 to 1.
 */
export function veilFor({ low, high }: Need, ink: Ink): number {
  const { rgb, veil, light } = INKS[ink];
  const own = lum(rgb[0], rgb[1], rgb[2]) + 0.05;
  const edge = unlin(light ? own / 3 - 0.05 : own * 4.5 - 0.05);
  const under = unlin(lum(veil[0], veil[1], veil[2]));
  const worst = light ? high : low;
  return (light ? worst <= edge : worst >= edge) ? 0 : (worst - edge) / (worst - under);
}

/** Pure: the colour that suits the pictures. Deep only when all of them are pale where the words go. */
export function pickInk(needs: Need[]): Ink {
  const { low, high, hues } = together(needs);
  const [first] = [...NAMES].sort((a, b) => hues[b] - hues[a]);
  const family = hues[first] > 0.0015 ? first : 'plain'; // less than that looks grey or white
  const all = { low, high, hues };
  const [light, deep] = [veilFor(all, `${family}-light`), veilFor(all, `${family}-deep`)];
  // Deep where it needs far less veil. A strong blue sky is not pale: there light words look better, unless they need a heavy one.
  const pale = needs.length > 0 && deep <= light / 2 && light >= (low >= 0.66 ? 0.15 : 0.35);
  return `${family}-${pale ? 'deep' : 'light'}`;
}
/** The small page name: white, or the deep colour that goes with the words when the foot is pale. */
export const footInk = (foot: Need, ink: Ink): Ink => {
  const deep = ink.replace('light', 'deep') as Ink;
  return veilFor(foot, 'plain-light') > veilFor(foot, deep) ? deep : 'plain-light';
};

/** The shadow behind the words, as the owner picks it. */
export const SHADOWS = { none: 'None', soft: 'Soft', strong: 'Strong' } as const;
export type Shadow = keyof typeof SHADOWS;
export const SHADOW_KEYS = Object.keys(SHADOWS) as [Shadow, ...Shadow[]];

interface Cast {
  blur: number;
  /** How dark it is behind light words, and how pale behind deep ones. */
  light: number;
  deep: number;
  down: number;
}
/** Strong is a wide soft glow, then a tight one for a firm edge. */
const CASTS: Record<Shadow, Cast[]> = {
  none: [],
  soft: [{ blur: 26, light: 0.45, deep: 0.45, down: 2 }],
  strong: [
    { blur: 40, light: 0.4, deep: 0.55, down: 4 },
    { blur: 10, light: 0.6, deep: 0.35, down: 2 },
  ],
};
/** A canvas does not scale a shadow with the rest, so a larger picture needs a larger one. */
function setCast(c: CanvasRenderingContext2D, { blur, light: l, deep, down }: Cast, ink: Ink, aside = 0) {
  const { veil, light } = INKS[ink];
  const { a, b } = c.getTransform();
  const k = Math.hypot(a, b);
  Object.assign(c, { shadowColor: `rgba(${light ? [0, 0, 0] : veil},${light ? l : deep})`, shadowBlur: blur * k, shadowOffsetX: aside, shadowOffsetY: light ? down * k : 0 });
}

/** Writes a line with its shadow, in the veil's tone. */
export function putWords(c: CanvasRenderingContext2D, text: string, x: number, y: number, ink: Ink, shadow: Shadow = 'strong') {
  const casts = CASTS[shadow];
  c.save();
  c.fillStyle = INKS[ink].fill;
  // The strong one writes see-through words twice, so the others write them as firmly at once.
  if (casts.length < 2) c.globalAlpha = 1 - (1 - c.globalAlpha) ** 2;
  if (!casts.length) c.fillText(text, x, y, 880);
  for (const cast of casts) {
    setCast(c, cast, ink);
    c.fillText(text, x, y, 880);
  }
  c.restore();
}

/** Draws only the shadows of what `draw` writes: it writes out of sight, and the shadow falls in the picture. So no line's shadow lies on another line. */
export function shadowsOf(c: CanvasRenderingContext2D, ink: Ink, shadow: Shadow, draw: () => void) {
  const aside = c.canvas.width * 3;
  for (const cast of CASTS[shadow]) {
    c.save();
    setCast(c, cast, ink, aside);
    const { a, b, c: c2, d, e, f } = c.getTransform();
    c.setTransform(a, b, c2, d, e - aside, f);
    draw();
    c.restore();
  }
}
