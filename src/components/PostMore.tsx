import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { Post } from '../db';
import type { Settings } from '../settings';
import { againstUsual } from '../logRows';
import { lineOf } from '../screenText';
import { compact } from '../stats';
import { Badge, Button } from '../ui';
import { PostLook } from './PostLook';

/** The rest of a post, under its row in the Log and on a day of the calendar: details, numbers, what to do with it. */
export function PostMore({ p, live, settings, onRemake, inRow }: { p: Post; live: Post[]; settings: Settings; onRemake: (firstLine: string) => void; /** The row above already shows the views and how they compare. */ inRow?: boolean }) {
  const [why, setWhy] = useState(false);
  const vsUsual = againstUsual(p, live);
  const untagged = p.theme === 'Untagged';
  return (
    <>
      {untagged ? (
        <div className="text-[13px] text-muted">{p.time} · made outside Socia</div>
      ) : (
        <div className="text-[13px] text-muted">
          {p.time} · {p.theme} ·{' '}
          {p.ask ? `Ask: ${p.ask === 'send' ? 'For someone…' : p.ask === 'save' ? 'Save this for…' : 'other'}` : 'Ask: none'}
          {p.hashtags?.length ? ` · ${p.hashtags.join(' ')}` : ''}
        </div>
      )}
      {p.note && !untagged && <div className="text-[13px] text-muted">{p.note}</div>}

      {p.stats ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
          {!inRow && (
            <span>
              <strong className="font-semibold">{compact(p.stats.views)}</strong> <span className="text-muted">views</span>
            </span>
          )}
          <span>
            <strong className="font-semibold">{compact(p.stats.reach)}</strong> <span className="text-muted">reach</span>
          </span>
          <span>
            <strong className="font-semibold">{compact(p.stats.shares)}</strong> <span className="text-muted">shares</span>
          </span>
          <span>
            <strong className="font-semibold">{compact(p.stats.saves)}</strong> <span className="text-muted">saves</span>
          </span>
          {p.stats.watchMs != null && (
            <span>
              <strong className="font-semibold">{(p.stats.watchMs / 1000).toFixed(1)}s</strong> <span className="text-muted">avg watch</span>
            </span>
          )}
          {p.stats.follows != null && (
            <span>
              <strong className="font-semibold">+{p.stats.follows}</strong> <span className="text-muted">follows</span>
            </span>
          )}
          {!inRow && vsUsual != null && <Badge tone={vsUsual >= 1.2 ? 'good' : vsUsual < 0.8 ? 'warn' : 'neutral'}>{vsUsual.toFixed(1)}× usual</Badge>}
        </div>
      ) : p.status === 'posted' ? (
        <div className="text-[13px] text-muted">Numbers arrive after the next morning pull.</div>
      ) : null}

      {why && <PostLook post={p} posts={live} settings={settings} />}

      <div className="flex flex-wrap gap-2">
        {p.stats?.views != null && (
          <Button className="min-h-10 px-3 text-[13px]" aria-expanded={why} onClick={() => setWhy(!why)}>
            {why ? 'Hide' : 'How it did'}
          </Button>
        )}
        {p.status === 'posted' && lineOf(p) && (
          <Button className="min-h-10 px-3 text-[13px]" onClick={() => onRemake(lineOf(p)!)}>
            Remake this
          </Button>
        )}
        {p.permalink?.startsWith('https://') && (
          <a href={p.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl text-[13px] text-muted border border-line">
            <ExternalLink size={14} aria-hidden="true" />
            Instagram
          </a>
        )}
      </div>
    </>
  );
}
