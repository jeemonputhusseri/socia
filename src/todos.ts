import { daysBetween, shortLabel } from './dates';

/**
 * Your own jobs outside Socia (profile changes, housekeeping), ticked off on Plan. Kept in Settings,
 * so they sync between devices. Seeded jobs have fixed ids, so seeding twice adds nothing.
 */
export interface Todo {
  id: string;
  text: string;
  /** One more line of how or why. */
  detail?: string;
  /** Text to paste somewhere (a bio), with a Copy button. */
  copy?: string;
  /** YYYY-MM-DD, IST. */
  due?: string;
  doneAt?: string | null;
  /** Hidden for good (a job you added and no longer want). */
  deletedAt?: string | null;
}

/** From the deep study (19 Dec 2026) and the open housekeeping jobs. */
export const STUDY_TODOS: Todo[] = [
  {
    id: 'study-name',
    text: 'Change the name field on your profile',
    detail: 'The name field is searchable: people search "good morning quotes" and "life quotes". Instagram allows two name changes in 14 days, so change it once.',
    copy: 'Life is Beautiful | Good Morning & Life Quotes ☀️',
    due: '2026-12-20',
  },
  {
    id: 'study-bio',
    text: 'Change the bio to three lines that promise something',
    copy: 'Good morning wishes and gentle life quotes ☀️\nHope, calm and little joys ☕🌸\n61K of us starting the day gently 🤍',
    due: '2026-12-20',
  },
  {
    id: 'study-pin',
    text: 'Pin your three best reels, in place of the old images',
    detail: '"Each day is a canvas…" (Jan 2024, about 3.7M views), "You deserve joy without any reason" (Apr 2025) and "Little by little, day by day…" (Jul 2025).',
    due: '2026-12-20',
  },
  {
    id: 'study-link',
    text: 'Take the link out of the bio',
    detail: 'It got 1 tap in 28 days. Leave it empty until the Good Morning Club channel exists.',
    due: '2026-12-20',
  },
  {
    id: 'study-ai-label',
    text: 'Check the AI label on your last 12 reels',
    detail: 'From now on, turn on "Add AI label" for every AI-made reel.',
    due: '2026-12-20',
  },
  {
    id: 'study-pull',
    text: 'Pull now, in Settings',
    detail: 'Fills the follows and unfollows card and the follows per 1,000 row on Numbers.',
    due: '2026-12-20',
  },
  {
    id: 'study-plan-week',
    text: 'Plan my week for 21 to 27 Dec',
    detail: 'It now makes Wednesday and Sunday remakes, one cup scene at most, and adds the follow line.',
    due: '2026-12-20',
  },
  {
    id: 'study-schedule',
    text: "Schedule next week's reels in Instagram, between 6:30 and 7:15am",
    detail: 'On-time reels got 3,851 median views, late ones 2,167. Schedule each the night before.',
    due: '2026-12-20',
  },
  {
    id: 'house-passcode',
    text: 'Delete APP_PASSCODE in Netlify',
    detail: 'Site configuration, then Environment variables. Sign-in has replaced it.',
  },
  {
    id: 'house-anthropic',
    text: 'Add ANTHROPIC_API_KEY in Netlify, so Claude writes for Socia',
    detail: 'Create the key at console.anthropic.com (API keys), add some credit under Billing, then paste it in Netlify: Site configuration, then Environment variables. Redeploy once.',
    due: '2026-12-20',
  },
  {
    id: 'house-discovery',
    text: 'Add IG_DISCOVERY_TOKEN in Netlify, so Engage reads other pages\' posts',
    detail:
      'Link @life.is.beautiful_._ to a Facebook Page (Instagram: Accounts Center). In the same Meta app, open Graph API Explorer, choose "Get User Access Token" with instagram_basic, instagram_manage_insights, pages_show_list and pages_read_engagement, then tap the ⓘ, Open in Access Token Tool, Extend Access Token. Paste that long token (it starts with "EA") in Netlify as IG_DISCOVERY_TOKEN and redeploy. Your IG_TOKEN stays as it is. It lasts about 60 days; when it runs out, Engage says so and screenshots still work.',
    due: '2026-12-27',
  },
  {
    id: 'house-discovery-renew',
    text: 'Renew IG_DISCOVERY_TOKEN, so Engage keeps reading other pages',
    detail:
      'The token made on 20 Dec runs out around 18 Feb. In Graph API Explorer, Get User Access Token with instagram_basic, instagram_manage_insights, pages_show_list, pages_read_engagement and business_management, then tap ⓘ, Open in Access Token Tool, Extend Access Token. Paste it over IG_DISCOVERY_TOKEN in Netlify and redeploy. Check /api/health?comments=1 says readingPages ok.',
    due: '2027-02-10',
  },
  {
    id: 'house-token',
    text: 'Refresh the Instagram token',
    detail: 'It runs out around 25 Jan. Without it, the pulls and comments stop.',
    due: '2027-01-20',
  },
];

/** Seeded jobs no longer needed: Google billing went with the move to Claude (19 Dec 2026). */
export const RETIRED_TODOS = ['house-billing'];

/** Pure: adds seeded jobs this list doesn't have yet (by id), keeping everything already there,
 *  puts away retired ones not yet done, and gives open seeded jobs their current wording. */
export function withTodos(list: Todo[] | undefined, seeds: Todo[] = STUDY_TODOS): Todo[] {
  const have = new Set((list ?? []).map((t) => t.id));
  const at = new Date().toISOString();
  const seeded = new Map(seeds.map((s) => [s.id, s]));
  const kept = (list ?? []).map((t) => {
    if (t.doneAt || t.deletedAt) return t;
    if (RETIRED_TODOS.includes(t.id)) return { ...t, deletedAt: at };
    // An open seeded job takes the current wording (its text, detail and copy can't be edited in the app).
    const s = seeded.get(t.id);
    return s ? { ...t, text: s.text, detail: s.detail, copy: s.copy, due: s.due } : t;
  });
  return [...kept, ...seeds.filter((s) => !have.has(s.id))];
}

/** Pure: the open jobs, soonest due first (no date last, then in list order). */
export function openTodos(list: Todo[] | undefined): Todo[] {
  return (list ?? [])
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => !t.doneAt && !t.deletedAt)
    .sort((a, b) => (a.t.due ?? '9999').localeCompare(b.t.due ?? '9999') || a.i - b.i)
    .map(({ t }) => t);
}

/** Pure: "Today", "Tomorrow", "By Sun 20 Dec", or "2 days late". */
export function dueLabel(due: string | undefined, today: string): { text: string; late: boolean } | null {
  if (!due) return null;
  const d = daysBetween(today, due);
  if (d < 0) return { text: `${-d} ${d === -1 ? 'day' : 'days'} late`, late: true };
  if (d === 0) return { text: 'Today', late: false };
  if (d === 1) return { text: 'Tomorrow', late: false };
  return { text: `By ${shortLabel(due)}`, late: false };
}
