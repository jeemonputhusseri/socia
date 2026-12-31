import { useEffect, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import type { PostedReviewResult } from '../contracts';
import { reviewPosted } from '../api';
import { buildRequest } from '../brief';
import type { Post } from '../db';
import type { Settings } from '../settings';
import { usualSharesPer100, usualViews } from '../stats';
import { Button, CopyButton } from '../ui';
import { WhyPanel } from './WhyPanel';

/** Pure: the posted caption with the chosen fixes made (each one only where its text still is). */
export function fixedCaption(caption: string, fixes: { find: string; replace: string }[]): string {
  return fixes.reduce((c, f) => (c.includes(f.find) ? c.replace(f.find, f.replace) : c), caption);
}

/**
 * The one look after posting, the same on Plan and in the Log: the numbers against your usual at once,
 * and on a tap Claude's reading of the post as it is on Instagram (the server reads the caption, the
 * cover and the numbers from there, never from Socia's plan).
 */
export function PostLook({ post, posts, settings }: { post: Post; posts: Post[]; settings: Settings }) {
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
      setResult(
        await reviewPosted({
          request: buildRequest({ format: post.format, date: post.date, settings, posts, ask: post.ask === 'save' ? 'save' : 'send' }),
          mediaId: post.igId!,
          usual: { views: usualViews(posts, post.date), sharesPer100: usualSharesPer100(posts, post.date) },
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 min-w-0">
      <WhyPanel post={post} posts={posts} />
      {error && <p className="m-0 text-sm went-wrong">{error}</p>}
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
      {post.igId && post.format !== 'story' && (
        <Button className="min-h-10 px-3 text-[13px]" disabled={busy} onClick={() => void run()}>
          <Sparkles size={15} aria-hidden="true" />
          {busy ? `Claude is reading… ${secs}s` : result ? 'Ask Claude again' : 'Ask Claude what to do next time'}
        </Button>
      )}
    </div>
  );
}
