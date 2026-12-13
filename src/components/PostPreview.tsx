import type { CreateResponse } from '../contracts';
import { Music, Play } from 'lucide-react';

/** Instagram cuts a feed caption at about this many characters before "… more". */
export const MORE_CUT = 125;

/** Pure: the caption as Instagram shows it before "… more" (the first lines, cut on a word). */
export function beforeMore(caption: string, cut = MORE_CUT): { shown: string; more: boolean } {
  const flat = caption.trim().replace(/\n{2,}/g, '\n');
  // At most two lines show before "more", and at most `cut` characters, cut on a word.
  let shown = flat.split('\n').slice(0, 2).join('\n');
  if (shown.length > cut) shown = shown.slice(0, cut + 1).replace(/\s+\S*$/, '');
  shown = shown.trimEnd();
  return { shown, more: shown.length < flat.length };
}

/** The cover text, as you will put it on the visual. */
function coverText(pkg: CreateResponse): string {
  if (pkg.kind === 'reel') return pkg.cards[0]?.text ?? pkg.hooks[0]?.line ?? '';
  if (pkg.kind === 'image') return pkg.textOnImage;
  if (pkg.kind === 'carousel') return pkg.slides[0]?.text ?? '';
  return '';
}

/**
 * How the post will look in the feed: the cover with its text, and the caption up to "… more".
 * The background is a stand-in for your clip or photo; the words and their place are the point.
 */
export function PostPreview({ pkg, caption, handle }: { pkg: CreateResponse; caption?: string; handle: string }) {
  if (pkg.kind === 'story') return null;
  const reel = pkg.kind === 'reel';
  const text = coverText(pkg);
  // The greeting is its own text under the hook (reels written since the split keep it apart).
  const lines = [...text.split('\n'), ...(pkg.kind === 'reel' && pkg.greeting ? [pkg.greeting] : [])].filter((l) => l.trim());
  const cap = caption ? beforeMore(caption) : null;
  const firstLine = caption?.split('\n').find((l) => l.trim()) ?? '';
  const firstFits = cap ? cap.shown.startsWith(firstLine.trim()) : true;

  return (
    <section aria-label="Preview" className="fade-in rounded-2xl border border-line bg-card p-3 flex gap-3">
      <div
        className={`relative shrink-0 overflow-hidden rounded-xl ${reel ? 'w-[132px] aspect-[9/16]' : 'w-[150px] aspect-[4/5]'}`}
        style={{ background: 'linear-gradient(165deg, #f9dcc8 0%, #f3c1cf 45%, #b9c3e3 100%)' }}
      >
        {/* Soft light and a little texture, so it reads as a photo, not a flat block. */}
        <div className="absolute inset-0" style={{ background: 'radial-gradient(120% 60% at 70% 20%, rgb(255 255 255 / 0.55), transparent 60%)' }} aria-hidden="true" />
        <div className={`absolute inset-x-2 ${reel ? 'top-[16%]' : 'top-[22%]'} flex flex-col items-center gap-1 text-center`}>
          {lines.map((l, i) => (
            <p
              key={i}
              className={`m-0 text-white leading-snug ${i === 0 ? 'text-[12.5px] font-semibold' : 'text-[11px]'}`}
              style={{ fontFamily: '"Playfair Display", Georgia, serif', textShadow: '0 1px 6px rgb(0 0 0 / 0.35)' }}
            >
              {l}
            </p>
          ))}
        </div>
        {reel && (
          <span className="absolute left-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-md bg-black/35 px-1.5 py-0.5 text-[10px] text-white">
            <Play size={10} aria-hidden="true" /> {pkg.shotPlan.lengthSec}s
          </span>
        )}
        {pkg.kind === 'carousel' && (
          <span className="absolute inset-x-0 bottom-2 flex justify-center gap-1" aria-hidden="true">
            {pkg.slides.map((s) => (
              <span key={s.n} className={`h-1.5 w-1.5 rounded-full ${s.n === 1 ? 'bg-white' : 'bg-white/50'}`} />
            ))}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1 flex flex-col gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-accent">
          {reel ? 'Reel' : pkg.kind === 'carousel' ? `Carousel · ${pkg.slides.length} slides` : 'Photo'} · preview
        </div>
        {cap && (
          <p className="m-0 text-[13px] leading-snug whitespace-pre-line break-words">
            <span className="font-semibold">{handle} </span>
            {cap.shown}
            {cap.more && <span className="text-muted">… more</span>}
          </p>
        )}
        {reel && (
          <div className="flex items-center gap-1.5 text-xs text-muted min-w-0">
            <Music size={12} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{pkg.shotPlan.audio.split('·')[0].trim()}</span>
          </div>
        )}
        {cap && (
          <p className={`m-0 mt-auto text-[11px] ${firstFits ? 'text-good' : 'text-warn'}`}>
            {firstFits ? 'The first line shows in full before "… more".' : 'The first line is cut by "… more": shorten it.'}
          </p>
        )}
        <p className="m-0 text-[11px] text-muted">The colours stand in for your {reel ? 'clip' : 'photo'}.</p>
      </div>
    </section>
  );
}
