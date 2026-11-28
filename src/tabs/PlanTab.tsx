import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../ui';
import { upsertPost, type Post, type StoryTier } from '../db';
import type { Settings } from '../settings';
import { addDays, mondayOf, shortLabel, todayIST } from '../dates';
import { buildWeek, weekWarnings, type DayPlan } from '../week';
import { PackageView } from '../components/PackageView';

const statusTone = { empty: 'neutral', idea: 'info', ready: 'good', posted: 'good' } as const;
const statusLabel = { empty: 'Empty', idea: 'Idea', ready: 'Ready', posted: 'Posted' } as const;
const stickerLabel = { poll: 'Poll', addyours: 'Add Yours', question: 'Question box' } as const;

export function PlanTab({ settings, posts, onCreate }: { settings: Settings; posts: Post[]; onCreate: (date: string) => void }) {
  const today = todayIST();
  const [monday, setMonday] = useState(mondayOf(today));
  const [open, setOpen] = useState<Post | null>(null);
  const live = posts.filter((p) => !p.deleted_at);
  const week = useMemo(() => buildWeek(monday, settings, live), [monday, settings, live]);
  const warnings = weekWarnings(week, live);
  const todayPlan = week.find((d) => d.date === today);
  const isThisWeek = monday === mondayOf(today);

  if (open) {
    return (
      <div className="flex flex-col gap-3">
        <Button variant="quiet" className="self-start px-0" onClick={() => setOpen(null)}>
          ← Back to the week
        </Button>
        <h2 className="m-0 font-display text-lg">{shortLabel(open.date)} · {open.theme}</h2>
        {open.pkg ? <PackageView pkg={open.pkg} caption={open.caption} /> : <Card><p className="m-0 text-sm text-ink-soft">{open.firstLine ?? 'No package saved for this post.'}</p></Card>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isThisWeek && todayPlan && <TodayCard day={todayPlan} onCreate={onCreate} onOpen={setOpen} />}

      <div className="flex items-center justify-between">
        <Button variant="quiet" aria-label="Previous week" className="px-2" onClick={() => setMonday(addDays(monday, -7))}>
          <ChevronLeft size={18} aria-hidden="true" />
        </Button>
        <div className="text-sm font-medium">
          {isThisWeek ? 'This week' : `Week of ${shortLabel(monday)}`}
        </div>
        <Button variant="quiet" aria-label="Next week" className="px-2" onClick={() => setMonday(addDays(monday, 7))}>
          <ChevronRight size={18} aria-hidden="true" />
        </Button>
      </div>

      {warnings.length > 0 && (
        <div className="rounded-xl border border-warn/40 bg-warn/10 p-3 flex flex-col gap-1">
          {warnings.map((w) => (
            <div key={w} className="flex items-start gap-2 text-[13px]">
              <TriangleAlert size={15} className="text-warn mt-0.5 shrink-0" aria-hidden="true" />
              {w}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2">
        {week.map((d) => (
          <DayRow key={d.date} day={d} isToday={d.date === today} onCreate={onCreate} onOpen={setOpen} />
        ))}
      </div>
    </div>
  );
}

function TodayCard({ day, onCreate, onOpen }: { day: DayPlan; onCreate: (d: string) => void; onOpen: (p: Post) => void }) {
  if (!day.slot) {
    return (
      <Card>
        <CardHeader title="Today" right={<Badge>Rest day</Badge>} />
        <p className="m-0 text-sm text-ink-soft">No post today. A story reshare or nothing at all is fine.</p>
      </Card>
    );
  }
  const status = day.post?.status ?? 'empty';
  return (
    <Card className="border-accent/40">
      <CardHeader title={`Today · ${day.slot.time} ${day.slot.format === 'image' ? 'Image' : 'Reel'}`} right={<Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>} />
      <p className="m-0 text-[15px] font-medium leading-snug">{day.post?.firstLine ?? day.slot.theme}</p>
      <div className="flex gap-2">
        {status === 'empty' || status === 'idea' ? (
          <Button variant="primary" className="flex-1" onClick={() => onCreate(day.date)}>Write today's post</Button>
        ) : (
          <>
            {day.post?.pkg && <Button className="flex-1" onClick={() => onOpen(day.post!)}>Open package</Button>}
            {status === 'ready' && (
              <Button variant="primary" className="flex-1" onClick={() => upsertPost({ ...day.post!, status: 'posted' })}>
                Mark posted
              </Button>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

function DayRow({ day, isToday, onCreate, onOpen }: { day: DayPlan; isToday: boolean; onCreate: (d: string) => void; onOpen: (p: Post) => void }) {
  const status = day.post?.status ?? 'empty';
  const past = day.date < todayIST();
  const missed = past && (status === 'empty' || status === 'idea');
  const time = day.post?.time ?? day.slot?.time;
  const theme = day.post?.theme ?? day.slot?.theme;
  const tier: StoryTier = day.post?.storyTier ?? (day.slot?.sticker ? 'normal' : 'minimum');
  return (
    <div className={`rounded-2xl border bg-card p-3 flex flex-col gap-2 ${isToday ? 'border-accent/50' : 'border-line'}`}>
      <div className="flex items-center gap-3">
        <div className="w-20 shrink-0">
          <div className="text-sm font-semibold">{shortLabel(day.date).slice(0, 6)}</div>
          <div className="text-xs text-muted">{day.slot ? time : 'Rest'}</div>
        </div>
        <div className="flex-1 min-w-0">
          {day.slot ? (
            <>
              <div className={`text-sm truncate ${missed ? 'text-muted' : ''}`}>{day.post?.firstLine ?? theme}</div>
              <div className="text-xs text-muted truncate">{day.post?.firstLine ? theme : day.slot.format === 'image' ? 'Single image' : 'Reel'}</div>
            </>
          ) : (
            <div className="text-sm text-muted">No post</div>
          )}
        </div>
        {day.slot && (
          <div className="flex items-center gap-2">
            {missed ? (
              <Badge>Not posted</Badge>
            ) : status === 'empty' || status === 'idea' ? (
              <>
                {status === 'idea' && <Badge tone="info">Idea</Badge>}
                {day.slot.format === 'reel' && (
                  <Button className="min-h-9 px-3 text-xs" onClick={() => onCreate(day.date)}>Create</Button>
                )}
              </>
            ) : (
              <>
                <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>
                {day.post?.pkg && <Button className="min-h-9 px-3 text-xs" onClick={() => onOpen(day.post!)}>Open</Button>}
              </>
            )}
          </div>
        )}
      </div>
      {day.slot && day.post && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted border-t border-line pt-2">
          <label className="flex items-center gap-2">
            Story
            <select
              value={tier}
              onChange={(e) => upsertPost({ ...day.post!, storyTier: e.target.value as StoryTier })}
              className="rounded-md border border-line bg-ground px-2 py-1 text-xs"
            >
              <option value="minimum">Minimum · reshare</option>
              <option value="normal">Normal · + sticker</option>
              <option value="bonus">Bonus · extra frame</option>
            </select>
          </label>
          {day.slot.sticker && (
            <span>
              {stickerLabel[day.slot.sticker]}: {day.slot.stickerText}
            </span>
          )}
          <label className="flex items-center gap-2 ml-auto min-h-8">
            <input type="checkbox" checked={!!day.post.storyDone} onChange={(e) => upsertPost({ ...day.post!, storyDone: e.target.checked })} />
            Story done
          </label>
        </div>
      )}
    </div>
  );
}
