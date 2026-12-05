import { useEffect, useRef, useState } from 'react';

/**
 * Pull down from the top of the page to refresh, as in most phone apps. Returns how far the
 * pull has gone (1 = far enough to refresh on release) and whether a refresh is running.
 */
export function usePullToRefresh(onRefresh: () => Promise<unknown> | void, distance = 80): { pull: number; refreshing: boolean } {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<number | null>(null);
  const latest = useRef(onRefresh);
  latest.current = onRefresh;
  const pulled = useRef(0);

  useEffect(() => {
    const down = (e: TouchEvent) => {
      start.current = window.scrollY <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    };
    const move = (e: TouchEvent) => {
      if (start.current == null) return;
      const dy = e.touches[0].clientY - start.current;
      pulled.current = dy > 0 && window.scrollY <= 0 ? Math.min(dy / distance, 1.3) : 0;
      setPull(pulled.current);
    };
    const up = async () => {
      const go = pulled.current >= 1;
      start.current = null;
      pulled.current = 0;
      setPull(0);
      if (!go) return;
      setRefreshing(true);
      try {
        await latest.current();
      } finally {
        setRefreshing(false);
      }
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up);
    window.addEventListener('touchcancel', up);
    return () => {
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', up);
    };
  }, [distance]);

  return { pull, refreshing };
}
