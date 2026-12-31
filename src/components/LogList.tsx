import { useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import type { Post } from '../db';
import type { Settings } from '../settings';
import { shortLabel, todayIST } from '../dates';
import { compact } from '../stats';
import { lineOf } from '../screenText';
import { againstUsual, byMonth, findPosts, KIND_NAME, monthName, mostViews } from '../logRows';
import { Button } from '../ui';
import { PostMore } from './PostMore';
import { Thumb } from './Thumb';

const PAGE = 30;

interface Shared {
  live: Post[];
  settings: Settings;
  onRemake: (firstLine: string) => void;
}

/** Every post as one short row: search it, see the most viewed first, or go month by month. */
export function LogList({ rows, ...shared }: { rows: Post[] } & Shared) {
  const today = todayIST();
  const [typed, setTyped] = useState('');
  const [order, setOrder] = useState<'newest' | 'views'>('newest');
  const [max, setMax] = useState(PAGE);
  const searching = !!typed.trim();
  const found = useMemo(() => findPosts(rows, typed), [rows, typed]);
  const flat = order === 'views' ? mostViews(found) : searching ? found : null;
  const planned = rows.filter((p) => p.status !== 'posted' && p.date >= today).reverse(); // the next one first
  const months = byMonth(rows.filter((p) => p.status === 'posted' || p.date < today));

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          aria-label="Search your posts"
          placeholder="Search words, theme or month"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setMax(PAGE);
          }}
          className="w-full min-h-11 rounded-xl border border-line bg-card pl-10 pr-11 text-base"
        />
        {typed && (
          <button type="button" aria-label="Clear the search" onClick={() => setTyped('')} className="absolute right-0 top-0 w-11 h-11 flex items-center justify-center text-muted">
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-muted px-1" role="status">
          {flat ? `${flat.length} post${flat.length === 1 ? '' : 's'}` : `${rows.length} posts in all`}
        </span>
        <div role="group" aria-label="Order" className="flex gap-1">
          {(['newest', 'views'] as const).map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={order === o}
              onClick={() => {
                setOrder(o);
                setMax(PAGE);
              }}
              className={`min-h-10 px-3 rounded-xl text-[13px] border ${order === o ? 'border-accent-line bg-accent-ground text-accent font-semibold' : 'border-line text-muted'}`}
            >
              {o === 'newest' ? 'Newest' : 'Most views'}
            </button>
          ))}
        </div>
      </div>

      {flat ? (
        flat.length ? (
          <>
            <Rows posts={flat.slice(0, max)} {...shared} />
            {flat.length > max && <Button onClick={() => setMax(max + PAGE)}>Show {Math.min(PAGE, flat.length - max)} more</Button>}
          </>
        ) : (
          <p className="m-0 px-1 text-sm text-muted">{searching ? `No post found for “${typed.trim()}”.` : 'No post has numbers yet. They come with the next pull.'}</p>
        )
      ) : (
        <>
          {planned.length > 0 && <Group title="Planned" posts={planned} start={false} {...shared} />}
          {months.map((g) => (
            <Group key={g.month} title={monthName(g.month)} posts={g.posts} start={g.open} {...shared} />
          ))}
        </>
      )}
    </div>
  );
}

/** One month, folded until you open it, except the newest. */
function Group({ title, posts, start, ...shared }: { title: string; posts: Post[]; start: boolean } & Shared) {
  const [open, setOpen] = useState(start);
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="m-0">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full min-h-11 px-1 flex items-center gap-2 text-left">
          <span className="font-display text-[15px] font-semibold">{title}</span>
          <span className="flex-1 text-[13px] font-normal text-muted">
            {posts.length} post{posts.length === 1 ? '' : 's'}
          </span>
          <ChevronDown size={18} className={`text-muted shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h2>
      {open && <Rows posts={posts} {...shared} />}
    </section>
  );
}

function Rows({ posts, ...shared }: { posts: Post[] } & Shared) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="m-0 p-0 list-none rounded-2xl border border-line bg-card overflow-hidden">
      {posts.map((p) => (
        <Row key={p.id} p={p} open={open === p.id} onTap={() => setOpen(open === p.id ? null : p.id)} {...shared} />
      ))}
    </ul>
  );
}

const STATE: Partial<Record<Post['status'], string>> = { ready: 'Ready', idea: 'Idea' };

function Row({ p, open, onTap, live, settings, onRemake }: { p: Post; open: boolean; onTap: () => void } & Shared) {
  const ratio = useMemo(() => againstUsual(p, live), [p, live]);
  return (
    <li className="border-b border-line last:border-0">
      <button type="button" aria-expanded={open} onClick={onTap} className="w-full px-3 py-2.5 flex items-center gap-3 text-left">
        <Thumb igId={p.igId} format={p.format} size={44} />
        <span className="flex-1 min-w-0">
          <span className={`block text-sm leading-snug font-medium ${open ? '' : 'line-clamp-2'}`}>{lineOf(p) ?? '(no first line)'}</span>
          <span className="block text-[13px] text-muted truncate">
            {shortLabel(p.date)} · {KIND_NAME[p.format] ?? p.format}
          </span>
        </span>
        <span className="shrink-0 text-right">
          {p.status !== 'posted' ? (
            <span className="text-[13px] text-muted">{STATE[p.status] ?? p.status}</span>
          ) : p.stats?.views != null ? (
            <>
              <span className="block text-sm font-semibold tabular-nums">
                {compact(p.stats.views)}
                <span className="text-[13px] font-normal text-muted"> views</span>
              </span>
              {ratio != null && (
                <span className={`block text-[13px] tabular-nums ${ratio >= 1.2 ? 'text-good' : ratio < 0.8 ? 'text-warn' : 'text-muted'}`}>{ratio.toFixed(1)}× usual</span>
              )}
            </>
          ) : (
            <span className="text-[13px] text-muted">No numbers yet</span>
          )}
        </span>
      </button>
      {open && (
        <div className="px-3 pb-3 flex flex-col gap-2">
          <PostMore inRow p={p} live={live} settings={settings} onRemake={onRemake} />
        </div>
      )}
    </li>
  );
}
