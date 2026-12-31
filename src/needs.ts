import type { Post } from './db';
import type { Settings } from './settings';
import { shortLabel } from './dates';
import { nextFestival } from './festivals';
import { recapDue, reviewDue } from './review';
import { dueLabel, openTodos } from './todos';

/**
 * The list behind "When you have time" on Plan: everything that isn't a post or a day, one short
 * line each. Tapping a line opens its card (components/NeedsYou.tsx). Anything new that wants the
 * owner's attention on Plan is a line here, never another card on the screen.
 */
export type NeedId = 'warning' | 'review' | 'todo' | 'festival' | 'account' | 'profile' | 'recap';

export interface Need {
  id: NeedId;
  /** Unique in the list (there can be several warnings). */
  key: string;
  title: string;
  detail?: string;
  /** Late or going wrong: shown in amber. */
  urgent?: boolean;
}

/** Instagram's Account status is checked once a month, in its first week. */
export const accountCheckDue = (today: string, settings: Pick<Settings, 'accountCheck'>) => Number(today.slice(8, 10)) <= 7 && settings.accountCheck !== today.slice(0, 7);

/** A warning's first sentence is its line; the whole of it opens on a tap. */
export function shortWarning(text: string): Pick<Need, 'title' | 'detail'> {
  const end = text.search(/[.:]\s/);
  return end < 0 ? { title: text } : { title: text.slice(0, end + 1).replace(/:$/, '.'), detail: text.slice(end + 1).trim().replace(/^./, (c) => c.toUpperCase()) };
}

/** Pure: the lines for a week. Weeks other than this one only have their own warnings. */
export function needsYou(o: { today: string; thisWeek: boolean; settings: Settings; posts: Post[]; warnings: string[] }): Need[] {
  const { today, settings } = o;
  const out: Need[] = o.warnings.map((w) => ({ id: 'warning', key: w, ...shortWarning(w), urgent: true }));
  if (!o.thisWeek) return out;

  if (reviewDue(today, settings)) out.push({ id: 'review', key: 'review', title: 'Your 2-week review is ready', detail: 'What worked, and changes to consider' });

  const todos = openTodos(settings.todos);
  if (todos.length) {
    const late = todos.filter((t) => dueLabel(t.due, today)?.late).length;
    out.push({ id: 'todo', key: 'todo', title: todos.length === 1 ? todos[0].text : `${todos.length} jobs on your list`, detail: [late ? `${late} late` : '', todos.length > 1 ? `First: ${todos[0].text}` : ''].filter(Boolean).join(' · ') || undefined, urgent: late > 0 });
  }

  // Only while nothing is written for it: once there is a post, the week shows it.
  const fest = nextFestival(today, 21);
  if (fest && !o.posts.some((p) => !p.deleted_at && p.date === fest.date && p.format !== 'story' && p.status !== 'empty')) {
    const when = fest.inDays === 0 ? 'today' : fest.inDays === 1 ? 'tomorrow' : `in ${fest.inDays} days`;
    out.push({ id: 'festival', key: 'festival', title: `${fest.name} is ${when}`, detail: `${shortLabel(fest.date)} · nothing written yet` });
  }

  if (accountCheckDue(today, settings)) out.push({ id: 'account', key: 'account', title: 'Is your page still recommended?', detail: 'A check in Instagram, once a month' });

  const profile = settings.profileSetup ?? { pinned: false, highlight: false };
  const left = Number(!profile.pinned) + Number(!profile.highlight);
  if (left) out.push({ id: 'profile', key: 'profile', title: 'Set up your profile for new visitors', detail: left === 2 ? '2 jobs, one time only' : '1 job left' });

  if (recapDue(today)) out.push({ id: 'recap', key: 'recap', title: 'Your week in numbers', detail: 'Nothing to do, only to read' });
  return out;
}
