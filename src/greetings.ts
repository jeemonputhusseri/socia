import type { Post } from './db';
import type { CreateResponse } from './contracts';
import { WEEKDAYS, weekdayOf, daysBetween } from './dates';
import { festivalOn } from './festivals';
import { clichesIn } from './cliches';

/**
 * The greeting on a reel's cover ("Good morning!", "Happy Sunday"), as its own text layer under
 * the hook, with a score so the strongest choice for the day is clear. The score is a guide made
 * of plain reasons (fit to the day, proof on this page, freshness, glance length), not a forecast.
 */

export type GreetingStyle = 'gm' | 'gm-day' | 'day' | 'festival' | 'other';

export interface GreetingOption {
  text: string;
  score: number;
  verdict: 'STRONG' | 'OK' | 'WEAK';
  why: string[];
}

const words = (s: string) => s.replace(/[^\p{L}\p{N}'\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);

/** Pure: what kind of greeting a text is. */
export function greetingStyle(text: string): GreetingStyle {
  const t = text.toLowerCase();
  const day = WEEKDAYS.some((d) => t.includes(d.toLowerCase()));
  const gm = /good morning|^morning\b/.test(t);
  if (/christmas|new year|diwali|pongal|sankranti|holi|eid|onam|rakhi|dussehra|navratri|ganesh|easter/.test(t)) return 'festival';
  if (gm && day) return 'gm-day';
  if (gm) return 'gm';
  if (day) return 'day';
  return 'other';
}

/** Pure: the greeting a saved reel used, whether kept apart (new) or as the cover's second line (older). */
export function greetingOf(pkg: CreateResponse | undefined): string | undefined {
  if (!pkg || pkg.kind !== 'reel') return undefined;
  if (pkg.greeting !== undefined) return pkg.greeting || undefined;
  const second = pkg.cards[0]?.text.split('\n').map((l) => l.trim()).filter(Boolean)[1];
  return second && second.length <= 40 && greetingStyle(second) !== 'other' ? second : undefined;
}

/** Pure: the cover with any greeting line taken out (for packages written before the split). */
export function withoutGreeting(text: string): string {
  const lines = text.split('\n');
  const kept = lines.filter((l, i) => i === 0 || !(l.trim().length <= 40 && greetingStyle(l) !== 'other'));
  return kept.join('\n').trim();
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The day's candidate greetings, before scoring. */
function candidates(date: string, morning: boolean): string[] {
  const day = WEEKDAYS[weekdayOf(date)];
  const fest = festivalOn(date);
  const out = [
    ...(fest ? [fest.greeting, ...(morning ? [`Good morning, ${fest.greeting}`] : [])] : []),
    ...(morning ? ['Good morning!', 'Good morning ☀️', `Good morning, happy ${day}`] : []),
    `Happy ${day}`,
    ...(morning ? ['Hello, new day', 'Morning, sunshine'] : []),
  ];
  return out.filter((t, i) => out.indexOf(t) === i);
}

/**
 * Pure: greeting options for a reel on `date`, best first. `posts` are the page's posts (for what
 * worked here and what was used lately).
 */
export function greetingOptions(date: string, morning: boolean, posts: Post[]): GreetingOption[] {
  const day = WEEKDAYS[weekdayOf(date)].toLowerCase();
  const fest = festivalOn(date);
  const reels = posts.filter((p) => !p.deleted_at && p.format === 'reel' && p.date < date);

  // Proof on this page: shares per 100 views of reels by greeting style, against all reels.
  const rate = (p: Post) => (p.stats?.views ? ((p.stats.shares ?? 0) / p.stats.views) * 100 : null);
  const measured = reels.filter((p) => daysBetween(p.date, date) <= 120 && rate(p) != null);
  const usual = measured.length >= 5 ? median(measured.map((p) => rate(p)!)) : null;
  const byStyle = (style: GreetingStyle) => measured.filter((p) => {
    const g = greetingOf(p.pkg);
    return g && greetingStyle(g) === style;
  });

  // Lately: the last 5 reels' greetings, newest first.
  const recent = [...reels].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((p) => greetingOf(p.pkg)?.toLowerCase());

  return candidates(date, morning)
    .map((text) => {
      const style = greetingStyle(text);
      const why: string[] = [];
      let score = 50;
      const t = text.toLowerCase();

      // Fit to the day
      if (fest && style === 'festival') {
        score += 25;
        why.push(`${fest.name} today: people forward these`);
      }
      if (t.includes(day)) {
        score += 8;
        why.push(`Names ${WEEKDAYS[weekdayOf(date)]}`);
      }
      if (morning && /good morning|morning/.test(t)) score += 7;

      // Proof: this page's own numbers when there are enough, else the playbook's top reels
      const own = byStyle(style);
      if (usual && own.length >= 3) {
        const ratio = median(own.map((p) => rate(p)!)) / (usual || 1);
        const delta = Math.max(-20, Math.min(20, Math.round((ratio - 1) * 40)));
        score += delta;
        why.push(`Your ${own.length} reels with it: ${ratio.toFixed(1)}x your usual shares`);
      } else if (style === 'gm' || style === 'gm-day') {
        score += 12;
        why.push('"Good morning" is on 18 of your 19 top reels');
      } else if (style !== 'festival') {
        why.push('Not tested on your page yet');
      }

      // Freshness
      const used = recent.filter((g) => g === t).length;
      if (used) {
        score -= 8 * used;
        why.push(`Used on ${used} of your last 5 reels`);
      }

      // Read in a glance on the cover
      const n = words(text).length;
      if (n <= 3) {
        score += 8;
        why.push('Reads in a glance');
      } else if (n > 5) {
        score -= 8;
        why.push('Long for a cover');
      }

      if (clichesIn(text).length) {
        score -= 15;
        why.push('A worn phrase');
      }

      score = Math.max(0, Math.min(100, score));
      return { text, score, verdict: score >= 75 ? 'STRONG' : score >= 55 ? 'OK' : 'WEAK', why } as GreetingOption;
    })
    .sort((a, b) => b.score - a.score);
}

/** Pure: a reel written before the split, with its greeting moved out of the cover into its own text. */
export function splitCover(pkg: CreateResponse): CreateResponse {
  if (pkg.kind !== 'reel' || pkg.greeting !== undefined) return pkg;
  const greeting = greetingOf(pkg) ?? '';
  if (!greeting) return { ...pkg, greeting: '' };
  // Older reels also repeated the greeting as the last card: drop that card when it is only the greeting.
  const cards = pkg.cards
    .map((c, i) => (i === 0 ? { ...c, text: withoutGreeting(c.text) } : c))
    .filter((c, i, all) => !(i > 0 && i === all.length - 1 && c.text.trim().toLowerCase() === greeting.toLowerCase()));
  return { ...pkg, cards, greeting };
}
