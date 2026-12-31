import { INKS, SHADOW_KEYS, SHADOWS, type Ink, type Shadow } from '../ink';
import { NameChoice } from './NameSpot';

/** Socia picks the colour that suits each picture (`picked`). A tap on another puts that one on all; one more tap gives the picks back. */
export function InkChoice({ picked, own, disabled, what, onPick }: { picked: Ink[]; own: Ink | null; disabled?: boolean; what: string; onPick: (ink: Ink | null) => void }) {
  const inUse = own ? [own] : [...new Set(picked)];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 min-h-8 text-[13px]">
        <span>
          Words in <strong>{inUse.map((k) => INKS[k].label.toLowerCase()).join(', ')}</strong>
          {!own && <span className="text-muted"> · Socia’s pick for your {what}</span>}
        </span>
        {own && (
          <button type="button" disabled={disabled} onClick={() => onPick(null)} className="min-h-8 bg-transparent border-0 p-0 text-xs font-medium quiet-link">
            Let Socia pick
          </button>
        )}
      </div>
      <div role="group" aria-label="Colour of the words" className="grid grid-cols-5 gap-2">
        {(Object.keys(INKS) as Ink[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-label={INKS[k].label}
            title={INKS[k].label}
            aria-pressed={inUse.includes(k)}
            disabled={disabled}
            onClick={() => onPick(k)}
            className={`min-h-10 rounded-lg border border-line-strong ${inUse.includes(k) ? 'outline-2 outline-offset-2 outline-accent' : ''}`}
            style={{ background: INKS[k].fill }}
          />
        ))}
      </div>
    </div>
  );
}

/** The shadow behind the words. `hard`: without one, these words would be hard to read here. */
export function ShadowChoice({ value, hard, disabled, onPick }: { value: Shadow; hard: boolean; disabled?: boolean; onPick: (shadow: Shadow) => void }) {
  return (
    <>
      <div className="text-[13px] font-semibold">Shadow behind the words</div>
      <NameChoice label="Shadow behind the words" value={value} options={SHADOW_KEYS.map((k) => [k, SHADOWS[k]] as const)} disabled={disabled} onPick={onPick} />
      {value === 'none' && hard && <p className="m-0 text-xs text-warn">The words may be hard to read here. Try Soft, or another colour.</p>}
    </>
  );
}
