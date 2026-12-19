import { useEffect, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import type { PostedReviewRequest, PostedReviewResult } from '../contracts';
import { reviewPosted } from '../api';
import { Button, Card, CardHeader, CopyButton } from '../ui';

/** Pure: the posted caption with the chosen fixes made (each one only where its text still is). */
export function fixedCaption(caption: string, fixes: { find: string; replace: string }[]): string {
  return fixes.reduce((c, f) => (c.includes(f.find) ? c.replace(f.find, f.replace) : c), caption);
}

/**
 * Gemini's look at a post as it actually is on Instagram: the server reads the caption, the cover
 * picture and the numbers from Instagram itself, never from Socia's plan.
 */
export function PostedReviewCard({ build }: { build: () => PostedReviewRequest }) {
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PostedReviewResult | null>(null);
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
      setResult(await reviewPosted(build()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Review the live post"
        right={
          <Button className="min-h-9 px-3 text-xs" disabled={busy} onClick={() => void run()}>
            <Sparkles size={14} aria-hidden="true" />
            {busy ? `Reviewing… ${secs}s` : result ? 'Review again' : 'Review it'}
          </Button>
        }
      />
      {!result && !busy && (
        <p className="m-0 text-xs text-muted">Claude reads the post from Instagram itself (the cover, the caption as posted and its numbers) and says what worked and what to change.</p>
      )}
      {error && <p className="m-0 text-sm text-bad">{error}</p>}
      {result && (
        <>
          <p className="m-0 text-sm leading-snug">{result.summary}</p>
          {result.worked.length > 0 && (
            <ul className="m-0 p-0 list-none flex flex-col gap-1">
              {result.worked.map((g) => (
                <li key={g} className="flex items-start gap-1.5 text-xs text-good">
                  <Check size={14} className="shrink-0 mt-px" aria-hidden="true" />
                  <span>{g}</span>
                </li>
              ))}
            </ul>
          )}
          {result.nextTime.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">Next time</div>
              <ul className="m-0 pl-4 flex flex-col gap-1 text-[13px] text-ink-soft">
                {result.nextTime.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}
          {result.captionFixes.length > 0 && (
            <div className="rounded-xl border border-line p-2.5 flex flex-col gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">Worth fixing in the caption now</div>
              {result.captionFixes.map((f, i) => (
                <div key={i} className="flex flex-col gap-0.5 text-xs leading-snug">
                  <span className="text-[13px]">{f.problem}</span>
                  <span className="text-muted line-through break-words">{f.find}</span>
                  <span className="text-ink break-words">{f.replace || '(remove it)'}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted">On Instagram: ⋯ on the post, then Edit, paste.</span>
                <CopyButton text={fixedCaption(result.caption, result.captionFixes)} label="Copy fixed caption" primary />
              </div>
            </div>
          )}
          <p className="m-0 text-[11px] text-muted">Read from Instagram {new Date(result.checkedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.</p>
        </>
      )}
    </Card>
  );
}
