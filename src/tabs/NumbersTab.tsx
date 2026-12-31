import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Badge, Button, Card, CardHeader } from '../ui';
import type { Post } from '../db';
import type { Settings } from '../settings';
import { addDays, shortLabel, todayIST } from '../dates';
import { canCallServer } from '../api';
import { useSession } from '../supabase';
import { compact, syncStats, type StatsResponse } from '../stats';
import { comparisons, followerSeries, insights, measured, median, overview, rangeStart, topAndBottom, type Measured } from '../analytics';
import { FollowerLine, ViewsBars } from '../components/Charts';
import { ReviewCard } from '../components/ReviewCard';
import { playbookTargets, weeksIn } from '../targets';
import { Check, Lightbulb, TrendingDown, TrendingUp } from 'lucide-react';
import { reviewDue } from '../review';
import { standout } from '../why';
import { StandoutCard } from '../components/WhyPanel';
import { replyRate, useComments } from '../comments';
import { storySummary, useStoryDays, type StoryDay } from '../stories';
import { lineOf } from '../screenText';
import { inShort, type InShort } from '../inShort';
import { againstUsual } from '../logRows';
import { Fold } from '../components/Fold';
import { Thumb } from '../components/Thumb';
import { carouselTest, followersReachedPct, growthRows, growthSummary, type Growth } from '../growth';
import { CAROUSEL_TEST } from '../week';

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];

interface Props {
  posts: Post[];
  settings: Settings;
  onRemake: (firstLine: string) => void;
}

export function NumbersTab({ posts, settings, onRemake }: Props) {
  const today = todayIST();
  const [range, setRange] = useState<Range>(30);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const session = useSession();
  useEffect(() => {
    if (!canCallServer()) {
      setError('Sign in (Settings > Account) to see your numbers.');
      setLoading(false);
      return;
    }
    setError('');
    syncStats()
      .then(setStats)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, [session]);

  const from = rangeStart(today, range);
  const live = useMemo(() => posts.filter((p) => !p.deleted_at), [posts]);
  const items = useMemo(() => measured(live, from, today), [live, from, today]);
  const ov = overview(items, live, stats?.account ?? [], settings, from, today);
  const comps = useMemo(() => comparisons(items), [items]);
  const cards = insights(comps);
  const dueReview = reviewDue(today, settings);
  const [reviewOpen, setReviewOpen] = useState(false);
  const { top, bottom } = topAndBottom(items);
  const usual = ov.medianViews;
  const best = standout(live, today, range);
  const watchList = items.map((m) => m.post.stats?.watchMs).filter((n): n is number => n != null);
  const watch = watchList.length ? median(watchList)! / 1000 : null;
  const followList = items.map((m) => m.post.stats?.follows).filter((n): n is number => n != null);
  const follows = followList.length ? followList.reduce((a, b) => a + b, 0) : null;
  const storyDays = useStoryDays();
  const grown = growthSummary(growthRows(stats?.growth));
  const longer = useMemo(() => insights(comparisons(measured(live, rangeStart(today, 90), today))), [live, today]);
  const bestPost = best ?? top[0]?.post;
  const short = inShort({
    days: range,
    followers: ov.followers,
    change: ov.followerChange,
    best: bestPost ? { post: bestPost, views: compact(bestPost.stats?.views), ratio: againstUsual(bestPost, live) } : null,
    now: cards,
    longer,
  });
  const review = reviewOpen ? (
    <ReviewCard posts={live} settings={settings} end={dueReview ?? today} scheduled={!!dueReview} onClose={() => setReviewOpen(false)} />
  ) : (
    <Button onClick={() => setReviewOpen(true)}>{dueReview ? 'Open your 2-week review' : 'Open the 2-week review'}</Button>
  );

  return (
    <div className="flex flex-col gap-3">

      <div role="group" aria-label="Period" className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-card p-1">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={range === r}
            onClick={() => setRange(r)}
            className={`min-h-10 rounded-lg text-sm ${range === r ? 'bg-accent-ground text-accent font-semibold' : 'text-muted'}`}
          >
            Last {r} days
          </button>
        ))}
      </div>

      {error && (
        <Card>
          <p className="m-0 text-sm went-wrong">{error}</p>
        </Card>
      )}
      {loading && !items.length && <p className="m-0 text-sm text-muted">Loading your numbers…</p>}

      <InShortCard short={short} post={bestPost} />

      {dueReview && review}

      <div className="grid grid-cols-2 gap-2">
        <Tile label="Views" value={compact(ov.totalViews)} delta={usual != null ? `usual ${compact(usual)} per post` : 'No posts with numbers yet'} tone="muted" />
        <Tile
          label="Shares per 100 reached"
          value={ov.sharesPer100 != null ? ov.sharesPer100.toFixed(1) : '–'}
          delta={ov.savesPer100 != null ? `saves ${ov.savesPer100.toFixed(1)} per 100` : 'median per post'}
          tone="muted"
        />
        <Tile label="Posts" value={`${ov.posts} of ${ov.planned}`} delta="made of planned slots" tone={ov.posts >= ov.planned ? 'good' : 'muted'} />
        <Tile
          label="Average watch time"
          value={watch != null ? `${watch.toFixed(1)}s` : '–'}
          delta={watch != null ? 'median per reel · Instagram ranks on it' : 'Starts with the next pull after a one-time setup'}
          tone="muted"
        />
      </div>

      <Card>
        <CardHeader title="Views per post" />
        <ViewsBars data={items.map((m) => ({ date: m.post.date, views: m.views, firstLine: lineOf(m.post) }))} usual={usual} />
        <p className="m-0 text-xs text-muted">The line is your usual: the median views of the posts in this period.</p>
      </Card>

      {best && (
        <Fold title="Why your best post did well" hint="Its numbers next to your usual">
          <StandoutCard post={best} posts={live} />
        </Fold>
      )}

      {items.length > 0 && (
        <Fold title="Best and weakest posts" hint={`The top ${top.length}${bottom.length ? ` and the bottom ${bottom.length}` : ''} by views`}>
          <PostList title={`Top ${top.length}`} items={top} usual={usual} onRemake={onRemake} />
          {bottom.length > 0 && <PostList title={`Bottom ${bottom.length}`} items={bottom} usual={usual} />}
        </Fold>
      )}

      <Fold title="What works" hint="Themes, asks, posting times and first lines compared">
        {cards.length > 0 && (
          <Card>
            <CardHeader title="What stands out" />
            <ul className="m-0 p-0 list-none flex flex-col gap-2">
              {cards.map((c) => (
                <li key={c.text} className="flex items-start gap-2 text-sm leading-snug">
                  <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${c.tone === 'good' ? 'bg-good' : 'bg-warn'}`} aria-hidden="true" />
                  {c.text}
                </li>
              ))}
            </ul>
            <p className="m-0 text-xs text-muted">Create leans toward the strong ones from your last 90 days.</p>
          </Card>
        )}
        {comps.map((c) => (
          <Card key={c.title}>
            <CardHeader title={c.title} right={<span className="text-xs text-muted">{c.note}</span>} />
            {c.groups.length === 0 ? (
              <p className="m-0 text-sm text-muted">No posts to compare yet.</p>
            ) : (
              <>
                <ul className="m-0 p-0 list-none flex flex-col">
                  {c.groups.map((g) => (
                    <li key={g.label} className="flex items-center gap-3 py-1.5 border-b border-line last:border-0 text-[13px]">
                      <span className="flex-1 min-w-0 leading-snug">{g.label}</span>
                      <span className="text-muted tabular-nums w-14 text-right">{g.n} post{g.n === 1 ? '' : 's'}</span>
                      <span className="tabular-nums w-14 text-right">{g.medianViews != null ? compact(g.medianViews) : '–'}</span>
                      <span className="w-14 text-right">
                        {g.enough && g.lift != null && c.ready ? <Badge tone={g.lift >= 1.2 ? 'good' : g.lift <= 0.8 ? 'warn' : 'neutral'}>{g.lift.toFixed(1)}×</Badge> : <span className="text-muted">–</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="m-0 text-xs text-muted">
                  Median views per post{c.ready ? ', and how that compares with your usual.' : '. Too few to tell yet: each side needs at least 5 posts in this period.'}
                </p>
                {c.title === 'Caption opens with' && (
                  <p className="m-0 text-xs text-muted">
                    This test is judged on shares. Shares per 100 reached:{' '}
                    {c.groups.map((g) => `${g.label} ${g.sharesPer100 != null ? g.sharesPer100.toFixed(1) : '–'}`).join(' · ')}.
                  </p>
                )}
              </>
            )}
          </Card>
        ))}
      </Fold>

      <Fold title="Followers" hint={grown ? `Last ${grown.weeks === 1 ? 'week' : `${grown.weeks} weeks`}: ${grown.follows.toLocaleString('en-IN')} followed, ${grown.unfollows.toLocaleString('en-IN')} left` : 'The line, and who followed and left'}>
        <Tile
          label="Follows from posts"
          value={follows != null ? `+${follows.toLocaleString('en-IN')}` : '–'}
          delta={follows != null ? `in ${range} days` : 'Shows once Instagram reports it'}
          tone={follows ? 'good' : 'muted'}
        />
        <Card>
          <CardHeader title="Followers" />
          <FollowerLine points={followerSeries(stats?.account ?? [], from, today)} />
        </Card>

        {stats && <GrowthCard growth={stats.growth} />}

        {stats && today <= addDays(CAROUSEL_TEST.to, 14) && <CarouselTestCard growth={stats.growth} posts={live} today={today} />}
      </Fold>

      <Fold title="Targets" hint="Where you are against the 12-week plan">
        <TargetsCard
          posts={live}
          account={stats?.account ?? []}
          today={today}
          reached={stats?.growth ? followersReachedPct(stats.growth, ov.followers) : stats ? null : undefined}
          growth={stats?.growth ? growthSummary(growthRows(stats.growth)) : stats ? null : undefined}
        />
      </Fold>

      <Fold title="Stories" hint="How many people they reach, and who stays">
        <StoriesCard days={storyDays} from={from} today={today} range={range} followers={ov.followers} />
      </Fold>

      {!dueReview && review}
    </div>
  );
}

/** The answer first: what changed, what did best, what to do more of. */
function InShortCard({ short, post }: { short: InShort; post?: Post }) {
  const tone = { good: 'text-good', bad: 'text-bad', muted: 'text-ink' };
  return (
    <Card>
      <ul className="m-0 p-0 list-none flex flex-col">
        <ShortLine label="Followers" icon={short.people.tone === 'bad' ? <TrendingDown size={20} /> : <TrendingUp size={20} />} text={short.people.text} under={short.people.under} tone={tone[short.people.tone]} />
        {short.best && <ShortLine label="Your best post" icon={<Thumb igId={post?.igId} format={post?.format} size={40} />} text={short.best.text} under={short.best.under} />}
        <ShortLine label="Do more of" icon={<Lightbulb size={20} />} text={short.more.text} under={short.more.under} tone={tone[short.more.tone]} />
      </ul>
    </Card>
  );
}

function ShortLine({ label, icon, text, under, tone = 'text-ink' }: { label: string; icon: ReactNode; text: string; under: string; tone?: string }) {
  return (
    <li className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0 border-b border-line last:border-0">
      <span className="w-10 shrink-0 flex justify-center text-muted" aria-hidden="true">
        {icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[13px] text-muted">{label}</span>
        <span className={`block text-base font-semibold leading-snug ${tone}`}>{text}</span>
        <span className="block text-[13px] leading-snug text-muted">{under}</span>
      </span>
    </li>
  );
}

/** The playbook's targets: where you are now against the 4-week and 12-week marks. */
function TargetsCard({ posts, account, today, reached, growth }: { posts: Post[]; account: { day: string; followers: number | null }[]; today: string; reached?: number | null; growth?: { follows: number; net: number; weeks: number } | null }) {
  const comments = useComments().data;
  // The reply-rate row appears once the token can read comments.
  const rows = playbookTargets(posts, account, today, comments?.ok ? replyRate(comments) : undefined, reached, growth);
  const week = weeksIn(today);
  return (
    <Card>
      <CardHeader title="Playbook targets" right={<span className="text-xs text-muted">{week >= 12 ? '12-week plan done' : `Week ${week + 1} of 12`}</span>} />
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="text-xs text-muted">
            <th className="text-left font-medium py-1 pr-2">Measure</th>
            <th className="text-right font-medium py-1 px-1">Now</th>
            <th className="text-right font-medium py-1 px-1">4 wk</th>
            <th className="text-right font-medium py-1 pl-1">12 wk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const tone = t.actual == null ? 'text-muted' : t.actual >= t.week12 ? 'text-good' : t.actual >= t.week4 ? 'text-good' : 'text-ink';
            return (
              <tr key={t.label} className="border-t border-line align-top">
                <td className="py-1.5 pr-2">
                  {t.label}
                  <span className="block text-xs text-muted">
                    {t.note} · was {t.baseline}
                  </span>
                </td>
                <td className={`py-1.5 px-1 text-right tabular-nums font-semibold ${tone}`}>
                  {t.shown}
                  {t.actual != null && t.actual >= t.week4 && <Check size={13} className="inline ml-1 -mt-0.5" aria-label="target met" />}
                </td>
                <td className="py-1.5 px-1 text-right tabular-nums text-muted">{t.week4Text}</td>
                <td className="py-1.5 pl-1 text-right tabular-nums text-muted">{t.week12Text}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="m-0 text-xs text-muted">
        From the Life is Beautiful Playbook (27 Nov). Estimates, not promises.
        {comments?.ok ? '' : ' Not measured here: comment reply rate (needs comment access on the Instagram token).'}
      </p>
    </Card>
  );
}

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('en-IN')}`;

/**
 * Who followed and who left, week by week. The follower count only shows the difference; this
 * shows both sides, and how many of the new people you reached chose to follow.
 */
/** The Thursday carousel test: follows on the day, carousel Thursdays against reel days. */
function CarouselTestCard({ growth, posts, today }: { growth?: Growth | null; posts: Post[]; today: string }) {
  const { groups, ready } = carouselTest(growth?.days, posts, CAROUSEL_TEST.from, CAROUSEL_TEST.to, today);
  const [carousel, reels] = groups;
  const lift = ready && carousel.avg != null && reels.avg ? carousel.avg / reels.avg : null;
  return (
    <Card>
      <CardHeader title="Thursday carousel test" right={<span className="text-xs text-muted">{shortLabel(CAROUSEL_TEST.from)} to {shortLabel(CAROUSEL_TEST.to)}</span>} />
      <p className="m-0 text-sm leading-snug">
        Four Thursdays get a carousel in place of the photo. Do they bring more follows than reel days? (Before the test, reel days brought about 12 a day, and days with no post 11.)
      </p>
      <ul className="m-0 p-0 list-none flex flex-col">
        {groups.map((g) => (
          <li key={g.label} className="flex items-center gap-3 py-1.5 border-b border-line last:border-0 text-[13px]">
            <span className="flex-1 min-w-0">{g.label}</span>
            <span className="text-muted tabular-nums w-16 text-right">{g.n} day{g.n === 1 ? '' : 's'}</span>
            <span className="tabular-nums w-24 text-right">{g.avg != null ? `${g.avg.toFixed(1)} follows` : '–'}</span>
          </li>
        ))}
      </ul>
      <p className="m-0 text-xs text-muted">
        {today < CAROUSEL_TEST.from
          ? `Starts ${shortLabel(CAROUSEL_TEST.from)}. Plan my week writes the carousels.`
          : lift != null
            ? lift >= 1.3
              ? `Carousels brought ${lift.toFixed(1)}× the follows of reel days. Worth keeping a weekly carousel.`
              : lift <= 0.9
                ? 'Carousels brought no more follows than reels. Go back to the Thursday photo.'
                : 'About the same as reel days: no clear winner yet.'
            : 'Average follows on the day. Counted two days later, when Instagram has settled them; each side needs 4 days.'}{' '}
        From 7 January these Thursdays have a reel in the morning as well, so the last two say less.
      </p>
    </Card>
  );
}

function GrowthCard({ growth }: { growth?: Growth | null }) {
  const rows = growthRows(growth);
  const sum = growthSummary(rows);
  return (
    <Card>
      <CardHeader title="Follows and unfollows" right={<span className="text-xs text-muted">per week</span>} />
      {!rows.length ? (
        <p className="m-0 text-sm text-muted">Shows after the next pull (Settings &gt; Pull now, or the next scheduled one).</p>
      ) : (
        <>
          {sum && (
            <p className="m-0 text-sm">
              Last {sum.weeks === 1 ? 'week' : `${sum.weeks} weeks`}: <span className="text-good font-semibold">{sum.follows.toLocaleString('en-IN')} followed</span>,{' '}
              <span className="text-bad font-semibold">{sum.unfollows.toLocaleString('en-IN')} left</span>. Net{' '}
              <span className={`font-semibold ${sum.net >= 0 ? 'text-good' : 'text-bad'}`}>{signed(sum.net)}</span>.
              {sum.per1000 != null && ` ${sum.per1000.toFixed(1)} follows per 1,000 new people reached.`}
            </p>
          )}
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="text-xs text-muted">
                <th className="text-left font-medium py-1 pr-2">Week of</th>
                <th className="text-right font-medium py-1 px-1">Followed</th>
                <th className="text-right font-medium py-1 px-1">Left</th>
                <th className="text-right font-medium py-1 px-1">Net</th>
                <th className="text-right font-medium py-1 pl-1">Per 1K new</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.week} className={`border-t border-line ${r.partial ? 'text-muted' : ''}`}>
                  <td className="py-1.5 pr-2">
                    {shortLabel(r.week).replace(/^\w+ /, '')}
                    {r.partial && <span className="block text-xs">so far</span>}
                  </td>
                  <td className="py-1.5 px-1 text-right tabular-nums">{r.follows ?? '–'}</td>
                  <td className="py-1.5 px-1 text-right tabular-nums">{r.unfollows ?? '–'}</td>
                  <td className={`py-1.5 px-1 text-right tabular-nums font-semibold ${r.partial || r.net == null ? '' : r.net >= 0 ? 'text-good' : 'text-bad'}`}>
                    {r.net != null ? signed(r.net) : '–'}
                  </td>
                  <td className="py-1.5 pl-1 text-right tabular-nums">{r.per1000 != null ? r.per1000.toFixed(1) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="m-0 text-xs text-muted">
            Weeks run Monday to Sunday. Instagram adds follows about two days late, so this week reads low at first. Per 1K new: follows for every
            1,000 people reached who didn&apos;t follow you yet. It shows whether new viewers find a reason to follow.
          </p>
        </>
      )}
    </Card>
  );
}

function Tile({ label, value, delta, tone }: { label: string; value: string; delta: string; tone: 'good' | 'bad' | 'muted' }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-3 flex flex-col gap-0.5 min-w-0">
      <div className="text-xs text-muted">{label}</div>
      <div className="font-display text-2xl font-semibold leading-tight">{value}</div>
      <div className={`text-xs ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-muted'}`}>{delta}</div>
    </div>
  );
}

function PostList({ title, items, usual, onRemake }: { title: string; items: Measured[]; usual: number | null; onRemake?: (l: string) => void }) {
  return (
    <Card>
      <CardHeader title={title} />
      <ol className="m-0 p-0 list-none flex flex-col">
        {items.map((m) => (
          <li key={m.post.id} className="py-2 border-b border-line last:border-0 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span>
                {shortLabel(m.post.date)} · {m.post.theme}
              </span>
              {usual ? <span className="tabular-nums">{(m.views / usual).toFixed(1)}× usual</span> : null}
            </div>
            <div className="text-sm leading-snug">{lineOf(m.post) ?? '(no first line)'}</div>
            <div className="flex items-center gap-3 text-xs text-muted">
              <span>
                <strong className="text-ink font-semibold">{compact(m.views)}</strong> views
              </span>
              <span>
                <strong className="text-ink font-semibold">{compact(m.shares)}</strong> shares
              </span>
              <span>
                <strong className="text-ink font-semibold">{compact(m.saves)}</strong> saves
              </span>
              {onRemake && lineOf(m.post) && (
                <Button className="ml-auto min-h-8 px-3 text-xs" onClick={() => onRemake(lineOf(m.post)!)}>
                  Remake
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Stories in the period: how many people they reach, and whether people stay or leave. */
function StoriesCard({ days, from, today, range, followers }: { days: StoryDay[]; from: string; today: string; range: number; followers: number | null }) {
  const s = storySummary(days, from, today, followers);
  if (!s.days) {
    return (
      <Card>
        <CardHeader title="Stories" />
        <p className="m-0 text-sm text-muted">
          {days.length
            ? `No stories in the last ${range} days.`
            : 'Stories show from the next pull. Instagram only shares story numbers while a story is live (24 hours), so Socia reads them three times a day; older stories can’t be fetched.'}
        </p>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader title="Stories" />
      <div className="grid grid-cols-2 gap-2">
        <Tile
          label="Reach per story day"
          value={compact(s.reach)}
          delta={s.reachOfFollowers != null ? `${Math.round(s.reachOfFollowers * 100)}% of followers · median` : 'median per day'}
          tone="muted"
        />
        <Tile label="Story days" value={String(s.days)} delta={`${s.frames} stories in ${range} days`} tone="muted" />
        <Tile
          label="Stayed to the last"
          value={s.kept != null ? `${Math.round(s.kept * 100)}%` : '–'}
          delta={s.kept != null ? 'of first-story viewers · median' : 'needs days with 2+ stories'}
          tone={s.kept == null ? 'muted' : s.kept >= 0.7 ? 'good' : s.kept < 0.5 ? 'bad' : 'muted'}
        />
        <Tile
          label="Exits per 100 views"
          value={s.exitsPer100 != null ? s.exitsPer100.toFixed(1) : '–'}
          delta={s.replies != null ? `${s.replies} ${s.replies === 1 ? 'reply' : 'replies'}${s.follows ? ` · +${s.follows} follows` : ''}` : 'lower is better'}
          tone="muted"
        />
      </div>
      {s.best && s.days > 1 && (
        <p className="m-0 text-xs text-muted">
          Best day: {shortLabel(s.best.date)}, {compact(s.best.reach)} reached with {s.best.frames.length} {s.best.frames.length === 1 ? 'story' : 'stories'}. All days are in Log, under Stories.
        </p>
      )}
      {!s.detailed && (
        <p className="m-0 text-xs text-warn">For replies, taps and exits, run supabase/migrations/0005_stories.sql once in the Supabase SQL editor.</p>
      )}
    </Card>
  );
}
