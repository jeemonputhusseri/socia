import type { Post } from '../db';
import type { Settings } from '../settings';
import { Card, CardHeader } from '../ui';
import { shortLabel } from '../dates';
import { compact } from '../stats';
import { weeklyRecap } from '../review';
import { replyRate, useComments } from '../comments';

/** The week in numbers, on the Sundays between 2-week reviews. No suggestions: one week is too few posts. */
export function RecapCard({ posts, settings, end }: { posts: Post[]; settings: Settings; end: string }) {
  const r = weeklyRecap(posts, settings, end);
  const rate = replyRate(useComments().data);
  const change = r.medianViews != null && r.prevMedianViews ? r.medianViews / r.prevMedianViews : null;
  const rows: [string, string][] = [
    ['Posts', `${r.made} of ${r.planned}`],
    ['Median views', r.medianViews != null ? `${compact(r.medianViews)}${change != null ? ` (${change >= 1 ? '+' : ''}${Math.round((change - 1) * 100)}% vs last week)` : ''}` : '–'],
    ['Shares per 1,000 views', r.sharesPer1000 != null ? r.sharesPer1000.toFixed(1) : '–'],
    ['Average watch time', r.watchSeconds != null ? `${r.watchSeconds.toFixed(1)}s` : '–'],
    ['Comments replied to', rate != null ? `${Math.round(rate)}%` : '–'],
  ];
  return (
    <Card tone="info">
      <CardHeader eyebrow="Your week" title={`${shortLabel(r.start).slice(4)} to ${shortLabel(r.end).slice(4)}`} />
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="m-0 text-right font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {r.best && (
        <p className="m-0 text-xs text-muted">
          Best: “{r.best.firstLine ?? 'a post'}” · {compact(r.best.views)} views
        </p>
      )}
      <p className="m-0 text-[11px] text-muted">Numbers only. Changes come with the 2-week review, when there are enough posts to judge.</p>
    </Card>
  );
}
