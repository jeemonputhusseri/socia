import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronLeft, ChevronRight, CircleCheck, Clapperboard, GalleryHorizontal, Image as ImageIcon, LoaderCircle, RefreshCw, Sparkles, X } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../ui';
import { cardTones } from '../ui/Card';
import { upsertPost, type Post, type StoryTier } from '../db';
import type { Settings } from '../settings';
import { addDays, mondayOf, shortLabel, todayIST } from '../dates';
import { buildWeek, weekWarnings, type DayPlan } from '../week';
import { needsYou } from '../needs';
import { clockOf, crowded, draftOn, nextSteps, planDays, stageOf, todayLine, withDrafts, type PlanDay, type Stage, type Step } from '../next';
import { madeOnes } from '../made';
import { useKept } from '../kept';
import { nextAsk, nextRemakes } from '../brief';
import { batchJobs, clearBatch, jobLabel, runBatch, useBatch } from '../batch';
import { PackageView } from '../components/PackageView';
import { PostPage } from '../components/PostPage';
import { leftInCreate, readWorks } from '../createWork';
import { NeedsYou } from '../components/NeedsYou';
import { NextCard } from '../components/NextCard';
import { NumberStrip } from '../components/NumberStrip';
import { ComingUp } from '../components/ComingUp';
import { newReel, ReelDrafts } from '../components/ReelDrafts';
import { untouched } from '../ownDraft';
import { ChooseSheet } from '../components/ChooseSheet';
import { Sheet } from '../components/Sheet';
import { Thumb } from '../components/Thumb';
import { AsPosted } from '../components/AsPosted';
import { PostLook } from '../components/PostLook';
import { loadComments, useComments } from '../comments';
import { unusedIdeas } from '../ideas';
import { checkInstagram, lastChecked, savedTokenWarning, syncStats } from '../stats';
import { useStoryDays } from '../stories';
import { isSet, jobClock } from '../postJob';
import { loadJobs, useJobs } from '../posting';
import { canCallServer } from '../api';
import { loadThumbs } from '../thumbs';
import { allDrafts, loadDrafts } from '../draftStore';
import { usePullToRefresh } from '../usePullToRefresh';
import { PullIndicator } from '../components/PullIndicator';
import { lineOf } from '../screenText';
import { useBack } from '../back';

const statusTone = { empty: 'neutral', idea: 'info', ready: 'good', posted: 'good' } as const;
const statusLabel = { empty: 'Empty', idea: 'Idea', ready: 'Words done', posted: 'Posted' } as const;
const stickerLabel = { poll: 'Poll', addyours: 'Add Yours', question: 'Question box' } as const;
/** A post written by Plan my week (or saved before Check passed): it has a package but isn't Ready yet. */
const isDraft = (p: Post | undefined) => p?.status === 'idea' && !!p.pkg;

type OnCreate = (date: string, what?: 'story' | 'photo') => void;
/** Which of a day's posts Create opens. */
const partOf = (d: DayPlan) => (d.second ? ('photo' as const) : undefined);

interface Props {
  settings: Settings;
  posts: Post[];
  /** The post to open at once (a tapped reminder). */
  first?: string;
  onCreate: OnCreate;
  onComments: () => void;
  onNumbers: () => void;
  onDraft: (id: string) => void;
  /** A post is open: its day goes in the header, with the way back. */
  onHead: (head: { title: string; back: () => void } | null) => void;
}

export function PlanTab({ settings, posts, first, onCreate, onComments, onNumbers, onDraft, onHead }: Props) {
  const today = todayIST();
  const [monday, setMonday] = useState(mondayOf(today));
  const [opened, setOpen] = useState<Post | null>(() => posts.find((p) => p.id === first) ?? null);
  // As it is now, but at the time of its place in the week (week.ts).
  const saved = opened && posts.find((p) => p.id === opened.id && !p.deleted_at);
  const open = saved ? { ...saved, time: saved.status === 'posted' ? saved.time : opened.time } : opened;
  // A post that was saved this moment may reach the list a blink later.
  useEffect(() => {
    if (first && !opened) setOpen(posts.find((p) => p.id === first) ?? null);
  }, [first, opened, posts]);
  const [sheet, setSheet] = useState<string | null>(null); // the day (its key) whose sheet is open
  const [choosing, setChoosing] = useState<string | null>(null); // the day that two posts want
  const [view, setView] = useState<'next' | 'later' | 'weeks'>('next');
  useBack(view !== 'next', () => setView('next'));
  useBack(!!open, () => setOpen(null));
  // A screen opens at its top; back on Plan you are where you were.
  const left = useRef(0);
  const screen = open ? 'post' : view;
  const was = useRef(screen);
  useLayoutEffect(() => {
    if (was.current === screen) return;
    window.scrollTo(0, screen === 'next' ? left.current : 0);
    was.current = screen;
  }, [screen]);
  const leave = () => {
    if (screen === 'next') left.current = window.scrollY;
  };
  const show = (p: Post) => {
    leave();
    setSheet(null);
    // Changes left in Create and never saved: they come first.
    if (p.pkg && p.status !== 'posted' && p.format !== 'story' && leftInCreate(posts, readWorks(today), p)) return onCreate(p.date, p.format === 'reel' ? undefined : 'photo');
    setOpen(p);
  };
  const go = (to: 'later' | 'weeks') => {
    leave();
    setView(to);
  };
  const live = posts.filter((p) => !p.deleted_at);
  const drafts = useLiveQuery(allDrafts, []);
  const jobs = useJobs();
  const clock = useClock();
  const week = useMemo(() => buildWeek(monday, settings, live), [monday, settings, live]);
  const thisWeek = useMemo(() => buildWeek(mondayOf(today), settings, live), [today, settings, live]);
  const tokenLine = savedTokenWarning();
  const warnings = weekWarnings(thisWeek, live);
  const todayPlan = thisWeek.find((d) => d.date === today);
  const waiting = useComments().data?.totals.waiting ?? 0;
  const [skips, setSkips] = useKept<{ day: string; what: string[] }>('skips', { day: '', what: [] });
  // Pull down: fresh comments, and a real check of Instagram (new posts, stories, numbers).
  const { pull, refreshing } = usePullToRefresh(() => Promise.all([loadComments(true), checkInstagram().catch(() => syncStats().catch(() => {})), loadThumbs(true), loadDrafts(true)]));

  // Which posts are set to go out by themselves.
  useEffect(() => {
    if (canCallServer()) void loadJobs().catch(() => {});
  }, []);

  // Once today's post or story time has passed and Instagram hasn't shown it yet, Socia checks
  // Instagram by itself (at most every 10 minutes). Nothing is ticked by hand.
  const storyDays = useStoryDays();
  const storySeenToday = !!storyDays.find((d) => d.date === today)?.frames.length;
  useEffect(() => {
    if (!canCallServer() || !todayPlan?.slot) return;
    const now = clockNow();
    const due = thisWeek.filter((d) => d.date === today && now >= (d.post?.time ?? d.slot?.time ?? '07:00'));
    const postWaiting = due.some((d) => d.post?.status === 'ready' || (d.post?.status === 'posted' && !d.post.igId));
    if (!due.length || (!postWaiting && storySeenToday)) return;
    if (Date.now() - lastChecked() < 10 * 60_000) return;
    void checkInstagram().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit to Plan
  }, [today]);

  const heading = open ? shortLabel(open.date) : null;
  useEffect(() => {
    onHead(heading ? { title: heading, back: () => setOpen(null) } : null);
    return () => onHead(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another post opens
  }, [heading]);

  if (open?.pkg && open.format !== 'story' && open.status !== 'posted')
    return <PostPage key={open.id} post={open} posts={live} settings={settings} onDraft={onDraft} onChangeIdea={() => onCreate(open.date, open.format === 'reel' ? undefined : 'photo')} />;
  if (open) {
    return (
      <div className="flex flex-col gap-3">
        <h2 className="m-0 font-display text-lg">{open.format === 'story' ? 'Story frames' : open.theme}</h2>
        {open.status === 'posted' && open.igId ? (
          // Posted: what actually went out comes first; the plan it came from stays below, folded.
          <>
            <AsPosted post={open} />
            {open.format !== 'story' && (
              <Card>
                <CardHeader title="How it did" />
                <PostLook post={open} posts={live} settings={settings} />
              </Card>
            )}
            {open.pkg && (
              <details className="rounded-2xl border border-line bg-card px-4 py-3">
                <summary className="cursor-pointer text-sm font-medium min-h-8 flex items-center">What Socia wrote for this post</summary>
                <div className="pt-3">
                  <PackageView pkg={open.pkg} caption={open.caption} remake={!!open.remakeOf} />
                </div>
              </details>
            )}
          </>
        ) : open.pkg ? (
          <StoryFrames post={open} onAgain={() => onCreate(open.date, 'story')} />
        ) : (
          <Card>
            <p className="m-0 text-sm text-ink-soft">{lineOf(open) ?? 'No package saved for this post.'}</p>
          </Card>
        )}
      </div>
    );
  }

  const daySheet = (days: PlanDay[]) => {
    const day = days.find((d) => d.key === sheet);
    const two = days.find((d) => d.key === choosing);
    return (
      <>
        {day && <DaySheet day={day} onClose={() => setSheet(null)} onCreate={onCreate} onOpen={show} onDraft={onDraft} onChoose={() => { setSheet(null); setChoosing(day.key); }} />}
        {two && crowded(two) && <ChooseSheet day={two} drafts={drafts ?? []} posts={live} settings={settings} onClose={() => setChoosing(null)} />}
      </>
    );
  };

  if (view === 'weeks') {
    const isThisWeek = monday === mondayOf(today);
    const days = withDrafts(week, drafts ?? []);
    // A day that has its reel draft is not written again.
    const toWrite = days.filter((d) => !draftOn(d));
    return (
      <div className="flex flex-col gap-4">
        <Button variant="quiet" className="self-start px-0 -mb-2" onClick={() => setView('next')}>
          ← Back to Plan
        </Button>
        <div className="flex items-center justify-between">
          <Button variant="quiet" aria-label="Previous week" className="px-2" onClick={() => setMonday(addDays(monday, -7))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </Button>
          <h2 className="m-0 text-sm font-medium">{isThisWeek ? 'This week' : `Week of ${shortLabel(monday)}`}</h2>
          <Button variant="quiet" aria-label="Next week" className="px-2" onClick={() => setMonday(addDays(monday, 7))}>
            <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </div>
        <BatchCard week={toWrite} settings={settings} posts={live} today={today} />
        <div className="flex flex-col gap-2">
          {days.map((d) => (
            <DayRow key={d.key} day={d} isToday={d.date === today} onCreate={onCreate} onOpen={show} onDraft={onDraft} onDetails={() => setSheet(d.key)} />
          ))}
        </div>
        <BatchCard week={toWrite} settings={settings} posts={live} today={today} replan />
        {daySheet(days)}
      </div>
    );
  }

  if (view === 'later')
    return (
      <div className="flex flex-col gap-4">
        <Button variant="quiet" className="self-start px-0 -mb-2" onClick={() => setView('next')}>
          ← Back to Plan
        </Button>
        <NeedsYou settings={settings} posts={live} today={today} thisWeek warnings={warnings} onCreate={onCreate} />
        <ReelDrafts onOpen={onDraft} />
      </div>
    );

  if (!drafts) return null; // read from this phone in a moment; the card would jump
  const known = { jobs, made: madeOnes() };
  const days = planDays(today, settings, live, drafts);
  const now = { ...known, today, clock, days, storySeen: storySeenToday, waiting, skipped: skips.day === today ? skips.what : [] };
  const steps = nextSteps(now);
  const line = todayLine(now);
  const cardDay = steps[0] && steps[0].kind !== 'comments' ? steps[0].day.key : today;
  const later = needsYou({ today, thisWeek: true, settings, posts: live, warnings }).length + drafts.filter((d) => !d.day && !untouched(d)).length;
  const empty = days.filter((d) => stageOf(d, known) === 'write');

  /** Opens the screen where a day's next step is done. */
  const openStage = (day: PlanDay, stage: Stage) => {
    if (stage === 'write') return onCreate(day.date, partOf(day));
    if (day.draft && (stage === 'make' || stage === 'post')) return onDraft(day.draft.id);
    if (day.post) show(day.post);
  };
  const doStep = (step: Step) => {
    if (step.kind === 'comments') return onComments();
    if (step.kind === 'story') return void window.open(step.day.post?.permalink ?? 'https://www.instagram.com/', '_blank', 'noopener');
    openStage(step.day, step.kind);
  };

  return (
    <div className="flex flex-col gap-4">
      <PullIndicator pull={pull} refreshing={refreshing} />
      {tokenLine && <p className="m-0 rounded-xl border border-warn-line bg-warn-ground p-3 text-sm">{tokenLine}</p>}
      <NumberStrip posts={live} settings={settings} today={today} onOpen={onNumbers} />
      {line && (
        <p className={`m-0 px-1 flex items-center gap-2 text-[15px] ${line.good ? 'text-good' : 'text-muted'}`}>
          {line.good && <CircleCheck size={20} className="shrink-0" aria-hidden="true" />}
          <span className="flex-1 min-w-0">{line.text}</span>
          {todayPlan?.post?.igId && (
            <button type="button" className="min-h-8 px-1 -my-1 text-sm font-semibold quiet-link cursor-pointer" onClick={() => show(todayPlan.post!)}>
              See it
            </button>
          )}
        </p>
      )}

      <NextCard
        steps={steps}
        known={known}
        today={today}
        clock={clock}
        story={todayPlan?.slot ? storyLine(todayPlan) : ''}
        onDo={doStep}
        onChoose={(d) => setChoosing(d.key)}
        onSkip={(what) => setSkips((s) => ({ day: today, what: [...(s.day === today ? s.what : []), what] }))}
        onStory={() => setSheet(today)}
      />

      <ComingUp days={days.filter((d) => (d.date > today || d.second) && d.key !== cardDay)} known={known} onDo={openStage} onDetails={setSheet} />

      <BatchCard week={days} settings={settings} posts={live} today={today} empty={empty} />

      <div className={`rounded-2xl border divide-y divide-line ${cardTones.default}`}>
        <Fold label="New reel draft" detail="Your own words, clips and animations" onClick={() => newReel(onDraft)} />
        <Fold label="When you have time" count={later} onClick={() => go('later')} />
        <Fold label="Week by week" detail="Days already posted, and the weeks ahead" onClick={() => { setMonday(mondayOf(today)); go('weeks'); }} />
      </div>
      {daySheet(days)}
    </div>
  );
}

function Fold({ label, detail, count, onClick }: { label: string; detail?: string; count?: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full min-h-13 px-4 py-3 flex items-center gap-3 text-left cursor-pointer">
      <span className="flex-1 min-w-0">
        <span className="block text-[15px]">{label}</span>
        {detail && <span className="block text-[13px] text-muted">{detail}</span>}
      </span>
      {!!count && <span className="text-[15px] text-muted">{count}</span>}
      <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden="true" />
    </button>
  );
}

const clockNow = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

/** The time in India, kept right while Plan is open: the card changes at the post's time and in the evening. */
function useClock(): string {
  const [clock, setClock] = useState(clockNow);
  useEffect(() => {
    const look = () => setClock(clockNow());
    const timer = window.setInterval(look, 30_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return clock;
}

/** What to put up as the day's story, in one line. */
function storyLine(day: DayPlan): string {
  const tier: StoryTier = day.post?.storyTier ?? (day.slot?.sticker ? 'normal' : 'minimum');
  const { sticker, stickerText } = day.slot!;
  if (tier === 'minimum') return `At about ${clockOf(addMinutes(day.post?.time ?? day.slot!.time, 5))}`;
  return `${sticker ? `With the ${stickerLabel[sticker]} sticker: “${stickerText}”` : 'With a Poll or Question sticker'}${tier === 'bonus' ? ', and one extra frame' : ''}`;
}

/**
 * Plan my week, above the week while days are open (and its progress while it writes). Once every day
 * is written, only a quiet Replan button is left, under the week (`replan`). On Plan itself
 * (`empty`: its days with nothing written) it is one plain button, and nothing while only one day is empty.
 */
function BatchCard({ week, settings, posts, today, replan = false, empty }: { week: DayPlan[]; settings: Settings; posts: Post[]; today: string; replan?: boolean; empty?: DayPlan[] }) {
  const batch = useBatch();
  const remakes = nextRemakes(posts, settings).map((r) => r.line);
  const ideas = [...unusedIdeas(settings.ideas)].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((i) => ({ id: i.id, text: [i.text, i.note].filter(Boolean).join(' · ').slice(0, 500) }));
  const jobs = batchJobs(empty ?? week, today, nextAsk(posts, today, settings.askMode), settings.askMode !== 'alternate', remakes, ideas);
  const [withReady, setWithReady] = useState(false);
  const draftJobs = batchJobs(week, today, nextAsk(posts, today, settings.askMode), settings.askMode !== 'alternate', remakes, ideas, 3, true);
  const allJobs = batchJobs(week, today, nextAsk(posts, today, settings.askMode), settings.askMode !== 'alternate', remakes, ideas, 3, 'ready');
  const drafts = draftJobs.length - jobs.length;
  const readyOnes = allJobs.length - draftJobs.length;
  const redoJobs = withReady ? allJobs : draftJobs;
  const rewriting = redoJobs.length - jobs.length;
  // Days Replan leaves alone, so it is clear why one is missing (posted, or Ready unless ticked).
  const kept = week
    .filter((d) => d.date >= today && d.slot && d.post && (d.post.status === 'posted' || (d.post.status === 'ready' && !withReady) || !!d.post.igId))
    .map((d) => `${shortLabel(d.date).slice(0, 6)} (${d.post!.status === 'ready' && !d.post!.igId ? 'Ready' : 'posted'})`);
  const [confirm, setConfirm] = useState(false);
  const inThisWeek = batch.items.length > 0 && week.some((d) => d.date === batch.items[0].job.date);

  if (replan && (inThisWeek || jobs.length > 0)) return null;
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
                {it.error && <span className="block text-xs went-wrong">{it.error}</span>}
              </span>
            </li>
          ))}
        </ul>
        {!batch.running && done > 0 && (
          <p className="m-0 text-xs text-muted">The drafts are on their days. Read each one, change what you like, then save it.</p>
        )}
      </Card>
    );
  }

  if (empty)
    return empty.length > 1 ? (
      <Button disabled={batch.running} onClick={() => void runBatch(jobs, settings, posts)}>
        <Sparkles size={16} aria-hidden="true" />
        {batch.running ? 'Another week is being planned…' : `Write the ${empty.length} empty posts for me`}
      </Button>
    ) : null;

  const confirmBlock = (
    <>
      <p className="m-0 text-sm text-ink-soft">
        {rewriting
          ? `Rewrites ${rewriting} post${rewriting > 1 ? 's' : ''} from today on with fresh lines${jobs.length ? `, and fills ${jobs.length} open slot${jobs.length > 1 ? 's' : ''}` : ''}.`
          : 'Nothing to rewrite yet.'}
        {kept.length ? ` Kept as they are: ${kept.join(', ')}.` : ''}
      </p>
      {readyOnes > 0 && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={withReady} onChange={(e) => setWithReady(e.target.checked)} />
          <span>
            Also rewrite the {readyOnes} Ready post{readyOnes > 1 ? 's' : ''}
            <span className="block text-xs text-muted">Only if you haven't scheduled {readyOnes > 1 ? 'them' : 'it'} in Instagram yet. {readyOnes > 1 ? 'They go' : 'It goes'} back to draft.</span>
          </span>
        </label>
      )}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => { setConfirm(false); setWithReady(false); }}>Cancel</Button>
        <Button variant="primary" className="flex-1" disabled={batch.running || redoJobs.length === 0} onClick={() => { setConfirm(false); setWithReady(false); void runBatch(redoJobs, settings, posts); }}>
          <RefreshCw size={16} aria-hidden="true" />
          Rewrite {redoJobs.length}
        </Button>
      </div>
    </>
  );

  if (jobs.length === 0 && drafts === 0 && readyOnes === 0) return null;
  if (jobs.length === 0) {
    // Everything open is written: offer to write it again (posted stays; Ready only if ticked).
    if (!replan) return null;
    if (!confirm)
      return (
        <Button variant="quiet" className="self-center" disabled={batch.running} onClick={() => setConfirm(true)}>
          <RefreshCw size={16} aria-hidden="true" />
          Replan the week
        </Button>
      );
    return (
      <Card>
        <CardHeader title="Replan the week" />
        {confirmBlock}
      </Card>
    );
  }
  const reels = jobs.filter((j) => j.format === 'reel').length;
  const images = jobs.filter((j) => j.format === 'image').length;
  const carousels = jobs.filter((j) => j.format === 'carousel').length;
  const stories = jobs.filter((j) => j.format === 'story').length;
  const list = [reels && `${reels} reel${reels > 1 ? 's' : ''}`, images && `${images} image${images > 1 ? 's' : ''}`, carousels && `${carousels} carousel${carousels > 1 ? 's' : ''}`, stories && `${stories} story sticker${stories > 1 ? 's' : ''}`].filter(Boolean) as string[];
  const parts = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0];
  return (
    <Card>
      <CardHeader title="Plan my week" />
      <p className="m-0 text-sm text-ink-soft">
        Writes drafts for {parts} in one go. You review each one before it is Ready.
      </p>
      <Button variant="primary" disabled={batch.running} onClick={() => runBatch(jobs, settings, posts)}>
        <Sparkles size={16} aria-hidden="true" />
        {batch.running ? 'Another week is being planned…' : `Write ${jobs.length} draft${jobs.length > 1 ? 's' : ''}`}
      </Button>
      {(drafts > 0 || readyOnes > 0) && !batch.running && (confirm ? confirmBlock : (
        <Button variant="quiet" onClick={() => setConfirm(true)}>
          <RefreshCw size={16} aria-hidden="true" />
          Or replan everything, including what's already written
        </Button>
      ))}
    </Card>
  );
}

/** What to make for a day, at a glance: Reel, Image or Carousel (and whether it is a remake). */
const FORMAT: Record<string, { label: string; Icon: typeof Clapperboard; tone: string }> = {
  reel: { label: 'Reel', Icon: Clapperboard, tone: 'text-socia border-socia/40' },
  image: { label: 'Image', Icon: ImageIcon, tone: 'text-info border-info/40' },
  carousel: { label: 'Carousel', Icon: GalleryHorizontal, tone: 'text-arth border-arth/40' },
  story: { label: 'Story', Icon: Sparkles, tone: 'text-muted border-line' },
};

function FormatTag({ format, remake }: { format: string; remake?: boolean }) {
  const f = FORMAT[format] ?? FORMAT.reel;
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-px text-[11px] font-medium mb-0.5 ${f.tone}`}>
      <f.Icon size={12} aria-hidden="true" />
      {remake && format === 'reel' ? 'Reel · remake' : f.label}
    </span>
  );
}

/** Makes (or updates) the day's post row, which also holds the story choices. */
function saveDay(day: DayPlan, patch: Partial<Post>) {
  const slot = day.slot!;
  const base = day.post ?? { id: `day-${day.date}`, date: day.date, time: slot.time, format: slot.format, theme: slot.theme, status: 'empty' as const };
  void upsertPost({ ...base, ...patch });
}

/** What a day needs, shared by the compact row and its sheet. */
function dayState(day: DayPlan) {
  const status = day.post?.status ?? 'empty';
  const past = day.date < todayIST();
  const missed = past && (status === 'empty' || status === 'idea');
  // Saved as Ready (or once marked posted by hand) but no pull found it on Instagram: posted with a
  // changed line, or not posted. Only Instagram makes a day Posted.
  const unseen = past && (status === 'ready' || (status === 'posted' && !day.post?.igId));
  return { status, past, missed, unseen };
}

/** The one action that fits the day, as a button (or a status chip when there is nothing to do). */
function DayAction({ day, isToday, onCreate, onOpen, onDraft, compact }: { day: PlanDay; isToday: boolean; onCreate: OnCreate; onOpen: (p: Post) => void; onDraft: (id: string) => void; compact?: boolean }) {
  const { status, missed, unseen } = dayState(day);
  const size = compact ? 'min-h-9 px-3 text-xs' : 'flex-1';
  const reel = draftOn(day);
  if (reel)
    return (
      <Button variant={isToday || !compact ? 'primary' : 'ghost'} className={size} onClick={() => onDraft(reel.id)}>
        Open reel
      </Button>
    );
  // A day that has passed keeps what was written for it: the reel or photo can still be made from it.
  if ((missed || unseen) && day.post?.pkg && !(compact && unseen))
    return (
      <Button variant={compact ? 'ghost' : 'primary'} className={size} onClick={() => onOpen(day.post!)}>
        Open it
      </Button>
    );
  if (missed) return <Badge>Not posted</Badge>;
  if (unseen) return <Badge tone="warn">{compact ? 'Not seen' : 'Not seen on Instagram'}</Badge>;
  if (isDraft(day.post))
    return (
      <Button variant={isToday || !compact ? 'primary' : 'ghost'} className={size} onClick={() => onOpen(day.post!)}>
        Read it
      </Button>
    );
  if (status === 'empty' || status === 'idea')
    return (
      <Button variant={isToday || !compact ? 'primary' : 'ghost'} className={size} onClick={() => onCreate(day.date, partOf(day))}>
        Write
      </Button>
    );
  if (!compact && status === 'posted' && day.post?.igId)
    return (
      <Button className={size} onClick={() => onOpen(day.post!)}>
        See the post
      </Button>
    );
  if (!compact && day.post?.pkg)
    return (
      <Button variant="primary" className={size} onClick={() => onOpen(day.post!)}>
        Open it
      </Button>
    );
  return <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>;
}

/**
 * One compact line per day: picture or format, the line, and the one thing to do. Tap the day for
 * its sheet (the story steps, notes and every action).
 */
function DayRow({ day, isToday, onCreate, onOpen, onDraft, onDetails }: { day: PlanDay; isToday: boolean; onCreate: OnCreate; onOpen: (p: Post) => void; onDraft: (id: string) => void; onDetails: () => void }) {
  const { status, past, missed, unseen } = dayState(day);
  const storyDone = !!useStoryDays().find((d) => d.date === day.date)?.frames.length;
  const job = useJobs().find((j) => j.id === day.post?.id);
  const time = day.post?.time ?? day.slot?.time ?? '07:00';
  const theme = day.post?.theme ?? day.slot?.theme;
  const reel = draftOn(day);
  if (!day.slot && !reel && (!day.post || status === 'empty')) {
    // Rest days recede: no card, just a quiet line.
    return (
      <div className="rounded-2xl border border-dashed border-line px-3 py-2 flex items-center gap-3 text-muted">
        <div className="w-14 shrink-0 text-sm font-medium">{shortLabel(day.date).slice(0, 6)}</div>
        <div className="text-xs">Rest · one calm story frame, or nothing</div>
      </div>
    );
  }
  // The coloured edge says what the day needs: amber to write (or check), blue a draft to review, green ready or posted.
  const stripe = missed ? 'bg-line-strong' : unseen ? 'bg-warn' : reel || isDraft(day.post) ? 'bg-info' : status === 'empty' || status === 'idea' ? 'bg-warn' : 'bg-good';
  const format = reel ? 'reel' : (day.post?.format ?? day.slot!.format);
  return (
    <div className={`relative overflow-hidden rounded-2xl border flex items-center gap-2 pr-2 ${isToday ? cardTones.hero : cardTones.default} ${past && !isToday && !unseen ? 'opacity-75' : ''}`}>
      <span className={`absolute left-0 inset-y-0 w-1 ${stripe}`} aria-hidden="true" />
      <button type="button" onClick={onDetails} className="flex-1 min-w-0 flex items-center gap-3 py-2.5 pl-4 text-left" aria-label={`${shortLabel(day.date)}: details`}>
        <div className="w-11 shrink-0">
          <div className="text-sm font-semibold leading-tight">{shortLabel(day.date).slice(0, 3)}</div>
          <div className="text-xs text-muted leading-tight">{shortLabel(day.date).slice(4, 6)}</div>
        </div>
        <Thumb igId={day.post?.igId} format={format} size={36} />
        <div className="flex-1 min-w-0">
          <div className={`text-sm truncate ${missed ? 'text-muted' : ''}`}>{reel?.title ?? lineOf(day.post) ?? theme}</div>
          <div className="text-[11px] text-muted truncate">
            {isToday ? 'Today · ' : ''}
            {job && isSet(job) ? `Goes out at ${jobClock(job)}` : time} · {format === 'reel' && !reel && day.post?.remakeOf ? 'Reel · remake' : (FORMAT[format]?.label ?? format)}
            {crowded(day) && !past ? ' · two for this day' : day.slot ? (storyDone && !day.second ? ' · story ✓' : '') : ' · extra'}
          </div>
        </div>
      </button>
      <DayAction day={day} isToday={isToday} onCreate={onCreate} onOpen={onOpen} onDraft={onDraft} compact />
    </div>
  );
}

/** A day's details, in a sheet from the bottom: the line, notes, the story steps and its actions. */
function DaySheet({ day, onClose, onCreate, onOpen, onDraft, onChoose }: { day: PlanDay; onChoose: () => void; onClose: () => void; onCreate: OnCreate; onOpen: (p: Post) => void; onDraft: (id: string) => void }) {
  const { unseen } = dayState(day);
  const isToday = day.date === todayIST();
  const reel = draftOn(day);
  const format = reel ? 'reel' : (day.post?.format ?? day.slot?.format ?? 'reel');
  return (
    <Sheet label={shortLabel(day.date)} onClose={onClose}>
      <div className="flex items-start gap-3">
        <Thumb igId={day.post?.igId} format={format} size={64} />
        <div className="flex-1 min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            {isToday ? 'Today · ' : ''}
            {shortLabel(day.date)} · {day.post?.time ?? day.slot?.time ?? '07:00'}
          </div>
          <div className="font-display text-[15px] font-semibold leading-snug break-words">{reel?.title ?? lineOf(day.post) ?? day.post?.theme ?? day.slot?.theme}</div>
          <div className="mt-1">
            <FormatTag format={format} remake={!reel && !!day.post?.remakeOf} />
          </div>
        </div>
        <Button variant="quiet" aria-label="Close" className="px-2" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </Button>
      </div>
      {!reel && day.slot && isDraft(day.post) && day.post!.format !== day.slot.format && (
        <p className="m-0 text-xs text-info">
          A {day.slot.format} is planned here. Plan my week rewrites this {day.post!.format} draft as a {day.slot.format}.
        </p>
      )}
      {unseen && <p className="m-0 text-xs text-warn">Not seen on Instagram yet. If you posted it, Socia links it on the next check (pull down on Plan to check now), even if you changed the line there.</p>}
      <div className="flex gap-2">
        <DayAction day={day} isToday={isToday} onCreate={onCreate} onOpen={onOpen} onDraft={onDraft} />
      </div>
      {crowded(day) && !dayState(day).past && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="min-w-0">Another post waits for this day too.</span>
          <Button variant="quiet" className="shrink-0 px-2" onClick={onChoose}>
            Choose
          </Button>
        </div>
      )}
      {day.slot && !day.second && (
        <Card>
          <StoryStrip day={day} onCreate={onCreate} onOpen={onOpen} />
        </Card>
      )}
    </Sheet>
  );
}

const TIERS: { value: StoryTier; label: string }[] = [
  { value: 'minimum', label: 'Just reshare' },
  { value: 'normal', label: 'Reshare + sticker' },
  { value: 'bonus', label: 'Reshare + sticker + extra frame' },
];

/** Story frames, to read, change and copy. */
function StoryFrames({ post, onAgain }: { post: Post; onAgain: () => void }) {
  const [editing, setEditing] = useState(false);
  const [pkg, setPkg] = useState(post.pkg!);
  return (
    <>
      <PackageView pkg={pkg} editing={editing} onEdit={(next) => { setPkg(next); void upsertPost({ ...post, pkg: next }); }} />
      <div className="flex gap-2">
        <Button className="flex-1" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Change the texts'}</Button>
        <Button className="flex-1" onClick={onAgain}>Write them again</Button>
      </div>
    </>
  );
}

/** The day's story in plain words: what to put up at 7:05, a size to pick, and a tick when it's done. */
function StoryStrip({ day, onCreate, onOpen }: { day: DayPlan; onCreate: OnCreate; onOpen: (p: Post) => void }) {
  const slot = day.slot!;
  const tier: StoryTier = day.post?.storyTier ?? (slot.sticker ? 'normal' : 'minimum');
  const what = day.post?.format === 'image' || slot.format === 'image' ? 'image' : day.post?.format === 'carousel' ? 'carousel' : 'reel';
  const sticker = slot.sticker ? `${stickerLabel[slot.sticker]} sticker: “${slot.stickerText}”` : 'a Poll or Question sticker';
  const steps = [`reshare the ${what} at about ${addMinutes(day.post?.time ?? slot.time, 5)}`];
  if (tier !== 'minimum') steps.push(`add the ${sticker}`);
  if (tier === 'bonus') steps.push('add one extra frame (a quote or a calm picture)');
  // Answers to an Add Yours sticker are free content, and resharing them makes people feel seen.
  if (tier !== 'minimum' && slot.sticker === 'addyours') steps.push('in the evening, reshare 2 or 3 of the answers you got');

  /** The day's post row holds the story choices; make an empty one if nothing is written yet. */
  const save = (patch: Partial<Post>) => saveDay(day, patch);
  // Done only when Instagram shows a story that day (from the pulls at 6am, 2pm and 11pm, or Check now).
  const seen = useStoryDays().find((d) => d.date === day.date);

  return (
    <div className="flex flex-col gap-2 text-xs">
      <p className={`m-0 leading-snug ${seen ? 'text-muted line-through' : 'text-ink-soft'}`}>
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
        <span className={`ml-auto min-h-8 inline-flex items-center gap-1 ${seen ? 'text-good' : 'text-muted'}`}>
          {seen ? `✓ On Instagram · ${seen.frames.length} frame${seen.frames.length > 1 ? 's' : ''}` : 'Not seen on Instagram yet'}
        </span>
      </div>
    </div>
  );
}

const addMinutes = (hhmm: string, mins: number) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + mins;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
