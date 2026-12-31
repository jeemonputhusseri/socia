import { useRef, type CSSProperties } from 'react';

/** How far a finger goes sideways before the slider follows it. */
const TAKE = 8;

/**
 * A slider that a scroll cannot move. Only its knob can be taken (index.css, .safe-range): a touch on the line
 * scrolls the page. A finger on the knob has to go sideways first, and if the page scrolls after all, the value
 * goes back to what it was.
 */
export function SafeRange({ value, min, max, step, shown, label, disabled, onChange }: { value: number; min: number; max: number; step: number; shown?: string; label?: string; disabled?: boolean; onChange: (v: number) => void }) {
  const now = Math.min(max, Math.max(min, value));
  /** The finger on the knob: where it came down, the value then, and whether it has taken the knob. */
  const finger = useRef<{ x: number; y: number; value: number; taken: boolean } | null>(null);
  return (
    <input
      type="range"
      className="safe-range flex-1 w-full min-w-0"
      style={{ '--at': max > min ? (now - min) / (max - min) : 0 } as CSSProperties}
      min={min}
      max={max}
      step={step}
      value={now}
      aria-label={label}
      aria-valuetext={shown}
      disabled={disabled}
      onPointerDown={(e) => {
        finger.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY, value: now, taken: false };
      }}
      onPointerMove={(e) => {
        const f = finger.current;
        if (!f || f.taken) return;
        const across = Math.abs(e.clientX - f.x);
        f.taken = across >= TAKE && across > Math.abs(e.clientY - f.y);
      }}
      onPointerUp={() => {
        finger.current = null;
      }}
      onPointerCancel={() => {
        const f = finger.current;
        finger.current = null;
        if (f?.taken && f.value !== now) onChange(f.value);
      }}
      onChange={(e) => {
        if (finger.current && !finger.current.taken) return; // React puts the knob back
        onChange(Number(e.target.value));
      }}
    />
  );
}
