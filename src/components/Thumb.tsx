import { useState } from 'react';
import { Clapperboard, GalleryHorizontal, Image as ImageIcon } from 'lucide-react';
import { useThumbs } from '../thumbs';

const ICON = { reel: Clapperboard, image: ImageIcon, carousel: GalleryHorizontal } as const;

/**
 * A post's picture from Instagram, or a calm placeholder with its format icon when there is none
 * yet (not posted, not pulled, or the address expired).
 */
export function Thumb({ igId, format = 'reel', size = 56, className = '' }: { igId?: string; format?: string; size?: number; className?: string }) {
  const thumbs = useThumbs();
  const [broken, setBroken] = useState(false);
  const url = igId ? thumbs[igId] : undefined;
  const Icon = ICON[format as keyof typeof ICON] ?? Clapperboard;
  const box = { width: size, height: Math.round(size * (format === 'reel' ? 16 / 9 : 5 / 4) * 0.62) };
  if (url && !broken) {
    return <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`shrink-0 rounded-lg object-cover bg-raised ${className}`} style={box} />;
  }
  return (
    <span className={`shrink-0 rounded-lg bg-raised text-muted flex items-center justify-center ${className}`} style={box} aria-hidden="true">
      <Icon size={Math.round(size / 3)} />
    </span>
  );
}
