import { Badge, Button } from '../ui';
import type { Post } from '../db';
import { shortLabel } from '../dates';

export function LogTab({ posts, onRemake }: { posts: Post[]; onRemake: (firstLine: string) => void }) {
  const rows = posts
    .filter((p) => !p.deleted_at && p.status !== 'empty' && p.format !== 'story')
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

  if (!rows.length) return <p className="text-sm text-muted">No posts yet.</p>;

  return (
    <div className="flex flex-col gap-2">
      {rows.map((p) => (
        <div key={p.id} className="rounded-2xl border border-line bg-card p-3 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              {shortLabel(p.date)} · {p.time} · {p.theme}
            </span>
            <Badge tone={p.status === 'posted' ? 'good' : p.status === 'ready' ? 'good' : 'info'}>{p.status}</Badge>
          </div>
          <div className="text-sm font-medium leading-snug">{p.firstLine ?? '(no first line)'}</div>
          <div className="text-xs text-muted">
            {p.ask ? `Ask: ${p.ask === 'send' ? 'Send this to…' : p.ask === 'save' ? 'Save this for…' : 'other'}` : 'Ask: none'}
            {p.hashtags?.length ? ` · ${p.hashtags.join(' ')}` : ''}
          </div>
          {p.note && <div className="text-xs text-muted">{p.note}</div>}
          <div className="text-xs text-muted">Numbers arrive once Instagram is connected.</div>
          {p.status === 'posted' && p.firstLine && (
            <Button className="self-start min-h-9 px-3 text-xs" onClick={() => onRemake(p.firstLine!)}>
              Remake this
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
