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
  /** Follows per 1,000 new people reached over the last 4 full weeks (growthSummary); undefined leaves the row out. */
  followsPer1000?: number | null,
): Target[] {
  const feed = posts.filter((p) => !p.deleted_at && p.format !== 'story');
  const last = (days: number) => feed.filter((p) => p.date > addDays(today, -days) && p.date <= today);

  const reelsWeek = last(7).filter((p) => p.status === 'posted' && p.format === 'reel').length;
  const reels30 = last(30).filter((p) => p.format === 'reel' && p.stats?.views != null);
  const views = median(reels30.map((p) => p.stats!.views!));
  const shares = median(reels30.map((p) => perThousand(p.stats?.shares, p.stats?.views)).filter((n): n is number => n != null));

  const follow = account.filter((a) => a.followers != null && a.day > addDays(today, -30) && a.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  const span = follow.length >= 2 ? daysBetween(follow[0].day, follow[follow.length - 1].day) : 0;
  const perDay = span > 0 ? (follow[follow.length - 1].followers! - follow[0].followers!) / span : null;

  const rows: Target[] = [
    { label: 'Reels a week', baseline: '0–2', actual: reelsWeek, shown: String(reelsWeek), week4: 5, week12: 5, week4Text: '5', week12Text: '5–6', note: 'Posted in the last 7 days' },
    { label: 'Median reel views', baseline: '~2,200', actual: views, shown: views != null ? Math.round(views).toLocaleString('en-IN') : '–', week4: 5000, week12: 10000, week4Text: '5K', week12Text: '10K–15K', note: 'Reels from the last 30 days' },
    { label: 'Shares per 1,000 views', baseline: '~7', actual: shares, shown: shares != null ? shares.toFixed(1) : '–', week4: 20, week12: 25, week4Text: '20', week12Text: '25+', note: 'Your strongest growth signal' },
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
  if (followsPer1000 !== undefined) {
    // The number that decides whether the plan works (19 Dec 2026 study): about 150 people leave a
    // week, and 8.4 follows per 1,000 new viewers doesn't replace them; 16 did in Oct-Nov.
    rows.push({
      label: 'Follows per 1,000 new reached',
      baseline: '8.4',
      actual: followsPer1000,
      shown: followsPer1000 != null ? followsPer1000.toFixed(1) : '–',
      week4: 12,
      week12: 16,
      week4Text: '12',
      week12Text: '16',
      note: followsPer1000 == null ? 'Shows after the next pull' : 'Last 4 full weeks',
    });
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
