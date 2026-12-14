import type { Post } from '../db';
import { explainPost } from '../why';
import { Card, CardHeader } from '../ui';
import { compact } from '../stats';
import { Thumb } from './Thumb';
import { lineOf } from '../screenText';

/** The comparison with your usual: the main reason, the numbers side by side, and what was different. */
export function WhyPanel({ post, posts }: { post: Post; posts: Post[] }) {
  const w = explainPost(post, posts);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-raised/50 p-3 min-w-0">
      <p className="m-0 text-[13px] leading-snug font-medium">{w.summary}</p>
      {w.drivers.length > 0 && (
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="text-muted">
              <th className="text-left font-medium py-1 pr-2">Measure</th>
              <th className="text-right font-medium py-1 px-1">This post</th>
              <th className="text-right font-medium py-1 pl-1">Your usual</th>
            </tr>
          </thead>
          <tbody>
            {w.drivers.map((d) => (
              <tr key={d.key} className="border-t border-line">
                <td className="py-1 pr-2">{d.label}</td>
                <td
                  className={`py-1 px-1 text-right tabular-nums font-semibold ${
                    d.ratio == null ? '' : d.ratio >= 1.2 ? 'text-good' : d.ratio <= 0.8 ? 'text-warn' : ''
                  }`}
                >
                  {d.key === 'views' ? compact(Number(d.value.replace(/,/g, ''))) : d.value}
                </td>
                <td className="py-1 pl-1 text-right tabular-nums text-muted">{d.key === 'views' ? compact(Number(d.usual.replace(/,/g, ''))) : d.usual}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {w.traits.length > 0 && (
        <ul className="m-0 pl-4 flex flex-col gap-1 text-xs text-ink-soft">
          {w.traits.map((t) => (
            <li key={t} className="break-words">
              {t}
            </li>
          ))}
        </ul>
      )}
      {w.compared > 0 && <p className="m-0 text-[11px] text-muted">Compared with {w.compared} of your posts from within 60 days.</p>}
    </div>
  );
}

/** Numbers: your best recent post against usual, and why. */
export function StandoutCard({ post, posts }: { post: Post; posts: Post[] }) {
  return (
    <Card tone="good">
      <div className="flex gap-3 items-start min-w-0">
        <Thumb igId={post.igId} format={post.format} size={64} />
        <div className="flex-1 min-w-0">
          <CardHeader eyebrow="Your standout lately" title={lineOf(post) ?? post.theme} />
        </div>
      </div>
      <WhyPanel post={post} posts={posts} />
    </Card>
  );
}
