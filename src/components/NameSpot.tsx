import { useRef } from 'react';
import { boxFor, covered, dragged, quickSpot, type NameBox, type NameSpot, type Third } from '../nameSpot';

interface Size {
  width: number;
  height: number;
}

/** The frame around the name on a picture: drag it with a finger, or move it with the arrow keys. Its parent must be `relative` and have the picture's shape. */
export function NameHandle({ box, turn, of, disabled, onMove }: { box: NameBox; turn: number; of: Size; disabled?: boolean; onMove: (spot: NameSpot) => void }) {
  const from = useRef<{ x: number; y: number; box: NameBox; wide: number; tall: number } | null>(null);
  const to = (x: number, y: number) => onMove(dragged(x / of.width, y / of.height, turn));
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label="The page name. Drag it, or use the arrow keys"
      className="absolute touch-none cursor-move rounded-md border border-dashed border-white/80 bg-transparent p-0 before:absolute before:-inset-3 before:content-['']"
      style={{
        left: `${((box.x - box.halfW) / of.width) * 100}%`,
        top: `${((box.y - box.halfH) / of.height) * 100}%`,
        width: `${((box.halfW * 2) / of.width) * 100}%`,
        height: `${((box.halfH * 2) / of.height) * 100}%`,
      }}
      onPointerDown={(e) => {
        const picture = e.currentTarget.parentElement!.getBoundingClientRect();
        from.current = { x: e.clientX, y: e.clientY, box, wide: picture.width, tall: picture.height };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const f = from.current;
        if (f) to(f.box.x + ((e.clientX - f.x) / f.wide) * of.width, f.box.y + ((e.clientY - f.y) / f.tall) * of.height);
      }}
      onPointerUp={() => (from.current = null)}
      onPointerCancel={() => (from.current = null)}
      onKeyDown={(e) => {
        const [x, y] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0];
        if (!x && !y) return;
        e.preventDefault();
        // Not "dragged": a small step out of the middle would snap back into it.
        onMove({ x: Math.min(1, Math.max(0, box.x / of.width + x * 0.01)), y: Math.min(1, Math.max(0, box.y / of.height + y * 0.01)), turn });
      }}
    />
  );
}

const DOWN = ['Top', 'Middle', 'Bottom'];
const ACROSS = ['left', 'centre', 'right'];
const WAYS = [
  [0, 'Across'],
  [-90, 'Up'],
  [90, 'Down'],
] as const;

/** Nine quick places, the direction, and a slider for any slant. `wide` is the name's width in the picture's pixels. */
export function NameSpotControls({ spot, wide, size, of, safe, disabled, onSpot }: { spot: NameSpot; wide: number; size: number; of: Size; safe?: { top: number; bottom: number }; disabled?: boolean; onSpot: (spot: NameSpot) => void }) {
  const box = boxFor(spot, wide, size, of);
  const quick = (col: Third, row: Third, turn: number) => quickSpot(col, row, boxFor({ ...spot, turn }, wide, size, of), turn, of, safe);
  const spots = ([0, 1, 2] as const).flatMap((row) => ([0, 1, 2] as const).map((col) => [col, row] as const));
  const near = (a: NameSpot, b: NameSpot) => Math.abs(a.x - b.x) < 0.005 && Math.abs(a.y - b.y) < 0.005;
  const at = spots.find(([c, r]) => near(quick(c, r, spot.turn), spot));
  /** A name in a quick place stays in that place when it is turned. */
  const turnTo = (turn: number) => onSpot(at ? quick(at[0], at[1], turn) : { ...spot, turn });
  return (
    <div className="flex min-w-0 flex-col gap-2 text-[13px]">
      <div role="group" aria-label="Place of the page name" className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-ground p-1">
        {spots.map(([c, r]) => {
          const on = at?.[0] === c && at[1] === r;
          return (
            <button
              key={`${c}${r}`}
              type="button"
              aria-label={r === 1 && c === 1 ? 'Middle' : `${DOWN[r]} ${ACROSS[c]}`}
              aria-pressed={on}
              disabled={disabled}
              onClick={() => onSpot(quick(c, r, spot.turn))}
              className={`min-h-11 rounded-lg border-0 grid place-items-center ${on ? 'bg-raised' : 'bg-transparent'}`}
            >
              <span aria-hidden="true" className={`rounded-full ${on ? 'w-3 h-3 bg-accent' : 'w-2 h-2 bg-line-strong'}`} />
            </button>
          );
        })}
      </div>
      <div className="-mb-1">Direction</div>
      <div role="group" aria-label="Direction of the page name" className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-ground p-1">
        {WAYS.map(([turn, label]) => (
          <button key={turn} type="button" aria-pressed={spot.turn === turn} disabled={disabled} onClick={() => turnTo(turn)} className={`min-h-9 rounded-lg border-0 bg-transparent px-0.5 text-xs ${spot.turn === turn ? 'bg-raised text-ink font-semibold' : 'text-muted'}`}>
            {label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 min-h-11">
        Slant
        <input type="range" min={-180} max={180} step={5} value={spot.turn} aria-valuetext={`${spot.turn} degrees`} disabled={disabled} onChange={(e) => turnTo(Number(e.target.value))} className="flex-1 min-w-0 accent-accent" />
        <span className="w-10 text-right text-xs text-muted tabular-nums">{spot.turn}°</span>
      </label>
      {safe && covered(box, of, safe) && <p className="m-0 text-xs text-warn">Instagram's own buttons may cover the name here.</p>}
    </div>
  );
}

/** One row of choices, one of them on. */
export function NameChoice<K extends string>({ label, options, value, disabled, onPick }: { label: string; options: readonly (readonly [K, string])[]; value: K; disabled?: boolean; onPick: (k: K) => void }) {
  return (
    <div role="group" aria-label={label} className="grid grid-flow-col auto-cols-fr gap-1 rounded-xl border border-line bg-ground p-1">
      {options.map(([k, name]) => (
        <button key={k} type="button" aria-pressed={value === k} disabled={disabled} onClick={() => onPick(k)} className={`min-h-9 rounded-lg border-0 bg-transparent px-1 text-[13px] ${value === k ? 'bg-raised text-ink font-semibold' : 'text-muted'}`}>
          {name}
        </button>
      ))}
    </div>
  );
}
