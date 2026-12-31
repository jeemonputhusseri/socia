import type { Post } from './db';
import { addDays, daysBetween } from './dates';
import { median } from './analytics';

/**
 * The playbook's KPIs ("Measure": now, 4 weeks, 12 weeks), counted from the day it was written.
 * Measured the same way the playbook did: views and shares per 1,000 views from the posts
 * themselves, followers per day from the daily follower count.
 */
export const PLAYBOOK_START = '2026-11-27';

export interface Target {
  label: string;
  /** What the playbook found on Nov 27. */
  baseline: string;
  actual: number | null;
  shown: string;
  week4: number;
  week12: number;
  /** "5–6", "10,000–15,000", "25+" as the playbook wrote them. */
  week4Text: string;
  week12Text: string;
  note?: string;
}

const perThousand = (shares: number | null | undefined, views: number | null | undefined) => (shares != null && views ? (shares / views) * 1000 : null);

export function playbookTargets(
  posts: Post[],
  account: { day: string; followers: number | null }[],
  today: string,
  /** Share of others' comments you replied to, from /api/comments; undefined leaves the row out. */
  replyRate?: number | null,
  /** Share of followers reached in the last 28 days (0–100), from /api/stats; undefined leaves the row out. */
  reached?: number | null,
  /** Follows and net change over the last full weeks (growthSummary); undefined leaves the rows out. */
  growth?: { follows: number; net: number; weeks: number } | null,
): Target[] {
  const feed = posts.filter((p) => !p.deleted_at && p.format !== 'story');
  const last = (days: number) => feed.filter((p) => p.date > addDays(today, -days) && p.date <= today);

  const reelsWeek = last(7).filter((p) => p.status === 'posted' && p.format === 'reel').length;
  const postsWeek = last(7).filter((p) => p.status === 'posted' && p.format !== 'reel').length;
  const reels30 = last(30).filter((p) => p.format === 'reel' && p.stats?.views != null);
  const views = median(reels30.map((p) => p.stats!.views!));
  const shares = median(reels30.map((p) => perThousand(p.stats?.shares, p.stats?.views)).filter((n): n is number => n != null));

  const follow = account.filter((a) => a.followers != null && a.day > addDays(today, -30) && a.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  const span = follow.length >= 2 ? daysBetween(follow[0].day, follow[follow.length - 1].day) : 0;
  const perDay = span > 0 ? (follow[follow.length - 1].followers! - follow[0].followers!) / span : null;

  // Shares: reels with 100+ shares had no more follows that day than the rest (19 Dec 2026, 19 post days),
  // so shares spread the quote without bringing the page followers. Still a reach target.
  const rows: Target[] = [
    { label: 'Reels a week', baseline: '0–2', actual: reelsWeek, shown: String(reelsWeek), week4: 7, week12: 7, week4Text: '7', week12Text: '7', note: 'Posted in the last 7 days' },
    { label: 'Photos and carousels a week', baseline: 'not counted', actual: postsWeek, shown: String(postsWeek), week4: 2, week12: 2, week4Text: '2', week12Text: '2', note: 'Posted in the last 7 days' },
    { label: 'Median reel views', baseline: '~2,200', actual: views, shown: views != null ? Math.round(views).toLocaleString('en-IN') : '–', week4: 5000, week12: 10000, week4Text: '5K', week12Text: '10K–15K', note: 'Reels from the last 30 days' },
    { label: 'Shares per 1,000 views', baseline: '~7', actual: shares, shown: shares != null ? shares.toFixed(1) : '–', week4: 20, week12: 25, week4Text: '20', week12Text: '25+', note: 'Brings reach; so far not follows' },
    { label: 'New followers a day', baseline: '~10', actual: perDay, shown: perDay != null ? perDay.toFixed(1) : '–', week4: 15, week12: 25, week4Text: '15', week12Text: '25', note: perDay == null ? 'Needs two mornings of follower counts' : `Over ${span} days` },
  ];
  if (reached !== undefined) {
    rows.push({
      label: 'Followers reached',
      baseline: '4%',
      actual: reached,
      shown: reached != null ? `${Math.round(reached)}%` : '–',
      week4: 10,
      week12: 20,
      week4Text: '10%',
      week12Text: '20%',
      note: reached == null ? 'Shows after the next pull' : 'Saw a post or story in 28 days',
    });
  }
  if (growth !== undefined) {
    // The numbers that decide whether the plan works. Follows held at 65-90 a week from Sep to Dec
    // 2026 while 115-170 people left each week, so the page shrank every week. (Follows per 1,000
    // new reached was the target until 19 Dec: it halved when reach doubled in mid-Nov though
    // follows didn't change, so it moved with reach, not with how well posts turn viewers into followers.)
    const w = growth?.weeks ?? 0;
    const follows = growth && w ? growth.follows / w : null;
    const net = growth && w ? growth.net / w : null;
    const note = w ? `Average of the last ${w} full week${w > 1 ? 's' : ''}` : 'Shows after the next pull';
    rows.push(
      { label: 'Follows a week', baseline: '~85', actual: follows, shown: follows != null ? String(Math.round(follows)) : '–', week4: 120, week12: 160, week4Text: '120', week12Text: '160', note },
      {
        label: 'Net followers a week',
        baseline: '−60',
        actual: net,
        shown: net != null ? `${net > 0 ? '+' : net < 0 ? '−' : ''}${Math.abs(Math.round(net))}` : '–',
        week4: 0,
        week12: 50,
        week4Text: '0',
        week12Text: '+50',
        note: w ? 'Follows minus unfollows' : note,
      },
    );
  }
  if (replyRate !== undefined) {
    rows.push({
      label: 'Comments replied to',
      baseline: '~12%',
      actual: replyRate,
      shown: replyRate != null ? `${Math.round(replyRate)}%` : '–',
      week4: 100,
      week12: 100,
      week4Text: '100%',
      week12Text: '100%',
      note: replyRate == null ? 'No comments from others yet' : 'Posts of the last 14 days',
    });
  }
  return rows;
}

/** Where today sits on the playbook's timeline: 0 to 12 weeks in. */
export function weeksIn(today: string): number {
  return Math.max(0, Math.floor(daysBetween(PLAYBOOK_START, today) / 7));
}
