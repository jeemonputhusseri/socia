import { footInk, INKS, needOf, putWords, veilFor, type Ink, type Need } from './ink';
import { atSpot, boxFor, NAME_SIZE, nameFont, widthOf, type NameSpot } from './nameSpot';
import { LOOKS, wrapLines, type Look } from './reelVideo';

/** Puts the words on a photo, in the page's text style, at Instagram's 4:5 (BACKLOG.md, 2). */
export const PHOTO = { width: 1080, height: 1350 };
export type Place = 'top' | 'middle' | 'bottom';

export interface PhotoText {
  /** '' when the photo already has its words. */
  words: string;
  handle: string;
  /** Where the name goes; at the foot when there is none. */
  spot?: NameSpot | null;
  look: Look;
  place: Place;
  ink: Ink;
}

/** Pure: the part of a photo that fills the frame. `move` (0 to 1) slides it along the side that is cut. */
export function cropTo(w: number, h: number, move = 0.5): { x: number; y: number; w: number; h: number } {
  const shape = PHOTO.width / PHOTO.height;
  const cw = Math.min(w, h * shape);
  const ch = Math.min(h, w / shape);
  return { x: (w - cw) * move, y: (h - ch) * move, w: cw, h: ch };
}

/** Pure: where a block of words starts. Clear of the edges, and of the name at the foot. */
export const topOf = (place: Place, height: number) =>
  place === 'top' ? 130 : place === 'middle' ? (PHOTO.height - height) / 2 : PHOTO.height - 190 - height;

/** What the photo looks like in one band, or one part of it. */
function needs(c: CanvasRenderingContext2D, y0: number, y1: number, x0 = 100, x1 = PHOTO.width - 100): Need {
  const small = Object.assign(document.createElement('canvas'), { width: 88, height: 48 });
  const s = small.getContext('2d', { willReadFrequently: true })!;
  s.drawImage(c.canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, 88, 48);
  const behind = s.getImageData(0, 0, 88, 48).data;
  s.drawImage(c.canvas, 0, 0, 88, 48);
  return needOf(behind, s.getImageData(0, 0, 88, 48).data);
}

/** Puts a veil between two heights, only as much as the words there need, and fades it out gently. At the top or foot it runs to the edge. */
function veilBehind(c: CanvasRenderingContext2D, from: number, to: number, fade: number, { place, ink }: PhotoText): Need {
  const { width: W, height: H } = PHOTO;
  const [y0, y1] = [Math.max(0, Math.round(from)), Math.min(H, Math.round(to))];
  const need = needs(c, y0, y1);
  const amount = veilFor(need, ink);
  if (!amount) return need;
  const all = y1 - y0 + 2 * fade;
  const g = c.createLinearGradient(0, y0 - fade, 0, y1 + fade);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const colour = `rgba(${INKS[ink].veil},${amount * t * t * (3 - 2 * t)})`; // eased at both ends, so no edge shows
    if (place !== 'top') g.addColorStop((t * fade) / all, colour);
    if (place !== 'bottom') g.addColorStop(1 - (t * fade) / all, colour);
  }
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  return need;
}

/** Draws the photo with its words. Gives back what the photo needs behind them, to suggest a colour; null without words. */
export function drawPhoto(canvas: HTMLCanvasElement, photo: CanvasImageSource, size: { width: number; height: number }, move: number, text: PhotoText): Need | null {
  const { width: W, height: H } = PHOTO;
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { alpha: false })!;
  const from = cropTo(size.width, size.height, move);
  c.imageSmoothingQuality = 'high';
  c.drawImage(photo, from.x, from.y, from.w, from.h, 0, 0, W, H);
  if (!text.words.trim()) return null;

  const { font, size: largest } = LOOKS[text.look];
  let fs = largest + 4;
  let lines: string[];
  // Four lines at a good size; more only when the words are many.
  do {
    fs -= 4;
    c.font = font.replace('{}', String(fs));
    lines = wrapLines(text.words, 840, (s) => c.measureText(s).width);
  } while (fs > 44 && (lines.length > (fs > 60 ? 4 : 6) || lines.some((l) => c.measureText(l).width > 860)));
  const step = fs * 1.34;
  const height = step * (lines.length - 1) + fs;
  const top = topOf(text.place, height);

  const need = veilBehind(c, top - 30, top + height + 40, 460, text);

  Object.assign(c, { textAlign: 'center', font: font.replace('{}', String(fs)) });
  lines.forEach((l, i) => putWords(c, l, W / 2, top + fs * 0.8 + i * step, text.ink));
  if (text.handle) {
    Object.assign(c, { font: nameFont(NAME_SIZE), globalAlpha: 0.9 });
    // So small a name is not worth a veil: it takes the colour that shows best.
    if (text.spot) {
      const { spot } = text;
      const box = boxFor(spot, widthOf(text.handle, NAME_SIZE), NAME_SIZE, PHOTO);
      const own = footInk(needs(c, box.y - box.halfH, box.y + box.halfH, box.x - box.halfW, box.x + box.halfW), text.ink);
      atSpot(c, box, spot.turn, NAME_SIZE, (y) => putWords(c, text.handle, 0, y, own));
    } else putWords(c, text.handle, W / 2, H - 70, footInk(needs(c, H - 105, H - 60), text.ink));
    c.globalAlpha = 1;
  }
  return need;
}

/** The finished picture, as Instagram takes it (JPEG only). */
export function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((yes, no) => canvas.toBlob((b) => (b ? yes(b) : no(new Error('This phone could not make the picture.'))), 'image/jpeg', 0.92));
}
