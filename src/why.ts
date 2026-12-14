import type { Post } from './db';
import { daysBetween, WEEKDAYS, weekdayOf } from './dates';
import { median } from './analytics';
import { festivalOn } from './festivals';
import { scoreHook } from './hooks';
import { lineOf } from './screenText';

/**
 * Why did a post do well (or not)? Compares it with your usual: other posts of the same kind
 * within 60 days, on the numbers Instagram ranks by, and lists what was different about it.
 * Pure, and it runs on the phone with your own data.
 */

export interface Driver {
  key: 'views' | 'shares' | 'watch' | 'saves' | 'likes' | 'follows';
  label: string;
  value: string;
  usual: string;
  /** This post divided by usual (null when either is missing). */
  ratio: number | null;
}

export interface Why {
  verdict: 'standout' | 'above' | 'usual' | 'below' | 'unknown';
  /** One plain sentence: the main reason, from the numbers. */
  summary: string;
  drivers: Driver[];
  /** What was different about this post, in words. */
  traits: string[];
  compared: number;
}

const per1k = (n: number | null | undefined, views: number | null | undefined) => (n != null && views ? (n / views) * 1000 : null);
const fmt = (n: number | null, digits = 1) => (n == null ? '–' : n >= 100 ? Math.round(n).toLocaleString('en-IN') : n.toFixed(digits));
const isReel = (p: Post) => p.format === 'reel';

/** Posts to compare with: the same kind, with numbers, within 60 days, not this one. */
export function usualSet(post: Post, posts: Post[]): Post[] {
  return posts.filter(
    (p) => p.id !== post.id && !p.deleted_at && p.status === 'posted' && p.stats?.views != null && isReel(p) === isReel(post) && Math.abs(daysBetween(p.date, post.date)) <= 60,
  );
}

export function explainPost(post: Post, posts: Post[]): Why {
  const s = post.stats;
  const others = usualSet(post, posts);
  if (!s || s.views == null) return { verdict: 'unknown', summary: 'Numbers arrive after the next pull.', drivers: [], traits: [], compared: 0 };
  if (others.length < 3) {
    return { verdict: 'unknown', summary: `Needs at least 3 other ${isReel(post) ? 'reels' : 'posts'} with numbers to compare with (has ${others.length}).`, drivers: [], traits: [], compared: others.length };
  }

  const med = (f: (p: Post) => number | null | undefined) => median(others.map(f).filter((n): n is number => n != null));
  const usualViews = med((p) => p.stats!.views);
  const rows: [Driver['key'], string, number | null, number | null, string][] = [
    ['views', 'Views', s.views, usualViews, ''],
    ['shares', 'Shares per 1,000 views', per1k(s.shares, s.views), med((p) => per1k(p.stats?.shares, p.stats?.views)), ''],
    ['watch', 'Average watch time', s.watchMs != null ? s.watchMs / 1000 : null, med((p) => (p.stats?.watchMs != null ? p.stats.watchMs / 1000 : null)), 's'],
    ['saves', 'Saves per 1,000 views', per1k(s.saves, s.views), med((p) => per1k(p.stats?.saves, p.stats?.views)), ''],
    ['likes', 'Likes per 1,000 views', per1k(s.likes, s.views), med((p) => per1k(p.stats?.likes, p.stats?.views)), ''],
    ['follows', 'Follows per 1,000 views', per1k(s.follows, s.views), med((p) => per1k(p.stats?.follows, p.stats?.views)), ''],
  ];
  const drivers: Driver[] = rows
    .filter(([, , v]) => v != null)
    .map(([key, label, v, u, unit]) => ({ key, label, value: `${fmt(v)}${unit}`, usual: `${fmt(u)}${unit}`, ratio: v != null && u ? v / u : null }));

  const viewsRatio = usualViews ? s.views / usualViews : null;
  const verdict: Why['verdict'] = viewsRatio == null ? 'unknown' : viewsRatio >= 2 ? 'standout' : viewsRatio >= 1.2 ? 'above' : viewsRatio <= 0.8 ? 'below' : 'usual';

  return { verdict, summary: summarise(verdict, viewsRatio, drivers), drivers, traits: traitsOf(post, others), compared: others.length };
}

const x = (r: number) => `${r.toFixed(1)}×`;

function summarise(verdict: Why['verdict'], viewsRatio: number | null, drivers: Driver[]): string {
  const signals = drivers.filter((d) => d.key !== 'views' && d.ratio != null);
  const byRatio = [...signals].sort((a, b) => b.ratio! - a.ratio!);
  const best = byRatio[0];
  const worst = byRatio[byRatio.length - 1];
  const reason: Record<string, string> = {
    shares: 'people sent it to others, which is how Instagram decides to show a reel to people who don’t follow you',
    watch: 'people kept watching, the signal Instagram weighs most',
    saves: 'people saved it to come back to',
    likes: 'people who saw it liked it',
    follows: 'it turned viewers into followers',
  };
  if (verdict === 'standout' || verdict === 'above') {
    const head = `${x(viewsRatio!)} your usual views.`;
    if (best && best.ratio! >= 1.15) return `${head} The main reason: ${best.label.toLowerCase()} was ${x(best.ratio!)} usual, so ${reason[best.key]}.`;
    return `${head} Its rates were close to usual, so it most likely reached more people early (a good time, a festival, or a share by a bigger account).`;
  }
  if (verdict === 'below') {
    const head = `${x(viewsRatio!)} your usual views.`;
    if (worst && worst.ratio! <= 0.85) return `${head} The main reason: ${worst.label.toLowerCase()} was only ${x(worst.ratio!)} usual.`;
    return `${head} Its rates were close to usual, so Instagram simply showed it to fewer people at the start; the hook or the first second is the usual cause.`;
  }
  return 'Close to your usual on views.';
}

function traitsOf(post: Post, others: Post[]): string[] {
  const out: string[] = [];
  const share = (f: (p: Post) => boolean) => others.filter(f).length;

  // Hook
  const hook = lineOf(post);
  if (hook) {
    const words = hook.split(/\s+/).filter(Boolean).length;
    const score = scoreHook(hook).score;
    const usualScore = median(others.filter((p) => lineOf(p)).map((p) => scoreHook(lineOf(p)!).score));
    out.push(`Hook: ${words} words, scored ${score}${usualScore != null ? ` (your usual ${Math.round(usualScore)})` : ''}. "${hook}"`);
  }
  // Time
  const usualTimes = others.map((p) => p.time.slice(0, 2));
  const myHour = post.time.slice(0, 2);
  const sameHour = usualTimes.filter((h) => h === myHour).length;
  out.push(`Posted ${WEEKDAYS[weekdayOf(post.date)]} at ${post.time}${sameHour < others.length / 2 ? ` (most of your others went out around ${mode(usualTimes)}:00)` : ''}.`);
  // Theme
  if (post.theme && post.theme !== 'Untagged') {
    const same = share((p) => p.theme === post.theme);
    out.push(same ? `Theme "${post.theme}" (${same} other post${same > 1 ? 's' : ''} with it).` : `Theme "${post.theme}", which none of your other recent posts used.`);
  }
  // Ask
  if (post.caption && /(send this to your|^for your)\b/im.test(post.caption)) out.push('Written for someone ("For your …"): made to be forwarded.');
  else if (post.ask) out.push(`Ask: ${post.ask === 'send' ? 'For someone…' : post.ask === 'save' ? 'Save this for…' : 'other'}.`);
  // Remake, festival, format
  if (post.remakeOf) out.push('A remake of a past winner.');
  const fest = festivalOn(post.date);
  if (fest) out.push(`Posted on ${fest.name}: festival greetings get forwarded.`);
  // Visual
  const pkg = post.pkg as unknown as { kind?: string; shotPlan?: { clips?: { look: string }[] }; cards?: { text: string }[] } | undefined;
  const look = pkg?.shotPlan?.clips?.[0]?.look;
  if (look) out.push(`Visual: ${look}.`);
  return out;
}

function mode(list: string[]): string {
  const counts = new Map<string, number>();
  for (const v of list) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/** The best post of the last `days` days, by views against usual (for the Numbers card). */
export function standout(posts: Post[], today: string, days = 30): Post | null {
  const recent = posts.filter((p) => !p.deleted_at && p.status === 'posted' && p.stats?.views != null && daysBetween(p.date, today) <= days && daysBetween(p.date, today) >= 0);
  let best: Post | null = null;
  let bestRatio = 0;
  for (const p of recent) {
    const others = usualSet(p, posts);
    const u = median(others.map((o) => o.stats!.views!));
    if (others.length < 3 || !u) continue;
    const r = p.stats!.views! / u;
    if (r > bestRatio) [best, bestRatio] = [p, r];
  }
  return bestRatio >= 1.2 ? best : null;
}
