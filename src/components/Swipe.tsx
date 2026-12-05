import { useRef, useState, type ReactNode } from 'react';

/**
 * Swipe left to act (for example, Skip a comment). The button stays for anyone who doesn't swipe;
 * vertical scrolling is left alone.
 */
export function Swipe({ children, onSwipe, label }: { children: ReactNode; onSwipe: () => void; label: string }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; horizontal?: boolean } | null>(null);
  const limit = 96;
  return (
    <div className="relative overflow-hidden rounded-xl">
      <div className="absolute inset-y-0 right-0 flex items-center pr-4 text-xs font-semibold text-muted" aria-hidden="true" style={{ opacity: Math.min(1, -dx / limit) }}>
        {label} ←
      </div>
      <div
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: start.current ? 'none' : 'transform 180ms ease-out' }}
        onTouchStart={(e) => {
          start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchMove={(e) => {
          const s = start.current;
          if (!s) return;
          const mx = e.touches[0].clientX - s.x;
          const my = e.touches[0].clientY - s.y;
          if (s.horizontal === undefined && (Math.abs(mx) > 10 || Math.abs(my) > 10)) s.horizontal = Math.abs(mx) > Math.abs(my);
          if (s.horizontal) setDx(Math.min(0, Math.max(-140, mx)));
        }}
        onTouchEnd={() => {
          const go = dx <= -limit;
          start.current = null;
          setDx(go ? -400 : 0);
          if (go) setTimeout(onSwipe, 150);
        }}
      >
        {children}
      </div>
    </div>
  );
}
