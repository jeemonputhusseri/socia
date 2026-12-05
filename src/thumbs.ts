import { useSyncExternalStore } from 'react';
import { authHeaders, canCallServer } from './api';

/**
 * Post pictures from Instagram, keyed by Instagram post id. Kept on this device and fetched again
 * after 12 hours (Instagram's picture addresses expire after a few days).
 */
const KEY = 'socia.thumbs';
const MAX_AGE = 12 * 3_600_000;

interface State {
  at: number;
  thumbs: Record<string, string>;
}

function load(): State {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null;
    if (v && typeof v.at === 'number' && v.thumbs) return v;
  } catch {
    /* none kept */
  }
  return { at: 0, thumbs: {} };
}

let state = load();
let loading = false;
const listeners = new Set<() => void>();

export function useThumbs(): Record<string, string> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state.thumbs,
  );
}

export async function loadThumbs(force = false): Promise<void> {
  if (loading || !canCallServer()) return;
  if (!force && Date.now() - state.at < MAX_AGE && Object.keys(state.thumbs).length) return;
  loading = true;
  try {
    const res = await fetch('/api/thumbs', { headers: authHeaders() });
    if (!res.ok) return;
    const body = (await res.json()) as { thumbs?: Record<string, string> };
    if (!body.thumbs) return;
    state = { at: Date.now(), thumbs: body.thumbs };
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* not kept, still shown */
    }
    listeners.forEach((l) => l());
  } catch {
    /* pictures are a nice-to-have */
  } finally {
    loading = false;
  }
}
