import type { Post } from './db';
import { daysBetween } from './dates';

/**
 * One house look on every post (so the page is recognisable) and a subject that changes (so no
 * two posts in a row look alike). The look stays in the video prompt template; the subject comes
 * from this bank, least recently used first. `key` is the word that shows a past post used it.
 */
export interface Scene {
  key: string;
  scene: string;
}

export const HOUSE_LOOK =
  'Soft early-morning light, natural colours, shallow depth of field, very slow calm camera, no people or hands, the upper third soft and empty for the text.';

/** The on-screen text looks the same on every post too: people recognise a page by its type. */
export const TEXT_STYLE =
  'One soft serif font on every post (Playfair Display or similar), white with a light shadow, centred in the upper third, at most two lines per card, same size every time.';

export const SCENE_BANK: Scene[] = [
  { key: 'coffee', scene: 'a steaming cup of coffee on a wooden windowsill' },
  { key: 'chai', scene: 'a glass of chai beside an open book on a balcony' },
  { key: 'jasmine', scene: 'white jasmine flowers in a small brass bowl' },
  { key: 'rose', scene: 'a single pink rose in a glass of water by a window' },
  { key: 'sunflower', scene: 'sunflowers swaying in a field at sunrise' },
  { key: 'lotus', scene: 'a lotus opening on a still pond' },
  { key: 'bougainvillea', scene: 'pink bougainvillea spilling over a white wall' },
  { key: 'marigold', scene: 'marigolds and a small diya on a doorstep' },
  { key: 'dew', scene: 'dew drops on green leaves catching the light' },
  { key: 'rain', scene: 'raindrops sliding down a window, a garden softly blurred behind' },
  { key: 'hills', scene: 'mist lifting off green hills at sunrise' },
  { key: 'sea', scene: 'gentle waves on an empty beach at sunrise' },
  { key: 'butterfly', scene: 'a butterfly resting on a flower' },
  { key: 'birds', scene: 'birds on a wire against a pastel sunrise sky' },
  { key: 'kettle', scene: 'steam curling from a kettle in a sunlit kitchen' },
  { key: 'plants', scene: 'potted plants on a balcony as the sun comes up' },
  { key: 'curtain', scene: 'a white curtain moving in a soft morning breeze' },
  { key: 'path', scene: 'a quiet garden path with light through the trees' },
];

/** What recent posts showed: the clip descriptions and image prompts of their packages. */
export function recentLooks(posts: Post[], today: string, days = 30): string[] {
  return posts
    .filter((p) => !p.deleted_at && p.pkg && Math.abs(daysBetween(p.date, today)) <= days)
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
 * least recent of its scenes; otherwise the least recently used scene overall. `extra` holds
 * subjects already picked in the same Plan my week run.
 */
export function pickScene(theme: string, looks: string[], date: string, extra: string[] = [], bank = SCENE_BANK): string {
  const text = [...looks, ...extra].join(' ').toLowerCase();
  const uses = (s: Scene) => text.split(s.key).length - 1;
  const t = theme.toLowerCase();
  const themed = bank.filter(
    (s) =>
      t.includes(s.key) ||
      (/flower/.test(t) && /jasmine|rose|sunflower|lotus|bougainvillea|marigold|butterfly/.test(s.key)) ||
      // Coffee Monday rotates through the morning drinks, so it isn't the same cup every week.
      (/coffee|tea/.test(t) && /coffee|chai|kettle/.test(s.key)),
  );
  const pool = themed.length ? themed : bank;
  const fewest = Math.min(...pool.map(uses));
  const choices = pool.filter((s) => uses(s) === fewest);
  const n = Math.abs(daysBetween('2026-01-01', date));
  return choices[n % choices.length].scene;
}
