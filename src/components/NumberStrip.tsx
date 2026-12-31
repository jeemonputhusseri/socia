import { cardTones } from '../ui/Card';
import type { Post } from '../db';
import type { Settings } from '../settings';
import { keyNumbers, useFollowers } from '../keyNumbers';
import { compact } from '../stats';

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('en-IN')}`;

/** How the page does, in one line on top of Plan. A tap opens Numbers. */
export function NumberStrip({ posts, settings, today, onOpen }: { posts: Post[]; settings: Settings; today: string; onOpen: () => void }) {
  const n = keyNumbers(posts, useFollowers(), settings, today);
  if (n.followers == null && !n.posts) return null; // nothing heard from Instagram yet
  const cells: { label: string; value: string; under: string; tone?: string }[] = [
    {
      label: 'Followers',
      value: n.followers != null ? n.followers.toLocaleString('en-IN') : '–',
      under: n.followerChange != null ? `${signed(n.followerChange)} in a week` : 'Change shows soon',
      tone: !n.followerChange ? undefined : n.followerChange > 0 ? 'text-good' : 'text-bad',
    },
    { label: 'Views', value: compact(n.views), under: n.posts === 1 ? '1 post, 7 days' : `${n.posts} posts, 7 days` },
    { label: 'This week', value: `${n.reels.made} of ${n.reels.planned} reels`, under: `${n.photos.made} of ${n.photos.planned} posts` },
  ];
  return (
    <button type="button" onClick={onOpen} aria-label={`Your numbers. ${cells.map((c) => `${c.label}: ${c.value}, ${c.under}`).join('. ')}. Open Numbers`} className={`w-full rounded-2xl border px-3 py-3 grid grid-cols-3 gap-2 text-left cursor-pointer ${cardTones.default}`}>
      {cells.map((c) => (
        <span key={c.label} className="min-w-0">
          <span className="block text-[13px] text-muted">{c.label}</span>
          <span className="block text-base font-semibold leading-snug tabular-nums whitespace-nowrap">{c.value}</span>
          <span className={`block text-[13px] leading-snug ${c.tone ?? 'text-muted'}`}>{c.under}</span>
        </span>
      ))}
    </button>
  );
}
