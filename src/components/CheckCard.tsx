import { useEffect, useState } from 'react';
import { CircleCheck, CircleX, Sparkles, TriangleAlert, WandSparkles } from 'lucide-react';
import type { CheckResult } from '../check';
import { summarise } from '../check';
import type { ReviewFix, ReviewResult } from '../contracts';
import { Badge, Button, Card, CardHeader } from '../ui';

/** One line for each result that needs a look, what must be fixed first; nothing for the ones that pass. */
export function CheckRows({ results }: { results: CheckResult[] }) {
  return (['fail', 'warn'] as const)
    .flatMap((status) => results.filter((r) => r.status === status))
    .map((r) => (
      <div key={r.id} className="flex items-start gap-2 text-[13px] leading-snug">
        {r.status === 'fail' ? <CircleX size={16} className="text-bad mt-0.5 shrink-0" aria-label="To fix" /> : <TriangleAlert size={16} className="text-warn mt-0.5 shrink-0" aria-label="Worth a look" />}
        <span className="flex-1 min-w-0 break-words">
          <span className="font-medium">{r.label}: </span>
          <span className="text-ink-soft">{r.detail}</span>
        </span>
      </div>
    ));
}

interface Ask {
  /** Claude reads the post; null until asked. */
  result: ReviewResult | null;
  applied: Set<number>;
  run: () => Promise<void>;
  onApply: (fix: ReviewFix, i: number) => void;
}

/**
 * The one check before posting: the page's rules at once, and Claude's own reading in the same card
 * when you ask for it. `onFix` is there only when something can be fixed without a decision.
 */
export function CheckCard({ results, onFix, ask }: { results: CheckResult[]; onFix?: () => void; ask?: Ask }) {
  const { fails, warns } = summarise(results);
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!busy) return;
    setSecs(0);
    const t0 = Date.now();
    const tick = window.setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(tick);
  }, [busy]);

  async function run() {
    setBusy(true);
    setError('');
    try {
      await ask!.run();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const claude = ask?.result;
  return (
    <Card tone={!results.length ? 'default' : fails ? 'warn' : warns ? 'default' : 'good'}>
      <CardHeader
        title="Check"
        right={results.length > 0 ? <Badge tone={fails ? 'bad' : 'good'}>{fails ? `${fails} to fix` : warns ? `Ready · ${warns} to look at` : 'Ready'}</Badge> : undefined}
      />
      {(fails > 0 || warns > 0) && (
        <div className="flex flex-col gap-2">
          <CheckRows results={results} />
        </div>
      )}
      {results.length > 0 && !fails && !warns && (
        <div className="flex items-start gap-2 text-[13px] text-ink-soft">
          <CircleCheck size={16} className="text-good mt-0.5 shrink-0" aria-hidden="true" /> First line, greeting, words, closing line and hashtags are all good.
        </div>
      )}

      {claude && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <p className="m-0 text-sm leading-snug">
            <span className="font-medium">Claude: </span>
            {claude.summary}
          </p>
          {claude.fixes.map((f, i) => (
            <div key={i} className="rounded-xl border border-line p-2.5 flex flex-col gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[13px] min-w-0 break-words">
                  <span className="font-medium first-letter:uppercase">{f.where}: </span>
                  {f.problem}
                </span>
                {ask.applied.has(i) ? (
                  <Badge tone="good">Applied</Badge>
                ) : (
                  <Button className="min-h-9 px-3 text-xs shrink-0" onClick={() => ask.onApply(f, i)}>
                    Apply
                  </Button>
                )}
              </div>
              <div className="text-xs leading-snug flex flex-col gap-0.5">
                <span className="text-muted line-through break-words">{f.find}</span>
                <span className="text-ink break-words">{f.replace || '(remove it)'}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <p className="m-0 text-sm went-wrong">{error}</p>}

      {(onFix || ask) && (
        <div className="flex flex-wrap gap-2">
          {onFix && (
            <Button className="flex-1 min-h-10 px-3 text-[13px] whitespace-nowrap" onClick={onFix}>
              <WandSparkles size={15} aria-hidden="true" />
              Fix the easy ones
            </Button>
          )}
          {ask && (
            <Button className="flex-1 min-h-10 px-3 text-[13px] whitespace-nowrap" disabled={busy} onClick={() => void run()}>
              <Sparkles size={15} aria-hidden="true" />
              {busy ? `Claude is reading… ${secs}s` : claude ? 'Ask Claude again' : 'Ask Claude to read it'}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
