import type { Post } from './db';
import type { Insight } from './analytics';
import { lineOf } from './screenText';

/** Numbers in three lines: people, the best post, and what to do more of. */
export interface InShort {
  people: { text: string; under: string; tone: 'good' | 'bad' | 'muted' };
  best: { text: string; under: string } | null;
  more: { text: string; under: string; tone: 'good' | 'muted' };
}

export function inShort(x: {
  days: number;
  followers: number | null;
  change: number | null;
  best: { post: Post; views: string; ratio: number | null } | null;
  /** What stands out in the period, and in the last 90 days when the period is too short to tell. */
  now: Insight[];
  longer: Insight[];
}): InShort {
  const n = (v: number) => Math.abs(v).toLocaleString('en-IN');
  const { change, followers } = x;
  const total = followers != null ? `${n(followers)} followers now` : 'The count shows once your numbers load';
  const people: InShort['people'] =
    change == null
      ? { text: followers != null ? `${n(followers)} followers` : 'Not known yet', under: followers != null ? 'What changed shows after the next morning count' : total, tone: 'muted' }
      : change === 0
        ? { text: `No change in followers in ${x.days} days`, under: total, tone: 'muted' }
        : { text: `${n(change)} follower${Math.abs(change) === 1 ? '' : 's'} ${change > 0 ? 'gained' : 'lost'} in ${x.days} days`, under: total, tone: change > 0 ? 'good' : 'bad' };

  const best = x.best && {
    text: lineOf(x.best.post) ?? x.best.post.theme,
    under: `${x.best.views} views${x.best.ratio != null ? `, ${x.best.ratio.toFixed(1)}× your usual` : ''}`,
  };

  const good = (list: Insight[]) => list.find((i) => i.tone === 'good');
  const win = good(x.now);
  const late = win ? undefined : good(x.longer);
  const pick = win ?? late;
  // "Calm posts: 1.3× your usual across 9 posts"
  const cut = pick ? pick.text.lastIndexOf(': ') : -1;
  const more: InShort['more'] = pick
    ? { text: pick.text.slice(0, cut), under: `${pick.text.slice(cut + 2)}${late ? ', in the last 90 days' : ''}`, tone: 'good' }
    : { text: 'Keep the mix as it is', under: 'Nothing clearly beats your usual yet', tone: 'muted' };
  return { people, best, more };
}
