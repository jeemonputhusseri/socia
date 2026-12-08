import { Check } from 'lucide-react';
import type { ReviewFix, ReviewResult } from '../contracts';
import { Badge, Button, Card, CardHeader } from '../ui';

const tone = { ready: 'good', 'small fixes': 'info', 'needs work': 'warn' } as const;

/** Gemini's second look at an edited package: a verdict, what works, and fixes you apply one by one. */
export function ReviewPanel({
  result,
  applied,
  onApply,
  onClose,
}: {
  result: ReviewResult;
  applied: Set<number>;
  onApply: (fix: ReviewFix, i: number) => void;
  onClose: () => void;
}) {
  return (
    <Card tone={result.verdict === 'ready' ? 'good' : 'default'}>
      <CardHeader
        title="Review"
        right={
          <span className="flex items-center gap-2">
            <Badge tone={tone[result.verdict]}>{result.verdict}</Badge>
            <Button variant="quiet" className="text-xs px-2 min-h-8" onClick={onClose}>
              Hide
            </Button>
          </span>
        }
      />
      <p className="m-0 text-sm leading-snug">{result.summary}</p>
      {result.good.length > 0 && (
        <ul className="m-0 p-0 list-none flex flex-col gap-1">
          {result.good.map((g) => (
            <li key={g} className="flex items-start gap-1.5 text-xs text-good">
              <Check size={14} className="shrink-0 mt-px" aria-hidden="true" />
              <span>{g}</span>
            </li>
          ))}
        </ul>
      )}
      {result.fixes.length > 0 && (
        <ol className="m-0 p-0 list-none flex flex-col gap-2">
          {result.fixes.map((f, i) => (
            <li key={i} className="rounded-xl border border-line p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">{f.where}</span>
                {applied.has(i) ? (
                  <Badge tone="good">Applied</Badge>
                ) : (
                  <Button className="min-h-8 px-3 text-xs" onClick={() => onApply(f, i)}>
                    Apply
                  </Button>
                )}
              </div>
              <div className="text-[13px]">{f.problem}</div>
              <div className="text-xs leading-snug flex flex-col gap-0.5">
                <span className="text-muted line-through break-words">{f.find}</span>
                <span className="text-ink break-words">{f.replace || '(remove it)'}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="m-0 text-xs text-muted">Fixes change only what you apply. Save when you’re happy.</p>
    </Card>
  );
}
