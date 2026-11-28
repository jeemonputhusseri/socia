import { ExternalLink } from 'lucide-react';
import { Badge, Button } from '../ui';
import type { Post } from '../db';
import { shortLabel } from '../dates';
import { compact, usualViews } from '../stats';

export function LogTab({ posts, onRemake }: { posts: Post[]; onRemake: (firstLine: string) => void }) {
  const live = posts.filter((p) => !p.deleted_at);
  const rows = live.filter((p) => p.status !== 'empty' && p.format !== 'story').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

  if (!rows.length) return <p className="text-sm text-muted">No posts yet.</p>;

  return (
    <div className="flex flex-col gap-2">
      {rows.map((p) => {
        const usual = p.stats?.views != null ? usualViews(live, p.date) : null;
        const vsUsual = usual && p.stats?.views != null ? p.stats.views / usual : null;
        const untagged = p.theme === 'Untagged';
        return (
          <div key={p.id} className="rounded-2xl border border-line bg-card p-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span className="min-w-0 truncate">
                {shortLabel(p.date)} · {p.time} · {p.theme}
              </span>
              <Badge tone={untagged ? 'neutral' : p.status === 'posted' || p.status === 'ready' ? 'good' : 'info'}>{untagged ? 'untagged' : p.status}</Badge>
            </div>
            <div className="text-sm font-medium leading-snug">{p.firstLine ?? '(no first line)'}</div>
            {!untagged && (
              <div className="text-xs text-muted">
                {p.ask ? `Ask: ${p.ask === 'send' ? 'Send this to…' : p.ask === 'save' ? 'Save this for…' : 'other'}` : 'Ask: none'}
                {p.hashtags?.length ? ` · ${p.hashtags.join(' ')}` : ''}
              </div>
            )}
            {p.note && !untagged && <div className="text-xs text-muted">{p.note}</div>}

            {p.stats ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                <span>
                  <strong className="font-semibold">{compact(p.stats.views)}</strong> <span className="text-muted">views</span>
                </span>
                <span>
                  <strong className="font-semibold">{compact(p.stats.reach)}</strong> <span className="text-muted">reach</span>
                </span>
                <span>
                  <strong className="font-semibold">{compact(p.stats.shares)}</strong> <span className="text-muted">shares</span>
                </span>
                <span>
                  <strong className="font-semibold">{compact(p.stats.saves)}</strong> <span className="text-muted">saves</span>
                </span>
                {vsUsual != null && (
                  <Badge tone={vsUsual >= 1.2 ? 'good' : vsUsual < 0.8 ? 'warn' : 'neutral'}>{vsUsual.toFixed(1)}× usual</Badge>
                )}
              </div>
            ) : p.status === 'posted' ? (
              <div className="text-xs text-muted">Numbers arrive after the next morning pull.</div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {p.status === 'posted' && p.firstLine && (
                <Button className="min-h-9 px-3 text-xs" onClick={() => onRemake(p.firstLine!)}>
                  Remake this
                </Button>
              )}
              {p.permalink?.startsWith('https://') && (
                <a href={p.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl text-xs text-muted border border-line">
                  <ExternalLink size={14} aria-hidden="true" />
                  Instagram
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
