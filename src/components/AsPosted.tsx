import { ExternalLink } from 'lucide-react';
import type { Post } from '../db';
import { Card, CardHeader, CopyButton } from '../ui';
import { compact } from '../stats';
import { Thumb } from './Thumb';

/** Same text, ignoring spacing and line breaks. */
const norm = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** What actually went out on Instagram: the picture, the caption as posted (edits included) and its numbers. */
export function AsPosted({ post }: { post: Post }) {
  const caption = post.postedCaption ?? post.caption;
  const edited = !!post.postedCaption && !!post.caption && norm(post.postedCaption) !== norm(post.caption);
  const s = post.stats;
  return (
    <Card>
      <CardHeader title="As posted" right={caption ? <CopyButton text={caption} /> : undefined} />
      <div className="flex gap-3 items-start">
        <Thumb igId={post.igId} format={post.format} size={96} />
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          {s ? (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
              <Num v={compact(s.views)} label="views" />
              <Num v={compact(s.reach)} label="reach" />
              <Num v={compact(s.shares)} label="shares" />
              <Num v={compact(s.saves)} label="saves" />
              {s.follows != null && <Num v={`+${s.follows}`} label="follows" />}
            </div>
          ) : (
            <p className="m-0 text-xs text-muted">Numbers arrive after the next pull.</p>
          )}
          {post.permalink?.startsWith('https://') && (
            <a href={post.permalink} target="_blank" rel="noreferrer" className="self-start inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl text-xs text-muted border border-line">
              <ExternalLink size={14} aria-hidden="true" />
              Open on Instagram
            </a>
          )}
        </div>
      </div>
      {edited && <p className="m-0 text-xs text-info">You changed the caption on Instagram. This is the posted version; Socia’s original is below.</p>}
      {caption ? (
        <p className="m-0 text-[13px] leading-relaxed whitespace-pre-line break-words">{caption}</p>
      ) : (
        <p className="m-0 text-xs text-muted">The posted caption arrives with the next pull.</p>
      )}
    </Card>
  );
}

function Num({ v, label }: { v: string; label: string }) {
  return (
    <span>
      <strong className="font-semibold">{v}</strong> <span className="text-muted">{label}</span>
    </span>
  );
}
