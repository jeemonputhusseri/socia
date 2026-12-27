import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, CircleDashed, ExternalLink, List } from 'lucide-react';
import { Badge, Button } from '../ui';
import type { Post } from '../db';
import { addDays, shortLabel, todayIST, weekdayOf } from '../dates';
import { compact, usualViews } from '../stats';
import type { Settings } from '../settings';
import { PostLook } from '../components/PostLook';
import { Thumb } from '../components/Thumb';
import { useThumbs } from '../thumbs';
import { useStoryDays, type StoryDay } from '../stories';
import { StoryDayCard } from '../components/StoryDayCard';
import { lineOf } from '../screenText';

type View = 'list' | 'calendar' | 'stories';
const VIEW_KEY = 'socia.logView';

function savedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'calendar' || v === 'stories' ? v : 'list';
  } catch {
    return 'list';
  }
}

export function LogTab({ settings, posts, onRemake }: { settings: Settings; posts: Post[]; onRemake: (firstLine: string) => void }) {
  const [view, setView] = useState<View>(savedView);
  const live = posts.filter((p) => !p.deleted_at);
  const rows = live.filter((p) => p.status !== 'empty' && p.format !== 'story').sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const storyDays = useStoryDays();

  const pick = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* fine: the choice just isn't remembered */
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="View" className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card p-1">
        {(['list', 'calendar', 'stories'] as View[]).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => pick(v)}
            className={`min-h-10 rounded-lg text-sm inline-flex items-center justify-center gap-1.5 ${view === v ? 'bg-accent text-ground font-semibold' : 'text-muted'}`}
          >
            {v === 'list' ? <List size={16} aria-hidden="true" /> : v === 'calendar' ? <CalendarDays size={16} aria-hidden="true" /> : <CircleDashed size={16} aria-hidden="true" />}
            {v === 'list' ? 'List' : v === 'calendar' ? 'Calendar' : 'Stories'}
          </button>
        ))}
      </div>

      {view === 'stories' ? (
        <StoriesList days={storyDays} />
      ) : !rows.length ? (
        <div className="fade-in rounded-2xl border border-dashed border-line p-6 flex flex-col items-center text-center gap-2">
          <span className="text-3xl" aria-hidden="true">🌱</span>
          <div className="font-display font-semibold">Your log starts with your first post</div>
          <p className="m-0 text-sm text-muted">Posts you write or post on Instagram appear here with their numbers, so you can see what works.</p>
        </div>
      ) : view === 'list' ? (
        <div className="flex flex-col gap-2">
          {rows.map((p) => (
            <PostCard key={p.id} p={p} live={live} settings={settings} onRemake={onRemake} />
          ))}
        </div>
      ) : (
        <CalendarView rows={rows} live={live} settings={settings} onRemake={onRemake} storyDays={storyDays} />
      )}
    </div>
  );
}

/** Format colours, the same as Plan's tags: Reel rose, Image blue, Carousel green. */
const DOT: Record<string, string> = { reel: 'bg-socia', image: 'bg-info', carousel: 'bg-arth' };
const LETTER: Record<string, string> = { reel: 'R', image: 'I', carousel: 'C' };

const monthOf = (date: string) => date.slice(0, 7);
const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** A month grid: each day shows what went out (or is planned) and how it did against usual. */
function CalendarView({ rows, live, settings, onRemake, storyDays }: { rows: Post[]; live: Post[]; settings: Settings; onRemake: (firstLine: string) => void; storyDays: StoryDay[] }) {
  const storyOn = new Map(storyDays.map((d) => [d.date, d]));
  const thumbs = useThumbs();
  const today = todayIST();
  const [month, setMonth] = useState(monthOf(today));
  const [selected, setSelected] = useState<string | null>(today);

  const first = `${month}-01`;
  const lead = (weekdayOf(first) + 6) % 7; // Monday first
  const days: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = first; monthOf(d) === month; d = addDays(d, 1)) days.push(d);
  while (days.length % 7) days.push(null);

  const byDate = new Map<string, Post[]>();
  for (const p of rows) byDate.set(p.date, [...(byDate.get(p.date) ?? []), p]);

  const inMonth = rows.filter((p) => monthOf(p.date) === month);
  const posted = inMonth.filter((p) => p.status === 'posted');
  const above = posted.filter((p) => {
    const u = p.stats?.views != null ? usualViews(live, p.date) : null;
    return u && p.stats!.views! / u >= 1.2;
  }).length;
  const chosen = selected ? (byDate.get(selected) ?? []) : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-2xl border border-line bg-card p-3 flex flex-col gap-2 shadow-[0_1px_2px_rgb(0_0_0/0.05)]">
        <div className="flex items-center justify-between">
          <Button variant="quiet" aria-label="Previous month" className="px-2" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <div className="text-center">
            <div className="text-sm font-semibold">{monthName(month)}</div>
            <div className="text-[11px] text-muted">
              {posted.length} posted{above ? ` · ${above} above usual` : ''}
              {inMonth.length > posted.length ? ` · ${inMonth.length - posted.length} planned` : ''}
            </div>
          </div>
          <Button variant="quiet" aria-label="Next month" className="px-2" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center" role="group" aria-label={monthName(month)}>
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <div key={i} className="text-[11px] text-muted py-1" aria-hidden="true">
              {d}
            </div>
          ))}
          {days.map((d, i) => {
            if (!d) return <div key={`x${i}`} />;
            const list = byDate.get(d) ?? [];
            const top = list.find((p) => p.status === 'posted') ?? list[0];
            const u = top?.stats?.views != null ? usualViews(live, d) : null;
            const ratio = u && top?.stats?.views != null ? top.stats.views / u : null;
            const isToday = d === today;
            const isSel = d === selected;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelected(d)}
                aria-pressed={isSel}
                aria-label={`${shortLabel(d)}${top ? `, ${top.format}, ${top.status}${top.stats?.views != null ? `, ${compact(top.stats.views)} views` : ''}` : ', nothing'}${storyOn.has(d) ? ', stories' : ''}`}
                className={`relative min-h-12 rounded-lg flex flex-col items-center justify-start pt-1 gap-0.5 text-xs border ${
                  isSel ? 'border-accent bg-accent-ground' : isToday ? 'border-accent-line' : 'border-transparent'
                } ${top ? '' : 'text-muted'}`}
              >
                <span className={isToday ? 'font-bold text-accent' : ''}>{Number(d.slice(8))}</span>
                {storyOn.has(d) && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full ring-2 ring-warn" aria-hidden="true" />}
                {top?.status === 'posted' && top.igId && thumbs[top.igId] ? (
                  <img src={thumbs[top.igId]} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-7 h-7 rounded-md object-cover" />
                ) : top && (
                  <span
                    className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[9px] font-bold ${
                      top.status === 'posted' ? `${DOT[top.format] ?? 'bg-muted'} text-ground` : `border ${top.status === 'ready' ? 'border-good text-good' : 'border-line-strong text-muted'}`
                    }`}
                    aria-hidden="true"
                  >
                    {LETTER[top.format] ?? '·'}
                  </span>
                )}
                {top?.stats?.views != null && (
                  <span className={`text-[9px] leading-none ${ratio != null && ratio >= 1.2 ? 'text-good font-semibold' : ratio != null && ratio < 0.8 ? 'text-warn' : 'text-muted'}`}>
                    {compact(top.stats.views)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted pt-1">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-socia" aria-hidden="true" /> Reel
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-info" aria-hidden="true" /> Image
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-arth" aria-hidden="true" /> Carousel
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full ring-2 ring-warn" aria-hidden="true" /> Stories
          </span>
          <span>Filled = posted, ring = ready or planned · views in green above usual</span>
        </div>
      </div>

      {selected && (
        <div className="flex flex-col gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted px-1">{shortLabel(selected)}</div>
          {chosen.length ? (
            chosen.map((p) => <PostCard key={p.id} p={p} live={live} settings={settings} onRemake={onRemake} />)
          ) : (
            <p className="m-0 text-sm text-muted px-1">No post this day.</p>
          )}
          {storyOn.has(selected) && <StoryDayCard day={storyOn.get(selected)!} />}
        </div>
      )}
    </div>
  );
}

/** One post with its numbers, as in the list. */
function PostCard({ p, live, settings, onRemake }: { p: Post; live: Post[]; settings: Settings; onRemake: (firstLine: string) => void }) {
  const [why, setWhy] = useState(false);
  const usual = p.stats?.views != null ? usualViews(live, p.date) : null;
  const vsUsual = usual && p.stats?.views != null ? p.stats.views / usual : null;
  const untagged = p.theme === 'Untagged';
  return (
    <div className="rounded-2xl border border-line bg-card p-3 flex flex-col gap-1.5">
      <div className="flex gap-3 min-w-0">
        <Thumb igId={p.igId} format={p.format} size={56} />
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span className="min-w-0 truncate">
              {shortLabel(p.date)} · {p.time} · {p.theme}
            </span>
            <Badge tone={untagged ? 'neutral' : p.status === 'posted' || p.status === 'ready' ? 'good' : 'info'}>{untagged ? 'untagged' : p.status}</Badge>
          </div>
          <div className="text-sm font-medium leading-snug">{lineOf(p) ?? '(no first line)'}</div>
        </div>
      </div>
      {!untagged && (
        <div className="text-xs text-muted">
          {p.ask ? `Ask: ${p.ask === 'send' ? 'For someone…' : p.ask === 'save' ? 'Save this for…' : 'other'}` : 'Ask: none'}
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
          {vsUsual != null && <Badge tone={vsUsual >= 1.2 ? 'good' : vsUsual < 0.8 ? 'warn' : 'neutral'}>{vsUsual.toFixed(1)}× usual</Badge>}
        </div>
      ) : p.status === 'posted' ? (
        <div className="text-xs text-muted">Numbers arrive after the next morning pull.</div>
      ) : null}

      {why && <PostLook post={p} posts={live} settings={settings} />}

      <div className="flex flex-wrap gap-2">
        {p.stats?.views != null && (
          <Button className="min-h-9 px-3 text-xs" aria-expanded={why} onClick={() => setWhy(!why)}>
            {why ? 'Hide' : 'How it did'}
          </Button>
        )}
        {p.status === 'posted' && lineOf(p) && (
          <Button className="min-h-9 px-3 text-xs" onClick={() => onRemake(lineOf(p)!)}>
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
}

/** Every story day Socia has seen, newest first, against the usual reach of the last 30. */
function StoriesList({ days }: { days: StoryDay[] }) {
  if (!days.length) {
    return (
      <div className="fade-in rounded-2xl border border-dashed border-line p-6 flex flex-col items-center text-center gap-2">
        <span className="text-3xl" aria-hidden="true">◌</span>
        <div className="font-display font-semibold">Stories appear here from the next pull</div>
        <p className="m-0 text-sm text-muted">
          Instagram only shares a story and its numbers while it is live (24 hours), so Socia reads them three times a day. Stories from before today can't be fetched.
        </p>
      </div>
    );
  }
  const reaches = days
    .slice(0, 30)
    .map((d) => d.reach)
    .filter((r): r is number => r != null)
    .sort((a, b) => a - b);
  const usual = reaches.length >= 5 ? reaches[Math.floor(reaches.length / 2)] : null;
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-xs text-muted px-1">Numbers are the last ones Instagram reported while each story was live.</p>
      {days.map((d) => (
        <StoryDayCard key={d.date} day={d} usualReach={usual} />
      ))}
    </div>
  );
}
