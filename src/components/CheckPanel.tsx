import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import type { CheckResult } from '../check';
import { summarise } from '../check';

export function CheckPanel({ results, text, onFix }: { results: CheckResult[]; text: string; onFix?: (next: string) => void }) {
  const { fails, warns } = summarise(results);
  const tone = fails ? 'border-bad-line bg-bad-ground' : warns ? 'border-warn-line bg-warn-ground' : 'border-good-line bg-good-ground';
  const shown = results.filter((r) => r.status !== 'pass');
  const passed = results.length - shown.length;

  return (
    <div className={`rounded-xl border p-3 flex flex-col gap-2 ${tone}`}>
      <div className="text-sm font-medium">
        {fails ? `${fails} to fix` : warns ? `Ready, ${warns} to look at` : `All ${results.length} rules pass`}
        <span className="text-muted font-normal"> · {passed} of {results.length} pass</span>
      </div>
      {shown.map((r) => (
        <div key={r.id} className="flex items-start gap-2 text-[13px]">
          {r.status === 'fail' ? (
            <CircleX size={16} className="text-bad mt-0.5 shrink-0" aria-hidden="true" />
          ) : (
            <TriangleAlert size={16} className="text-warn mt-0.5 shrink-0" aria-hidden="true" />
          )}
          <div className="flex-1">
            <span className="font-medium">{r.label}: </span>
            <span className="text-ink-soft">{r.detail}</span>
          </div>
          {r.fix && onFix && (
            <button type="button" className="text-xs underline text-ink min-h-6" onClick={() => onFix(r.fix!(text))}>
              Fix
            </button>
          )}
        </div>
      ))}
      {!shown.length && (
        <div className="flex items-center gap-2 text-[13px] text-ink-soft">
          <CircleCheck size={16} className="text-good" aria-hidden="true" /> First line, hashtags, greeting, ask and sign-off all good.
        </div>
      )}
    </div>
  );
}
