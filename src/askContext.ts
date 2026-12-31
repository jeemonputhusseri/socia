import type { Post } from './db';
import type { Settings } from './settings';
import type { CommentsResult } from './comments';
import { addDays, daysBetween, mondayOf, WEEKDAYS, weekdayOf } from './dates';
import { buildWeek } from './week';
import { playbookTargets, weeksIn } from './targets';
import { reviewDue } from './review';
import { usualViews } from './stats';
import { standout, explainPost } from './why';
import { unusedIdeas } from './ideas';
import { loadStories, storyDays, storySummary } from './stories';
import { lineOf } from './screenText';

/**
 * Everything Jamzy may know, as compact plain text: built on the phone from your own data. Never
 * includes commenters' names or comment text (only counts per post).
 */
export function askContext(
  posts: Post[],
  settings: Settings,
  today: string,
  opts: { comments?: CommentsResult | null; account?: { day: string; followers: number | null }[] } = {},
): string {
  const live = posts.filter((p) => !p.deleted_at);
  const feed = live.filter((p) => p.format !== 'story');
  const short = (s: string | undefined, n = 90) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : '');
  const lines: string[] = [];
  // Stories count only when Instagram shows them.
  const storySeen = new Set(storyDays(loadStories()).filter((d) => d.frames.length).map((d) => d.date));

  lines.push(`PAGE: @${(settings.pageName ?? '').replace(/^@/, '') || 'unknown'} · today ${today} (${WEEKDAYS[weekdayOf(today)]}) · week ${Math.min(12, weeksIn(today) + 1)} of the 12-week playbook plan`);
  lines.push(
    `SCHEDULE: ${settings.slots.map((s) => `${WEEKDAYS[s.weekday].slice(0, 3)} ${s.time} "${s.theme}"`).join('; ')}. Ask: ${settings.askMode}. Photo or carousel next to the reel, from ${settings.postDays.from}: ${settings.postDays.weekdays.map((d) => WEEKDAYS[d].slice(0, 3)).join(', ') || 'none'} at ${settings.postDays.time}. Monthly carousel in place of the first photo: ${settings.monthlyCarousel?.enabled ? 'on' : 'off'}.`,
  );

  // This week and next
  for (const [label, monday] of [['THIS WEEK', mondayOf(today)], ['NEXT WEEK', addDays(mondayOf(today), 7)]] as const) {
    const week = buildWeek(monday, settings, live).filter((d) => d.slot || d.post);
    lines.push(
      `${label}: ${week
        .map((d) => `${d.date.slice(5)} ${d.post?.format ?? d.slot?.format} ${d.post?.status ?? 'not written'}${storySeen.has(d.date) ? ', story on Instagram' : ''} "${short(lineOf(d.post) ?? d.slot?.theme, 60)}"`)
        .join(' | ')}`,
    );
  }

  // Posts of the last 45 days with numbers
  const recent = feed
    .filter((p) => daysBetween(p.date, today) >= 0 && daysBetween(p.date, today) <= 45)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 30);
  lines.push('POSTS (newest first; views, reach, shares, saves, likes, watch seconds, follows, vs usual views):');
  for (const p of recent) {
    const s = p.stats;
    const usual = s?.views != null ? usualViews(live, p.date) : null;
    const nums = s
      ? `${s.views ?? '–'} views, ${s.reach ?? '–'} reach, ${s.shares ?? '–'} shares, ${s.saves ?? '–'} saves, ${s.likes ?? '–'} likes, ${s.watchMs != null ? (s.watchMs / 1000).toFixed(1) : '–'}s watch, ${s.follows ?? '–'} follows${usual && s.views != null ? `, ${(s.views / usual).toFixed(1)}× usual` : ''}`
      : 'no numbers yet';
    lines.push(`- ${p.date} ${WEEKDAYS[weekdayOf(p.date)].slice(0, 3)} ${p.time} ${p.format}${p.remakeOf ? ' (remake)' : ''} ${p.status}; theme "${short(p.theme, 40)}"; ask ${p.ask ?? '–'}; "${short(lineOf(p))}"; ${nums}`);
  }

  // Standout and why
  const best = standout(live, today, 30);
  if (best) lines.push(`STANDOUT (30 days): "${short(lineOf(best))}": ${explainPost(best, live).summary}`);

  // Targets
  const targets = playbookTargets(live, opts.account ?? [], today, undefined);
  lines.push(`PLAYBOOK TARGETS (now / 4 weeks / 12 weeks / baseline): ${targets.map((t) => `${t.label}: ${t.shown} / ${t.week4Text} / ${t.week12Text} / ${t.baseline}`).join('; ')}`);
  const follow = (opts.account ?? []).filter((a) => a.followers != null).sort((a, b) => b.day.localeCompare(a.day));
  if (follow.length) lines.push(`FOLLOWERS: ${follow[0].followers} on ${follow[0].day}${follow[7] ? `, ${follow[7].followers} on ${follow[7].day}` : ''}`);

  // Stories (numbers only)
  const sDays = storyDays(loadStories());
  const ss = storySummary(sDays, addDays(today, -29), today, follow[0]?.followers ?? null);
  if (ss.days) {
    lines.push(
      `STORIES (30 days): ${ss.days} days, ${ss.frames} stories; median reach per day ${ss.reach ?? '–'}${ss.reachOfFollowers != null ? ` (${Math.round(ss.reachOfFollowers * 100)}% of followers)` : ''}; stayed to last story ${ss.kept != null ? `${Math.round(ss.kept * 100)}%` : '–'}; exits per 100 views ${ss.exitsPer100?.toFixed(1) ?? '–'}; replies ${ss.replies ?? '–'}. Recent days: ${sDays
        .slice(0, 7)
        .map((d) => `${d.date.slice(5)} ${d.frames.length} stories, ${d.reach ?? '–'} reached`)
        .join('; ')}`,
    );
  }

  // Comments: counts only
  const c = opts.comments;
  if (c?.ok) {
    lines.push(
      `COMMENTS: ${c.totals.waiting} new waiting, ${c.totals.followUps ?? 0} optional follow-ups; replied to ${c.totals.replied} of ${c.totals.fromOthers} from others. Waiting by post: ${c.posts.map((p) => `"${short(p.firstLine ?? 'a post', 50)}" ${p.waiting.length}`).join('; ') || 'none'}`,
    );
  }

  // Ideas and review
  const ideas = unusedIdeas(settings.ideas);
  lines.push(`IDEA BANK: ${ideas.length} unused${ideas.length ? `: ${ideas.slice(0, 5).map((i) => `"${short(i.text, 60)}"`).join('; ')}` : ''}`);
  const due = reviewDue(today, settings);
  lines.push(`2-WEEK REVIEW: ${due ? `due (Sunday ${due})` : `next on a review Sunday (every other Sunday from 13 Dec 2026)${settings.lastReview ? `, last done ${settings.lastReview}` : ''}`}`);
  lines.push(`REMAKE BANK: ${settings.remakeBank.length} lines; used so far: ${live.filter((p) => p.remakeOf).length}`);

  return lines.join('\n').slice(0, 24000);
}
