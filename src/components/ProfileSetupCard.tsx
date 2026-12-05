import { ExternalLink } from 'lucide-react';
import type { Post } from '../db';
import { saveSettings } from '../db';
import type { Settings } from '../settings';
import { Card, CardHeader } from '../ui';
import { compact } from '../stats';

/**
 * One-time profile jobs that help new visitors follow: pin the 3 best reels, and a story highlight
 * of good-morning wishes people can forward. Disappears once both are ticked.
 */
export function ProfileSetupCard({ posts, settings }: { posts: Post[]; settings: Settings }) {
  const done = settings.profileSetup ?? { pinned: false, highlight: false };
  if (done.pinned && done.highlight) return null;
  const best = posts
    .filter((p) => !p.deleted_at && p.status === 'posted' && p.format !== 'story' && p.stats?.views != null)
    .sort((a, b) => (b.stats!.views ?? 0) - (a.stats!.views ?? 0))
    .slice(0, 3);
  const tick = (key: 'pinned' | 'highlight', value: boolean) => void saveSettings({ ...settings, profileSetup: { ...done, [key]: value } });

  return (
    <Card>
      <CardHeader eyebrow="One time" title="Set up your profile for new visitors" />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={done.pinned} onChange={(e) => tick('pinned', e.target.checked)} />
        <span>
          Pin your 3 best reels to the top of your profile (on each: ⋯ → Pin to your profile).
          {best.length > 0 && (
            <span className="mt-1 flex flex-col gap-1">
              {best.map((p) => (
                <span key={p.id} className="flex items-center gap-2 text-xs text-muted">
                  <span className="min-w-0 flex-1 truncate">
                    {compact(p.stats!.views)} views · {p.firstLine ?? p.theme}
                  </span>
                  {p.permalink?.startsWith('https://') && (
                    <a href={p.permalink} target="_blank" rel="noreferrer" aria-label="Open on Instagram" className="p-1 text-muted">
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>
                  )}
                </span>
              ))}
            </span>
          )}
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={done.highlight} onChange={(e) => tick('highlight', e.target.checked)} />
        <span>Make a "Good morning" story highlight with your 5 to 10 best wishes, so visitors can watch and forward them.</span>
      </label>
    </Card>
  );
}
