import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Circle, CircleCheck, Clapperboard, GalleryHorizontal, Image as ImageIcon, LoaderCircle, RefreshCw, Sparkles, TriangleAlert, X } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../ui';
import { cardTones } from '../ui/Card';
import { upsertPost, type Post, type StoryTier } from '../db';
import type { Settings } from '../settings';
import { addDays, mondayOf, shortLabel, todayIST } from '../dates';
import { buildWeek, weekWarnings, type DayPlan } from '../week';
import { buildRequest, nextAsk, nextRemakes, planSlot } from '../brief';
import { nextFestival } from '../festivals';
import { batchJobs, clearBatch, jobLabel, runBatch, useBatch } from '../batch';
import { PackageView } from '../components/PackageView';
import { ReviewCard } from '../components/ReviewCard';
import { recapDue, reviewDue } from '../review';
import { RecapCard } from '../components/RecapCard';
import { ProfileSetupCard } from '../components/ProfileSetupCard';
import { TodoCard } from '../components/TodoCard';
import { AccountCheckCard } from '../components/AccountCheckCard';
import { Thumb } from '../components/Thumb';
import { AsPosted } from '../components/AsPosted';
import { PostedReviewCard } from '../components/PostedReviewCard';
import { toast } from '../toast';
import { loadComments, useComments } from '../comments';
import { unusedIdeas } from '../ideas';
import { checkInstagram, lastChecked, syncStats, usualSharesPer100, usualViews } from '../stats';
import { useStoryDays } from '../stories';
import { canCallServer } from '../api';
import { loadThumbs } from '../thumbs';
import { usePullToRefresh } from '../usePullToRefresh';
import { PullIndicator } from '../components/PullIndicator';
import { lineOf } from '../screenText';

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
  const [sheet, setSheet] = useState<string | null>(null); // the day whose sheet is open
  const live = posts.filter((p) => !p.deleted_at);
  const week = useMemo(() => buildWeek(monday, settings, live), [monday, settings, live]);
  const warnings = weekWarnings(week, live);
  const todayPlan = week.find((d) => d.date === today);
  const isThisWeek = monday === mondayOf(today);
  // Pull down: fresh comments, and a real check of Instagram (new posts, stories, numbers).
  const { pull, refreshing } = usePullToRefresh(() => Promise.all([loadComments(true), checkInstagram().catch(() => syncStats().catch(() => {})), loadThumbs(true)]));

  // Once today's post or story time has passed and Instagram hasn't shown it yet, Socia checks
  // Instagram by itself (at most every 10 minutes). Nothing is ticked by hand.
  const storySeenToday = !!useStoryDays().find((d) => d.date === today)?.frames.length;
  useEffect(() => {
    if (!canCallServer() || !todayPlan?.slot) return;
    const time = todayPlan.post?.time ?? todayPlan.slot.time;
    const now = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
    const postWaiting = todayPlan.post?.status === 'ready' || (todayPlan.post?.status === 'posted' && !todayPlan.post.igId);
    if (now < time || (!postWaiting && storySeenToday)) return;
    if (Date.now() - lastChecked() < 10 * 60_000) return;
    void checkInstagram().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit to Plan
  }, [today]);

  if (open) {
    return (
      <div className="flex flex-col gap-3">
        <Button variant="quiet" className="self-start px-0" onClick={() => setOpen(null)}>
          ← Back to the week
        </Button>
        <h2 className="m-0 font-display text-lg">{shortLabel(open.date)} · {open.theme}</h2>
        {open.status === 'posted' && open.igId ? (
          // Posted: what actually went out comes first; the plan it came from stays below, folded.
          <>
            <AsPosted post={open} />
            {open.format !== 'story' && (
              <PostedReviewCard
                build={() => ({
                  request: buildRequest({ format: open.format, date: open.date, settings, posts: live, ask: open.ask === 'save' ? 'save' : 'send' }),
                  mediaId: open.igId!,
                  usual: { views: usualViews(live, open.date), sharesPer100: usualSharesPer100(live, open.date) },
                })}
              />
            )}
            {open.pkg && (
              <details className="rounded-2xl border border-line bg-card px-4 py-3">
                <summary className="cursor-pointer text-sm font-medium min-h-8 flex items-center">Socia’s package for this post</summary>
                <div className="pt-3">
                  <PackageView pkg={open.pkg} caption={open.caption} remake={!!open.remakeOf} />
                </div>
              </details>
            )}
          </>
        ) : open.pkg ? (
          <PackageView pkg={open.pkg} caption={open.caption} remake={!!open.remakeOf} />
        ) : (
          <Card>
            <p className="m-0 text-sm text-ink-soft">{lineOf(open) ?? 'No package saved for this post.'}</p>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PullIndicator pull={pull} refreshing={refreshing} />
      {isThisWeek && todayPlan && <TodayCard day={todayPlan} onCreate={onCreate} onOpen={setOpen} onComments={onComments} />}

      {isThisWeek && <TodoCard settings={settings} today={today} />}

      {isThisWeek && dueReview && <ReviewCard posts={live} settings={settings} end={dueReview} scheduled />}

      {isThisWeek && !dueReview && recapDue(today) && <RecapCard posts={live} settings={settings} end={recapDue(today)!} />}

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

      {isThisWeek && <ProfileSetupCard posts={live} settings={settings} />}

      {isThisWeek && <AccountCheckCard settings={settings} today={today} />}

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
          <DayRow key={d.date} day={d} isToday={d.date === today} onCreate={onCreate} onOpen={setOpen} onDetails={() => setSheet(d.date)} />
        ))}
      </div>
      {sheet && week.find((d) => d.date === sheet) && (
        <DaySheet day={week.find((d) => d.date === sheet)!} onClose={() => setSheet(null)} onCreate={onCreate} onOpen={(p) => { setSheet(null); setOpen(p); }} />
      )}
    </div>
  );
}

function BatchCard({ week, settings, posts, today }: { week: DayPlan[]; settings: Settings; posts: Post[]; today: string }) {
  const batch = useBatch();
  const remakes = nextRemakes(posts, settings).map((r) => r.line);
  const ideas = [...unusedIdeas(settings.ideas)].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((i) => ({ id: i.id, text: [i.text, i.note].filter(Boolean).join(' · ').slice(0, 500) }));
  const jobs = batchJobs(week, today, nextAsk(posts, today, settings.askMode), settings.askMode !== 'alternate', remakes, ideas);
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
    return (
      <Card>
        <CardHeader title="Replan the week" />
        {confirm ? (
          confirmBlock
        ) : (
          <p className="m-0 text-sm text-ink-soft">Not happy with this week's posts? Write them again from today on. Posted ones are always kept; Ready ones only if you choose.</p>
        )}
        {confirm ? null : (
          <Button disabled={batch.running} onClick={() => setConfirm(true)}>
            <RefreshCw size={16} aria-hidden="true" />
            Replan the week
          </Button>
        )}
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
        Writes drafts for {parts} in one go, each in your voice and different from the others. You review each one before it is Ready.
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

/** Makes (or updates) the day's post row, which also holds the story choices. */
function saveDay(day: DayPlan, patch: Partial<Post>) {
  const slot = day.slot!;
  const base = day.post ?? { id: `day-${day.date}`, date: day.date, time: slot.time, format: slot.format, theme: slot.theme, status: 'empty' as const };
  void upsertPost({ ...base, ...patch });
}

/** Today's three jobs in one place: the post, the story, the replies. */
function TodayCard({ day, onCreate, onOpen, onComments }: { day: DayPlan; onCreate: OnCreate; onOpen: (p: Post) => void; onComments: () => void }) {
  const { data: comments, error: commentsError, loading: commentsLoading } = useComments();
  const status = day.post?.status ?? 'empty';
  const slot = day.slot;
  const format = slot ? (FORMAT[day.post?.format ?? slot.format]?.label ?? 'Post') : null;
  const time = day.post?.time ?? slot?.time ?? '07:00';

  // Done only when Instagram shows it: the post linked to a real Instagram post, a story seen that day.
  const postDone = status === 'posted' && !!day.post?.igId;
  const handMarked = status === 'posted' && !day.post?.igId;
  const story = useStoryDays().find((d) => d.date === day.date);
  const storyDone = !!story?.frames.length;
  const [checking, setChecking] = useState(false);
  const checked = lastChecked();
  const check = () => {
    setChecking(true);
    void checkInstagram()
      .then(() => toast('Checked Instagram'))
      .catch((e: Error) => toast(e.message, 'warn'))
      .finally(() => setChecking(false));
  };
  const waiting = comments?.totals.waiting ?? 0;
  const repliesKnown = !!comments?.ok;
  const repliesDone = repliesKnown && waiting === 0;
  const allDone = (!slot || (postDone && storyDone)) && repliesDone;

  const tier: StoryTier = day.post?.storyTier ?? (slot?.sticker ? 'normal' : 'minimum');
  const storyText = !slot
    ? 'One calm frame, or nothing'
    : `Reshare at ${addMinutes(time, 5)}${tier !== 'minimum' && slot.sticker ? ` + ${stickerLabel[slot.sticker]} sticker` : tier !== 'minimum' ? ' + a sticker' : ''}${tier === 'bonus' ? ' + extra frame' : ''}`;

  return (
    <Card tone={allDone ? 'good' : 'hero'}>
      <CardHeader
        eyebrow={`Today · ${shortLabel(day.date).slice(0, 6)}`}
        title={allDone ? 'All done for today' : slot ? (lineOf(day.post) ?? slot.theme) : 'Rest day'}
        right={slot && <span className="text-xs text-muted whitespace-nowrap">{[postDone, storyDone, repliesDone].filter(Boolean).length} of 3</span>}
      />
      <ul className="m-0 p-0 list-none flex flex-col divide-y divide-line">
        {slot ? (
          <TodayJob
            done={postDone}
            label={`${format} · ${time}`}
            detail={
              isDraft(day.post)
                ? 'Draft to review'
                : status === 'ready'
                  ? 'Ready · ticks itself once it is on Instagram'
                  : postDone
                    ? 'On Instagram'
                    : handMarked
                      ? 'Not seen on Instagram yet'
                      : 'Not written yet'
            }
            action={
              status === 'empty' || status === 'idea' ? (
                <Button variant="primary" className="min-h-9 px-3 text-xs" onClick={() => onCreate(day.date)}>
                  {isDraft(day.post) ? 'Review' : 'Write'}
                </Button>
              ) : status === 'ready' && day.post?.pkg ? (
                <Button className="min-h-9 px-3 text-xs bg-card" onClick={() => onOpen(day.post!)}>
                  Open
                </Button>
              ) : postDone ? (
                <Button className="min-h-9 px-3 text-xs bg-card" onClick={() => onOpen(day.post!)}>
                  See it
                </Button>
              ) : null
            }
          />
        ) : (
          <TodayJob done label="No post today" detail="Rest days keep the page from feeling pushy" />
        )}
        {slot && (
          <TodayJob
            done={storyDone}
            label="Story"
            detail={storyDone ? `On Instagram · ${story!.frames.length} frame${story!.frames.length > 1 ? 's' : ''}` : storyText}
          />
        )}
        <TodayJob
          done={repliesDone}
          label="Replies"
          detail={
            comments?.problem === 'needs-permission'
              ? 'Needs one Instagram permission'
              : comments?.problem === 'withheld'
                ? 'Instagram is holding them back: one Meta setting'
              : commentsError || (comments && !comments.ok)
                ? "Couldn't read comments"
                : !comments
                  ? commentsLoading ? 'Checking…' : 'Open Comments to check'
                  : waiting
                    ? `${waiting} comment${waiting > 1 ? 's' : ''} waiting`
                    : comments.totals.followUps
                      ? `All caught up · ${comments.totals.followUps} optional`
                      : 'All caught up'
          }
          action={
            waiting > 0 || (comments && !comments.ok) ? (
              <Button variant={waiting > 0 ? 'primary' : 'ghost'} className="min-h-9 px-3 text-xs" onClick={onComments}>
                {waiting > 0 ? 'Reply' : 'Open'}
              </Button>
            ) : null
          }
        />
      </ul>
      {/* Nothing here is ticked by hand: Instagram is the record. */}
      {slot && !allDone && (
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5 -mb-1">
          <span className="text-[11px] text-muted">
            Ticks come from Instagram{checked ? ` · checked ${new Date(checked).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''}
          </span>
          <Button variant="quiet" className="min-h-8 px-2 text-xs" disabled={checking} onClick={check}>
            <RefreshCw size={13} aria-hidden="true" className={checking ? 'animate-spin' : ''} />
            {checking ? 'Checking…' : 'Check now'}
          </Button>
        </div>
      )}
    </Card>
  );
}

function TodayJob({ done, label, detail, action }: { done: boolean; label: string; detail: string; action?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      {done ? <CircleCheck size={20} className="text-good shrink-0" aria-label="Done" /> : <Circle size={20} className="text-muted shrink-0" aria-label="To do" />}
      <div className="flex-1 min-w-0">
        <div className={`text-sm font-medium ${done ? 'text-muted' : ''}`}>{label}</div>
        <div className="text-xs text-muted truncate">{detail}</div>
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </li>
  );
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
function DayAction({ day, isToday, onCreate, onOpen, compact }: { day: DayPlan; isToday: boolean; onCreate: OnCreate; onOpen: (p: Post) => void; compact?: boolean }) {
  const { status, missed, unseen } = dayState(day);
  const size = compact ? 'min-h-9 px-3 text-xs' : 'flex-1';
  if (missed) return <Badge>Not posted</Badge>;
  if (unseen) return <Badge tone="warn">{compact ? 'Not seen' : 'Not seen on Instagram'}</Badge>;
  if (isDraft(day.post))
    return (
      <Button variant={isToday || !compact ? 'primary' : 'ghost'} className={size} onClick={() => onCreate(day.date)}>
        Review draft
      </Button>
    );
  if (status === 'empty' || status === 'idea')
    return (
      <Button variant={isToday || !compact ? 'primary' : 'ghost'} className={size} onClick={() => onCreate(day.date)}>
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
      <>
        <Button className={size} onClick={() => onOpen(day.post!)}>
          Open package
        </Button>
        {status === 'ready' && (
          <Button className={size} onClick={() => onCreate(day.date, day.post!.format === 'story' ? 'story' : undefined)}>
            Edit
          </Button>
        )}
      </>
    );
  return <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>;
}

/**
 * One compact line per day: picture or format, the line, and the one thing to do. Tap the day for
 * its sheet (the story steps, notes and every action).
 */
function DayRow({ day, isToday, onCreate, onOpen, onDetails }: { day: DayPlan; isToday: boolean; onCreate: OnCreate; onOpen: (p: Post) => void; onDetails: () => void }) {
  const { status, past, missed, unseen } = dayState(day);
  const storyDone = !!useStoryDays().find((d) => d.date === day.date)?.frames.length;
  const time = day.post?.time ?? day.slot?.time;
  const theme = day.post?.theme ?? day.slot?.theme;
  if (!day.slot && (!day.post || status === 'empty')) {
    // Rest days recede: no card, just a quiet line.
    return (
      <div className="rounded-2xl border border-dashed border-line px-3 py-2 flex items-center gap-3 text-muted">
        <div className="w-14 shrink-0 text-sm font-medium">{shortLabel(day.date).slice(0, 6)}</div>
        <div className="text-xs">Rest · one calm story frame, or nothing</div>
      </div>
    );
  }
  // The coloured edge says what the day needs: amber to write (or check), blue a draft to review, green ready or posted.
  const stripe = missed ? 'bg-line-strong' : unseen ? 'bg-warn' : isDraft(day.post) ? 'bg-info' : status === 'empty' || status === 'idea' ? 'bg-warn' : 'bg-good';
  const format = day.post?.format ?? day.slot!.format;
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
          <div className={`text-sm truncate ${missed ? 'text-muted' : ''}`}>{lineOf(day.post) ?? theme}</div>
          <div className="text-[11px] text-muted truncate">
            {isToday ? 'Today · ' : ''}
            {time} · {format === 'reel' && day.post?.remakeOf ? 'Trial reel' : (FORMAT[format]?.label ?? format)}
            {day.slot ? (storyDone ? ' · story ✓' : '') : ' · extra'}
          </div>
        </div>
      </button>
      <DayAction day={day} isToday={isToday} onCreate={onCreate} onOpen={onOpen} compact />
    </div>
  );
}

/** A day's details, in a sheet from the bottom: the line, notes, the story steps and its actions. */
function DaySheet({ day, onClose, onCreate, onOpen }: { day: DayPlan; onClose: () => void; onCreate: OnCreate; onOpen: (p: Post) => void }) {
  const { unseen } = dayState(day);
  const isToday = day.date === todayIST();
  const format = day.post?.format ?? day.slot?.format ?? 'reel';
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={shortLabel(day.date)}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40 sheet-fade" onClick={onClose} />
      <div className="relative w-full max-w-xl max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-ground border-t border-line p-4 pb-[max(20px,env(safe-area-inset-bottom))] flex flex-col gap-3 sheet-up">
        <div className="mx-auto w-10 h-1 rounded-full bg-line-strong" aria-hidden="true" />
        <div className="flex items-start gap-3">
          <Thumb igId={day.post?.igId} format={format} size={64} />
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              {isToday ? 'Today · ' : ''}
              {shortLabel(day.date)} · {day.post?.time ?? day.slot?.time}
            </div>
            <div className="font-display text-[15px] font-semibold leading-snug break-words">{lineOf(day.post) ?? day.post?.theme ?? day.slot?.theme}</div>
            <div className="mt-1">
              <FormatTag format={format} trial={!!day.post?.remakeOf} />
            </div>
          </div>
          <Button variant="quiet" aria-label="Close" className="px-2" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </Button>
        </div>
        {day.slot && isDraft(day.post) && day.post!.format !== day.slot.format && (
          <p className="m-0 text-xs text-info">
            This is the monthly {day.slot.format} day. Plan my week rewrites this {day.post!.format} draft as a {day.slot.format}.
          </p>
        )}
        {unseen && <p className="m-0 text-xs text-warn">Not seen on Instagram yet. If you posted it, Socia links it on the next check (pull down on Plan to check now), even if you changed the line there.</p>}
        <div className="flex gap-2">
          <DayAction day={day} isToday={isToday} onCreate={onCreate} onOpen={onOpen} />
        </div>
        {day.slot && (
          <Card>
            <StoryStrip day={day} onCreate={onCreate} onOpen={onOpen} />
          </Card>
        )}
      </div>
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
