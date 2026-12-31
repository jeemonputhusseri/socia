import { Check } from 'lucide-react';

export interface TrackStep {
  label: string;
  state: 'done' | 'now' | 'later';
}

/** Words, video, post: where a post is. With `onPick` each step can be opened. */
export function Track({ steps, onPick }: { steps: TrackStep[]; onPick?: (i: number) => void }) {
  return (
    <ol className="m-0 p-0 list-none flex items-center gap-2 text-sm">
      {steps.map((t, i) => {
        const inside = (
          <>
            <span className={`w-[18px] h-[18px] shrink-0 rounded-full border-2 border-current flex items-center justify-center ${t.state === 'now' ? 'bg-current' : ''}`} aria-hidden="true">
              {t.state === 'done' ? <Check size={11} strokeWidth={3} /> : t.state === 'now' ? <span className="w-1.5 h-1.5 rounded-full bg-card" /> : null}
            </span>
            {t.label}
            {t.state === 'done' && <span className="sr-only">, done</span>}
          </>
        );
        return (
          <li key={t.label} aria-current={t.state === 'now' ? 'step' : undefined} className={`flex items-center gap-2 ${i ? 'flex-1' : ''} ${t.state === 'done' ? 'text-good' : t.state === 'now' ? 'text-accent font-semibold' : 'text-muted'}`}>
            {i > 0 && <span className="flex-1 h-0.5 rounded bg-line" aria-hidden="true" />}
            {onPick ? (
              <button type="button" onClick={() => onPick(i)} className="min-h-11 flex items-center gap-2 cursor-pointer">
                {inside}
              </button>
            ) : (
              inside
            )}
          </li>
        );
      })}
    </ol>
  );
}
