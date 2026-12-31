import { useEffect } from 'react';
import type { CreateResponse } from '../contracts';
import { loadReelFonts } from '../reelVideo';

/** The words as they will stand on the video or the pictures. The colours stand in for your own clip or photo. */
export function CoverWords({ pkg }: { pkg: CreateResponse }) {
  useEffect(() => {
    void loadReelFonts();
  }, []);
  const frames =
    pkg.kind === 'reel'
      ? pkg.cards.map((c, i) => ({ text: c.text, under: i === 0 ? pkg.greeting : undefined, note: pkg.cards.length > 1 ? `${c.from} to ${c.to} seconds` : '' }))
      : pkg.kind === 'image'
        ? [{ text: pkg.textOnImage, under: undefined, note: '' }]
        : pkg.kind === 'carousel'
          ? pkg.slides.map((s) => ({ text: s.text, under: undefined, note: `${s.n} of ${pkg.slides.length}` }))
          : [];
  const many = frames.length > 1;
  return (
    <div role="group" aria-label={pkg.kind === 'reel' ? 'Words on the video' : 'Words on the pictures'} className={`flex gap-3 ${many ? 'overflow-x-auto snap-x snap-mandatory -mx-4 px-4 pb-1' : ''}`}>
      {frames.map((f, i) => (
        <div
          key={i}
          className={`relative shrink-0 snap-center overflow-hidden rounded-2xl aspect-[5/4] p-6 flex flex-col items-center justify-center gap-3 text-center text-white ${many ? 'w-[86%]' : 'w-full'}`}
          style={{ background: 'linear-gradient(180deg, #5a6da8 0%, #b97fa0 52%, #dfa98a 100%)', fontFamily: 'Merriweather, Georgia, serif', textShadow: '0 1px 8px rgb(0 0 0 / 0.35)' }}
        >
          <p className={`m-0 leading-snug whitespace-pre-line break-words ${f.text.length > 140 ? 'text-base' : f.text.length > 70 ? 'text-lg' : 'text-[22px]'}`}>{f.text}</p>
          {f.under && <p className="m-0 text-[15px]">{f.under}</p>}
          {f.note && (
            <span className="absolute right-3 bottom-3 rounded-md bg-black/40 px-2 py-0.5 text-xs" style={{ fontFamily: 'inherit', textShadow: 'none' }}>
              {f.note}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
