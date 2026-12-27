import type { Post } from './db';
import { daysBetween } from './dates';

/**
 * One house look on every post (so the page is recognisable) and a subject that changes (so no
 * two posts in a row look alike). The look stays in the video prompt template; the subject comes
 * from this bank, least recently used first. `key` is the word that shows a past post used it.
 *
 * The 19 Dec 2026 study: 8 of the last 22 covers were a cup by a window, and covers had grown
 * 27% less colourful than early 2025, with five times more beige. So the look asks for rich
 * colour and contrast, and the rotation keeps cup-or-window scenes to one a week and sends the
 * other days outdoors, under sky or sunlight.
 */
export interface Scene {
  key: string;
  scene: string;
}

export const HOUSE_LOOK =
  'Rich, warm colour with clear contrast: deep shadows, bright highlights, never washed-out beige or grey. One clear subject, large and just below the middle of the frame, very slow calm camera, no people or hands, the upper half simple and uncluttered for the text.';

/** The on-screen text looks the same on every post too: people recognise a page by its type. */
export const TEXT_STYLE =
  'Merriweather Bold, Poppins SemiBold or Quicksand Bold, large, up to four fifths of the frame wide. White or a light tint with a soft dark shadow; on a pale clip, a deep colour that goes with it. Centred in the upper half, two to four short lines, still, and on screen from the very first frame.';

export const SCENE_BANK: Scene[] = [
  { key: 'coffee', scene: 'a steaming cup of coffee on a wooden windowsill' },
  { key: 'chai', scene: 'a glass of chai beside an open book on a balcony' },
  { key: 'garden table', scene: 'a cup of coffee on a garden table in bright morning sun, flowers behind' },
  { key: 'jasmine', scene: 'white jasmine flowers on a branch against a blue morning sky' },
  { key: 'rose', scene: 'a pink rose in a garden, sunlight catching its petals' },
  { key: 'sunflower', scene: 'sunflowers swaying in a field at sunrise' },
  { key: 'lotus', scene: 'a lotus opening on a still pond' },
  { key: 'bougainvillea', scene: 'pink bougainvillea spilling over a white wall under a blue sky' },
  { key: 'marigold', scene: 'marigolds and a small diya on a doorstep in the morning sun' },
  { key: 'dew', scene: 'dew drops on green leaves catching the sunrise' },
  { key: 'hills', scene: 'mist lifting off green hills at sunrise' },
  { key: 'sea', scene: 'gentle waves on an empty beach at sunrise' },
  { key: 'butterfly', scene: 'a butterfly resting on a flower in a sunny garden' },
  { key: 'birds', scene: 'birds flying across a bright orange sunrise sky' },
  { key: 'plants', scene: 'potted plants on a balcony as the sun comes up' },
  { key: 'path', scene: 'a quiet garden path with light through the trees' },
  { key: 'lake', scene: 'the sun rising over a still lake, its light on the water' },
  { key: 'wildflowers', scene: 'a meadow of wildflowers moving in the morning breeze' },
  { key: 'clouds', scene: 'soft clouds drifting across a clear blue morning sky' },
  { key: 'palm', scene: 'palm leaves swaying against a warm sunrise sky' },
  { key: 'tree', scene: 'a lone tree on a green hill with the sun rising behind it' },
  { key: 'road', scene: 'an empty country road lined with trees at sunrise' },
  { key: 'kettle', scene: 'steam curling from a kettle in a sunlit kitchen' },
  { key: 'rain', scene: 'raindrops sliding down a window, a garden softly blurred behind' },
];

/** The bank before 19 Dec 2026; a saved bank made only of these gets the new one. */
export const OLD_SCENE_KEYS = ['coffee', 'chai', 'jasmine', 'rose', 'sunflower', 'lotus', 'bougainvillea', 'marigold', 'dew', 'rain', 'hills', 'sea', 'butterfly', 'birds', 'kettle', 'plants', 'curtain', 'path'];

/** Scenes that are a drink or a window, the look the feed had too much of: one a week at most. */
const CUP_OR_WINDOW = /\b(cups?|mugs?|glass of|chai|coffee|tea|kettle|kitchen|windows?|windowsill|curtains?)\b/i;
export const isCupOrWindow = (scene: string) => CUP_OR_WINDOW.test(scene);

/** Scenes under the open sky or in sunlight outdoors (and not a cup or a window). */
const OUTDOOR = /\b(sky|sunrise|sun|sunlight|field|meadow|beach|sea|waves|hills?|garden|pond|lake|wall|doorstep|path|trees?|balcony|road|clouds?)\b/i;
export const isOutdoor = (scene: string) => OUTDOOR.test(scene) && !isCupOrWindow(scene);

/** What recent posts showed: the clip descriptions and image prompts of their packages. */
export function recentLooks(posts: Post[], today: string, days = 30, skipToday = false): string[] {
  return posts
    .filter((p) => !p.deleted_at && p.pkg && Math.abs(daysBetween(p.date, today)) <= days && !(skipToday && p.date === today))
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((p) => {
      const pkg = p.pkg as unknown as { kind: string; shotPlan?: { clips: { look: string }[] }; prompt?: string; slides?: { prompt: string }[] };
      if (pkg.kind === 'reel') return pkg.shotPlan?.clips.map((c) => c.look.slice(0, 160)) ?? [];
      if (pkg.kind === 'image') return pkg.prompt ? [pkg.prompt.slice(0, 160)] : [];
      if (pkg.kind === 'carousel') return (pkg.slides ?? []).slice(0, 1).map((s) => s.prompt.slice(0, 160));
      return [];
    })
    .slice(0, 20);
}

/**
 * Pure: the subject for a post. A theme that names a subject (coffee, flowers) keeps it, using the
 * least recent of its scenes; any other theme goes outdoors. A cup-or-window scene is left out when
 * one is already within 6 days (`week`: what posts in those days showed), so there is one a week at
 * most. `extra` holds subjects already picked in the same Plan my week run (all in that week).
 */
export function pickScene(theme: string, looks: string[], date: string, extra: string[] = [], bank = SCENE_BANK, week: string[] = []): string {
  const text = [...looks, ...extra].join(' ').toLowerCase();
  const uses = (s: Scene) => text.split(s.key).length - 1;
  const t = theme.toLowerCase();
  const cupThisWeek = [...week, ...extra].some(isCupOrWindow);
  const themed = bank.filter(
    (s) =>
      t.includes(s.key) ||
      (/flower/.test(t) && /jasmine|rose|sunflower|lotus|bougainvillea|marigold|butterfly|wildflower/.test(s.key)) ||
      // Coffee Monday rotates through the morning drinks, so it isn't the same cup every week.
      (/coffee|tea/.test(t) && /coffee|chai|kettle|garden table/.test(s.key)),
  );
  const allowed = (pool: Scene[]) => (cupThisWeek ? pool.filter((s) => !isCupOrWindow(s.scene)) : pool);
  const outdoor = bank.filter((s) => isOutdoor(s.scene));
  const pool = [allowed(themed), outdoor, allowed(bank), bank].find((p) => p.length)!;
  const fewest = Math.min(...pool.map(uses));
  const choices = pool.filter((s) => uses(s) === fewest);
  const n = Math.abs(daysBetween('2026-01-01', date));
  return choices[n % choices.length].scene;
}
