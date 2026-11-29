import { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clapperboard, GalleryHorizontal, Image as ImageIcon, LoaderCircle, MessageCircle, Sparkles, TriangleAlert, X } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../ui';
import { cardTones } from '../ui/Card';
import { upsertPost, type Post, type StoryTier } from '../db';
import type { Settings } from '../settings';
import { addDays, mondayOf, shortLabel, todayIST } from '../dates';
import { buildWeek, weekWarnings, type DayPlan } from '../week';
import { nextAsk, nextRemakes, planSlot } from '../brief';
import { nextFestival } from '../festivals';
import { batchJobs, clearBatch, jobLabel, runBatch, useBatch } from '../batch';
import { PackageView } from '../components/PackageView';
import { ReviewCard } from '../components/ReviewCard';
import { reviewDue } from '../review';
import { useComments } from '../comments';

const statusTone = { empty: 'neutral', idea: 'info', ready: 'good', posted: 'good' } as const;
const statusLabel = { empty: 'Empty', idea: 'Idea', ready: 'Ready', posted: 'Posted' } as const;
const stickerLabel = { poll: 'Poll', addyours: 'Add Yours', question: 'Question box' } as const;
/** A post written by Plan my week (or saved before Check passed): it has a package but isn't Ready yet. */
const isDraft = (p: Post | undefined) => p?.status === 'idea' && !!p.pkg;

type OnCreate = (date: string, format?: 'story') => void;

export function PlanTab({ settings, posts, onCreate, onComments }: { settings: Settings; posts: Post[]; onCreate: OnCreate; onComments: () => void }) {
  const today = todayIST();
  const dueReview = reviewDue(today, settings);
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

      {isThisWeek && <CommentsCard onOpen={onComments} />}

      {isThisWeek && dueReview && <ReviewCard posts={live} settings={settings} end={dueReview} scheduled />}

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

      <BatchCard week={week} settings={settings} posts={live} today={today} />

      <FestivalCard today={today} posts={live} settings={settings} onCreate={onCreate} />

      {warnings.length > 0 && (
        <div className="rounded-2xl border border-warn-line bg-warn-ground p-3 flex flex-col gap-1.5">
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

function BatchCard({ week, settings, posts, today }: { week: DayPlan[]; settings: Settings; posts: Post[]; today: string }) {
  const batch = useBatch();
  const remakes = nextRemakes(posts, settings).map((r) => r.line);
  const jobs = batchJobs(week, today, nextAsk(posts, today, settings.askMode), settings.askMode !== 'alternate', remakes);
  const inThisWeek = batch.items.length > 0 && week.some((d) => d.date === batch.items[0].job.date);

  if (inThisWeek) {
    const done = batch.items.filter((i) => i.status === 'done').length;
    const failed = batch.items.filter((i) => i.status === 'failed').length;
    return (
      <Card tone="info">
        <CardHeader
          title={batch.running ? `Planning the week · ${done} of ${batch.items.length}` : `Week planned · ${done} written${failed ? `, ${failed} failed` : ''}`}
          right={
            !batch.running && (
              <Button variant="quiet" aria-label="Dismiss" className="px-2" onClick={clearBatch}>
                <X size={18} aria-hidden="true" />
              </Button>
            )
          }
        />
        <ul className="m-0 p-0 list-none flex flex-col gap-1.5" aria-live="polite">
          {batch.items.map((it) => (
            <li key={`${it.job.date}-${it.job.format}`} className="flex items-start gap-2 text-[13px]">
              {it.status === 'done' ? (
                <Check size={16} className="text-good mt-0.5 shrink-0" aria-label="Done" />
              ) : it.status === 'writing' ? (
                <LoaderCircle size={16} className="text-accent mt-0.5 shrink-0 animate-spin" aria-label="Writing" />
              ) : it.status === 'failed' ? (
                <X size={16} className="text-bad mt-0.5 shrink-0" aria-label="Failed" />
              ) : (
                <span className="w-4 h-4 mt-0.5 shrink-0 rounded-full border border-line" aria-label="Waiting" />
              )}
              <span className="flex-1 min-w-0">
                {jobLabel(it.job)}
                {it.error && <span className="block text-xs text-bad">{it.error}</span>}
              </span>
            </li>
          ))}
        </ul>
        {!batch.running && done > 0 && (
          <p className="m-0 text-xs text-muted">Drafts are in the week below. Tap Review on each to check and edit it, then save it as Ready.</p>
        )}
      </Card>
    );
  }

  if (jobs.length === 0) return null;
  const reels = jobs.filter((j) => j.format === 'reel').length;
  const images = jobs.filter((j) => j.format === 'image').length;
  const stories = jobs.filter((j) => j.format === 'story').length;
  const list = [reels && `${reels} reel${reels > 1 ? 's' : ''}`, images && `${images} image${images > 1 ? 's' : ''}`, stories && `${stories} story sticker${stories > 1 ? 's' : ''}`].filter(Boolean) as string[];
  const parts = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0];
  return (
    <Card>
      <CardHeader title="Plan my week" />
      <p className="m-0 text-sm text-ink-soft">
        Writes drafts for {parts} in one go, each in your voice and different from the others. You review each one before it is Ready.
      </p>
      <Button variant="primary" disabled={batch.running} onClick={() => runBatch(jobs, settings, posts)}>
        <Sparkles size={16} aria-hidden="true" />
        {batch.running ? 'Another week is being planned…' : `Write ${jobs.length} draft${jobs.length > 1 ? 's' : ''}`}
      </Button>
    </Card>
  );
}

/** Comments at a glance: how many wait for a reply, all caught up, or what is stopping it. */
function CommentsCard({ onOpen }: { onOpen: () => void }) {
  const { data, error, loading } = useComments();
  if (!data && !error) return null; // not signed in, or still loading the first time
  const n = data?.totals.waiting ?? 0;
  const problem = error || (data && !data.ok);
  const [line, sub, strong] = problem
    ? data?.problem === 'needs-permission'
      ? ['Comments need one Instagram permission', 'Tap to see how to turn it on', false]
      : ["Couldn't read comments", data?.message ?? error, false]
    : n
      ? [`${n} comment${n > 1 ? 's' : ''} waiting for a reply`, 'Tap to read them and send replies', true]
      : ['Comments · all caught up', loading ? 'Checking…' : 'No one is waiting for a reply', false];
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`text-left rounded-2xl border p-3 flex items-center gap-3 ${strong ? cardTones.hero : problem ? cardTones.warn : cardTones.quiet}`}
    >
      <MessageCircle size={18} className={`shrink-0 ${strong ? 'text-socia' : problem ? 'text-warn' : 'text-muted'}`} aria-hidden="true" />
      <span className="flex-1 min-w-0">
        <span className={`block text-sm ${strong ? 'font-semibold' : ''}`}>{line}</span>
        <span className="block text-xs text-muted truncate">{sub}</span>
      </span>
      <ChevronRight size={18} className="text-muted shrink-0" aria-hidden="true" />
    </button>
  );
}

/** What to make for a day, at a glance: Reel, Image or Carousel (and Trial reel for remakes). */
const FORMAT: Record<string, { label: string; Icon: typeof Clapperboard; tone: string }> = {
  reel: { label: 'Reel', Icon: Clapperboard, tone: 'text-socia border-socia/40' },
  image: { label: 'Image', Icon: ImageIcon, tone: 'text-info border-info/40' },
  carousel: { label: 'Carousel', Icon: GalleryHorizontal, tone: 'text-arth border-arth/40' },
  story: { label: 'Story', Icon: Sparkles, tone: 'text-muted border-line' },
};

function FormatTag({ format, trial }: { format: string; trial?: boolean }) {
  const f = FORMAT[format] ?? FORMAT.reel;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-px text-[11px] font-medium mb-0.5 ${f.tone}`}>
      <f.Icon size={12} aria-hidden="true" />
      {trial && format === 'reel' ? 'Trial reel' : f.label}
    </span>
  );
}

/** The next festival within 3 weeks, from the playbook: festival greetings get forwarded. */
function FestivalCard({ today, posts, settings, onCreate }: { today: string; posts: Post[]; settings: Settings; onCreate: OnCreate }) {
  const fest = nextFestival(today, 21);
  if (!fest) return null;
  const post = posts.find((p) => p.date === fest.date && p.format !== 'story');
  const restDay = !planSlot(fest.date, settings);
  const when = fest.inDays === 0 ? 'today' : fest.inDays === 1 ? 'tomorrow' : `in ${fest.inDays} days`;
  return (
    <Card tone="info">
      <CardHeader eyebrow="Festival" title={`${fest.name} · ${shortLabel(fest.date)}`} right={<Badge tone="info">{when}</Badge>} />
      <p className="m-0 text-sm text-ink-soft">
        Festival greetings get forwarded to family and friends.
        {restDay ? ' It falls on a rest day: post one anyway.' : ' That day\'s post becomes the greeting.'}
        {fest.approx ? ' The date can move by a day; check it closer to the time.' : ''}
      </p>
      {post && post.status !== 'empty' ? (
        <p className="m-0 text-xs text-muted">Planned: {post.firstLine ?? post.theme}</p>
      ) : (
        <Button className="self-start" onClick={() => onCreate(fest.date)}>
          Write the {fest.name} post
        </Button>
      )}
    </Card>
  );
}

function TodayCard({ day, onCreate, onOpen }: { day: DayPlan; onCreate: OnCreate; onOpen: (p: Post) => void }) {
  if (!day.slot) {
    return (
      <Card tone="quiet">
        <CardHeader eyebrow="Today" title="Rest day" />
        <p className="m-0 text-sm text-muted">No post today. A story reshare or nothing at all is fine.</p>
      </Card>
    );
  }
  const status = day.post?.status ?? 'empty';
  const format = FORMAT[day.post?.format ?? day.slot.format]?.label ?? 'Post';
  const [badge, tone] = isDraft(day.post)
    ? (['Draft to review', 'info'] as const)
    : status === 'empty' || status === 'idea'
      ? (['To write', 'warn'] as const)
      : status === 'ready'
        ? (['Ready', 'good'] as const)
        : (['Posted', 'good'] as const);
  return (
    <Card tone={status === 'posted' ? 'good' : 'hero'}>
      <CardHeader eyebrow={`Today · ${day.post?.time ?? day.slot.time} · ${format}`} title={day.post?.firstLine ?? day.slot.theme} right={<Badge tone={tone}>{badge}</Badge>} />
      {status !== 'posted' && (
        <div className="flex gap-2">
          {status === 'empty' || status === 'idea' ? (
            <Button variant="primary" className="flex-1" onClick={() => onCreate(day.date)}>
              {isDraft(day.post) ? "Review today's draft" : "Write today's post"}
            </Button>
          ) : (
            <>
              {day.post?.pkg && <Button className="flex-1 bg-card" onClick={() => onOpen(day.post!)}>Open package</Button>}
              <Button variant="primary" className="flex-1" onClick={() => upsertPost({ ...day.post!, status: 'posted' })}>
                Mark posted
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function DayRow({ day, isToday, onCreate, onOpen }: { day: DayPlan; isToday: boolean; onCreate: OnCreate; onOpen: (p: Post) => void }) {
  const status = day.post?.status ?? 'empty';
  const past = day.date < todayIST();
  const missed = past && (status === 'empty' || status === 'idea');
  // Saved as Ready but the morning pull never found it on Instagram: posted with a changed line, or not posted.
  const unseen = past && status === 'ready';
  const time = day.post?.time ?? day.slot?.time;
  const theme = day.post?.theme ?? day.slot?.theme;
  if (!day.slot && (!day.post || status === 'empty')) {
    // Rest days recede: no card, just a quiet line.
    return (
      <div className="rounded-2xl border border-dashed border-line px-3 py-2 flex items-center gap-3 text-muted">
        <div className="w-20 shrink-0 text-sm font-medium">{shortLabel(day.date).slice(0, 6)}</div>
        <div className="text-xs">Rest · story: one calm frame, or nothing</div>
      </div>
    );
  }
  // The coloured edge says what the day needs: amber to write (or check), blue a draft to review, green ready or posted.
  const stripe = missed ? 'bg-line-strong' : unseen ? 'bg-warn' : isDraft(day.post) ? 'bg-info' : status === 'empty' || status === 'idea' ? 'bg-warn' : 'bg-good';
  return (
    <div className={`relative overflow-hidden rounded-2xl border p-3 pl-4 flex flex-col gap-2 ${isToday ? cardTones.hero : cardTones.default} ${past && !isToday && !unseen ? 'opacity-75' : ''}`}>
      <span className={`absolute left-0 inset-y-0 w-1 ${stripe}`} aria-hidden="true" />
      <div className="flex items-center gap-3">
        <div className="w-20 shrink-0">
          <div className="text-sm font-semibold">{shortLabel(day.date).slice(0, 6)}</div>
          {isToday && <div className="text-[11px] font-semibold uppercase tracking-wider text-accent">Today</div>}
          <div className="text-xs text-muted">{time}{day.slot ? '' : ' · extra'}</div>
        </div>
        <div className="flex-1 min-w-0">
          <FormatTag format={day.post?.format ?? day.slot!.format} trial={!!day.post?.remakeOf} />
          <div className={`text-sm truncate ${missed ? 'text-muted' : ''}`}>{day.post?.firstLine ?? theme}</div>
          {day.post?.firstLine && <div className="text-xs text-muted truncate">{theme}</div>}
        </div>
        <div className="flex items-center gap-2">
          {missed ? (
            <Badge>Not posted</Badge>
          ) : unseen ? (
            <Button className="min-h-9 px-3 text-xs" onClick={() => upsertPost({ ...day.post!, status: 'posted' })}>
              Mark posted
            </Button>
          ) : isDraft(day.post) ? (
            <>
              <Badge tone="info">Draft</Badge>
              <Button className="min-h-9 px-3 text-xs" onClick={() => onCreate(day.date)}>Review</Button>
            </>
          ) : status === 'empty' || status === 'idea' ? (
            <>
              {status === 'idea' && <Badge tone="info">Idea</Badge>}
              <Button variant={isToday ? 'primary' : 'ghost'} className="min-h-9 px-3 text-xs" onClick={() => onCreate(day.date)}>
                Write
              </Button>
            </>
          ) : (
            <>
              <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>
              {day.post?.pkg && <Button className="min-h-9 px-3 text-xs" onClick={() => onOpen(day.post!)}>Open</Button>}
            </>
          )}
        </div>
      </div>
      {unseen && (
        <p className="m-0 text-xs text-warn">Not seen on Instagram yet. If you posted it, tap Mark posted; if you changed the line there, Socia links it on the next pull.</p>
      )}
      {day.slot && <StoryStrip day={day} onCreate={onCreate} onOpen={onOpen} />}
    </div>
  );
}

const TIERS: { value: StoryTier; label: string }[] = [
  { value: 'minimum', label: 'Just reshare' },
  { value: 'normal', label: 'Reshare + sticker' },
  { value: 'bonus', label: 'Reshare + sticker + extra frame' },
];

/** The day's story in plain words: what to put up at 7:05, a size to pick, and a tick when it's done. */
function StoryStrip({ day, onCreate, onOpen }: { day: DayPlan; onCreate: OnCreate; onOpen: (p: Post) => void }) {
  const slot = day.slot!;
  const tier: StoryTier = day.post?.storyTier ?? (slot.sticker ? 'normal' : 'minimum');
  const what = day.post?.format === 'image' || slot.format === 'image' ? 'image' : day.post?.format === 'carousel' ? 'carousel' : 'reel';
  const sticker = slot.sticker ? `${stickerLabel[slot.sticker]} sticker: “${slot.stickerText}”` : 'a Poll or Question sticker';
  const steps = [`reshare the ${what} at about ${addMinutes(day.post?.time ?? slot.time, 5)}`];
  if (tier !== 'minimum') steps.push(`add the ${sticker}`);
  if (tier === 'bonus') steps.push('add one extra frame (a quote or a calm picture)');

  /** The day's post row holds the story choices; make an empty one if nothing is written yet. */
  function save(patch: Partial<Post>) {
    const base = day.post ?? { id: `day-${day.date}`, date: day.date, time: slot.time, format: slot.format, theme: slot.theme, status: 'empty' as const };
    void upsertPost({ ...base, ...patch });
  }

  return (
    <div className="flex flex-col gap-2 text-xs border-t border-line pt-2">
      <p className={`m-0 leading-snug ${day.post?.storyDone ? 'text-muted line-through' : 'text-ink-soft'}`}>
        <span className="font-semibold text-ink">Story: </span>
        {steps.join(', then ')}.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`tier-${day.date}`}>
          How much story for {day.date}
        </label>
        <select
          id={`tier-${day.date}`}
          value={tier}
          onChange={(e) => save({ storyTier: e.target.value as StoryTier })}
          className="rounded-md border border-line bg-ground px-2 py-1 text-xs text-ink-soft"
        >
          {TIERS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        {tier === 'bonus' &&
          (day.story?.pkg ? (
            <Button className="min-h-8 px-3 text-xs" onClick={() => onOpen(day.story!)}>
              Frames
            </Button>
          ) : (
            <Button className="min-h-8 px-3 text-xs" onClick={() => onCreate(day.date, 'story')}>
              Write frames
            </Button>
          ))}
        {tier !== 'bonus' && day.story?.pkg && (
          <Button className="min-h-8 px-3 text-xs" onClick={() => onOpen(day.story!)}>
            Frames
          </Button>
        )}
        <label className="flex items-center gap-2 ml-auto min-h-8 text-muted">
          <input type="checkbox" checked={!!day.post?.storyDone} onChange={(e) => save({ storyDone: e.target.checked })} />
          Story done
        </label>
      </div>
    </div>
  );
}

const addMinutes = (hhmm: string, mins: number) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + mins;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
