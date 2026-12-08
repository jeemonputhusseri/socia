import { ExternalLink } from 'lucide-react';
import { Badge } from '../ui';
import { daysBetween, shortLabel, todayIST } from '../dates';
import { compact } from '../stats';
import type { StoryDay } from '../stories';

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** One day's stories: the day in numbers, then each story in the order it went up. */
export function StoryDayCard({ day, usualReach }: { day: StoryDay; usualReach?: number | null }) {
  const vs = usualReach && day.reach != null ? day.reach / usualReach : null;
  // A story's link only opens while it is live (24 hours).
  const live = daysBetween(day.date, todayIST()) <= 1 && day.frames.some((f) => f.permalink?.startsWith('https://'));
  return (
    <div className="rounded-2xl border border-line bg-card p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="min-w-0 truncate">
          {shortLabel(day.date)} · {day.frames.length} {day.frames.length === 1 ? 'story' : 'stories'}
        </span>
        {vs != null && <Badge tone={vs >= 1.2 ? 'good' : vs < 0.8 ? 'warn' : 'neutral'}>{vs.toFixed(1)}× usual reach</Badge>}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
        <Num v={compact(day.reach)} label="reached" />
        <Num v={compact(day.views)} label="views" />
        {day.replies != null && <Num v={String(day.replies)} label="replies" />}
        {day.shares > 0 && <Num v={String(day.shares)} label="shares" />}
        {day.follows > 0 && <Num v={`+${day.follows}`} label="follows" />}
        {day.kept != null && <Num v={pct(day.kept)} label="stayed to the last" />}
      </div>

      <ol className="m-0 p-0 list-none flex flex-col gap-1">
        {day.frames.map((f, i) => (
          <li key={f.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs border-t border-line pt-1">
            <span className="w-14 shrink-0 text-muted">
              {i + 1}. {f.time}
            </span>
            <span className="text-muted">{f.type}</span>
            <span>
              <strong className="font-semibold">{compact(f.reach)}</strong> <span className="text-muted">reached</span>
            </span>
            {f.exits != null && (
              <span>
                <strong className="font-semibold">{f.exits}</strong> <span className="text-muted">exits</span>
              </span>
            )}
            {f.tapsForward != null && (
              <span>
                <strong className="font-semibold">{f.tapsForward}</strong> <span className="text-muted">skipped</span>
              </span>
            )}
            {f.tapsBack != null && f.tapsBack > 0 && (
              <span>
                <strong className="font-semibold">{f.tapsBack}</strong> <span className="text-muted">watched again</span>
              </span>
            )}
            {f.replies != null && f.replies > 0 && (
              <span>
                <strong className="font-semibold">{f.replies}</strong> <span className="text-muted">replies</span>
              </span>
            )}
          </li>
        ))}
      </ol>

      {live && (
        <a
          href={day.frames.find((f) => f.permalink?.startsWith('https://'))!.permalink!}
          target="_blank"
          rel="noreferrer"
          className="self-start inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl text-xs text-muted border border-line"
        >
          <ExternalLink size={14} aria-hidden="true" />
          Instagram
        </a>
      )}
    </div>
  );
}

function Num({ v, label }: { v: string; label: string }) {
  return (
    <span>
      <strong className="font-semibold">{v}</strong> <span className="text-muted">{label}</span>
    </span>
  );
}
