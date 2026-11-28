import { useState } from 'react';
import { Check } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../ui';
import type { Post } from '../db';
import { saveSettings } from '../db';
import type { Settings } from '../settings';
import { shortLabel } from '../dates';
import { compact } from '../stats';
import { fortnightReview } from '../review';

/**
 * The 2-week review. `end` is the review Sunday (or today when opened from Numbers).
 * `scheduled` marks a due review: finishing it records lastReview so it stops showing.
 */
export function ReviewCard({ posts, settings, end, scheduled, onClose }: { posts: Post[]; settings: Settings; end: string; scheduled: boolean; onClose?: () => void }) {
  const r = fortnightReview(posts, settings, end);
  const [done, setDone] = useState<{ text: string; applied: boolean }[]>([]);
  const open = r.suggestions.filter((s) => !done.some((d) => d.text === s.text));

  const change = (a: number | null, b: number | null) => (a != null && b ? Math.round(((a - b) / b) * 100) : null);
  const views = change(r.medianViews, r.prevMedianViews);
  const shares = change(r.sharesPer100, r.prevSharesPer100);
  const delta = (n: number | null) =>
    n == null ? <span className="text-muted">no earlier fortnight</span> : <span className={n >= 0 ? 'text-good' : 'text-bad'}>{`${n >= 0 ? '+' : ''}${n}% vs the 2 weeks before`}</span>;

  async function apply(i: number) {
    const s = open[i];
    await saveSettings(s.apply(settings));
    setDone((d) => [...d, { text: s.text, applied: true }]);
  }

  async function finish() {
    if (scheduled) await saveSettings({ ...settings, lastReview: end });
    onClose?.();
  }

  return (
    <Card className="border-socia/40">
      <CardHeader title="2-week review" right={<span className="text-xs text-muted">{`${shortLabel(r.start).slice(4)} to ${shortLabel(r.end).slice(4)}`}</span>} />

      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className="text-muted">Posts</dt>
        <dd className="m-0">
          <strong className="font-semibold">{r.made}</strong> of {r.planned} planned
        </dd>
        <dt className="text-muted">Views per post</dt>
        <dd className="m-0">
          <strong className="font-semibold">{r.medianViews != null ? compact(r.medianViews) : '–'}</strong> · {delta(views)}
        </dd>
        <dt className="text-muted">Shares per 100</dt>
        <dd className="m-0">
          <strong className="font-semibold">{r.sharesPer100 != null ? r.sharesPer100.toFixed(1) : '–'}</strong> · {delta(shares)}
        </dd>
      </dl>

      {r.best && (
        <div className="rounded-xl border border-line p-3 flex flex-col gap-1">
          <span className="text-xs text-muted">
            Best post · {shortLabel(r.best.date)} · {compact(r.best.views)} views
          </span>
          <span className="text-sm leading-snug">{r.best.firstLine ?? '(no first line)'}</span>
        </div>
      )}

      <h3 className="m-0 mt-1 text-sm font-semibold">Changes to consider</h3>
      {open.length === 0 && done.length === 0 && (
        <p className="m-0 text-sm text-muted">Nothing clear enough to change yet. Suggestions appear once each side of a comparison has 5 posts.</p>
      )}
      {open.map((s, i) => (
        <div key={s.text} className="rounded-xl border border-line p-3 flex flex-col gap-2">
          <span className="text-sm font-medium leading-snug">{s.text}</span>
          <span className="text-xs text-muted">{s.why}</span>
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1 min-h-9 text-xs" onClick={() => void apply(i)}>
              Apply
            </Button>
            <Button className="flex-1 min-h-9 text-xs" onClick={() => setDone((d) => [...d, { text: s.text, applied: false }])}>
              Keep as is
            </Button>
          </div>
        </div>
      ))}
      {done.map((d) => (
        <div key={d.text} className="flex items-start gap-2 text-[13px]">
          {d.applied ? <Check size={16} className="text-good mt-0.5 shrink-0" aria-hidden="true" /> : <span className="w-4 shrink-0" />}
          <span className={d.applied ? '' : 'text-muted'}>
            {d.text}
            {d.applied ? <Badge tone="good">Applied</Badge> : ' · kept as is'}
          </span>
        </div>
      ))}

      <Button onClick={() => void finish()}>{scheduled ? 'Done for this fortnight' : 'Close'}</Button>
    </Card>
  );
}
