import { z } from 'zod';

/** The page's name put anywhere on a picture and turned any way: on reels, photos and slides. */

export const NameSpot = z.object({
  /** The middle of the name, as a part of the picture's width and height. */
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  /** Degrees, clockwise. 0 reads across, -90 up the side, 90 down it. */
  turn: z.number().min(-180).max(180).default(0),
});
export type NameSpot = z.infer<typeof NameSpot>;

/** Where a name lies, in the picture's own pixels: its middle, and how far it reaches to each side. */
export interface NameBox {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}
interface Size {
  width: number;
  height: number;
}

/** A name never touches the edge. */
const EDGE = 40;
const between = (v: number, from: number, to: number) => (from > to ? (from + to) / 2 : Math.min(to, Math.max(from, v)));

/** Pure: the place a name really gets. Turned or long, it is moved in as far as it needs to be whole. */
export function boxFor(spot: NameSpot, wide: number, size: number, of: Size): NameBox {
  const turn = (spot.turn * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const tall = size * 1.2;
  const halfW = (wide * c + tall * s) / 2;
  const halfH = (wide * s + tall * c) / 2;
  return { x: between(spot.x * of.width, halfW + EDGE, of.width - halfW - EDGE), y: between(spot.y * of.height, halfH + EDGE, of.height - halfH - EDGE), halfW, halfH };
}

export type Third = 0 | 1 | 2;
/** Pure: one of the nine quick places. `safe` is the part of the height that Instagram leaves free. */
export function quickSpot(col: Third, row: Third, box: Pick<NameBox, 'halfH'>, turn: number, of: Size, safe = { top: 0, bottom: 1 }): NameSpot {
  const top = Math.max(safe.top * of.height, EDGE) + box.halfH;
  const bottom = Math.min(safe.bottom * of.height, of.height - EDGE) - box.halfH;
  return { x: col / 2, y: (row === 0 ? top : row === 2 ? bottom : (top + bottom) / 2) / of.height, turn };
}

/** Pure: a name that is dragged stops at the middle of the picture for a moment, so it can be centred by hand. */
export const dragged = (x: number, y: number, turn: number): NameSpot => ({ x: Math.abs(x - 0.5) < 0.015 ? 0.5 : between(x, 0, 1), y: between(y, 0, 1), turn });

/** Pure: Instagram puts its own buttons over this place. */
export const covered = (box: NameBox, of: Size, safe: { top: number; bottom: number }) => box.y - box.halfH < safe.top * of.height - 2 || box.y + box.halfH > safe.bottom * of.height + 2;

/** The name's letters on photos and one-clip reels. A reel draft sets its own size. */
export const NAME_SIZE = 30;
export const nameFont = (size: number) => `500 ${size}px Inter, Arial, sans-serif`;

let ruler: CanvasRenderingContext2D | null = null;
/** How wide the name is, to show where it lies. */
export function widthOf(name: string, size: number): number {
  ruler ??= document.createElement('canvas').getContext('2d')!;
  ruler.font = nameFont(size);
  return ruler.measureText(name).width;
}

/** Turns the canvas so that `put` can write the name around its own middle, centred, with its foot at the height it is given. */
export function atSpot(c: CanvasRenderingContext2D, box: NameBox, turn: number, size: number, put: (y: number) => void) {
  c.save();
  c.translate(box.x, box.y);
  c.rotate((turn * Math.PI) / 180);
  c.textAlign = 'center';
  put(size * 0.33);
  c.restore();
}
