import { useEffect, useRef } from 'react';

/**
 * The phone's Back button. Every screen you open on top of another (a tab other than Plan, a post, a
 * sheet, Settings) is one step in the browser's history, so Back closes the last one. On Plan, Back
 * leaves Socia as before.
 */
export interface Hist {
  readonly state: unknown;
  pushState(state: unknown, unused: string): void;
  go(steps: number): void;
}
interface Layer {
  close: () => void;
}

const stepOf = (state: unknown): number => {
  const n = (state as { socia?: unknown } | null)?.socia;
  return typeof n === 'number' && n > 0 ? n : 0;
};

/** Pure but for `hist`. `later` runs once the screen has settled: one sheet closing as another opens is no step at all. */
export function makeBack(hist: Hist, later: (run: () => void) => void) {
  let layers: Layer[] = [];
  let depth = stepOf(hist.state); // steps of ours in the history; some may be left from before a reload
  let planned = false;
  let moving = false; // we asked the browser to go back ourselves

  function settle() {
    planned = false;
    if (moving) return;
    while (depth < layers.length) hist.pushState({ socia: ++depth }, '');
    if (depth > layers.length) {
      moving = true;
      hist.go(layers.length - depth);
    }
  }
  function plan() {
    if (planned) return;
    planned = true;
    later(settle);
  }
  if (depth) plan();

  return {
    /** A screen opened. Returns what to call when it is gone, however it was closed. */
    add(close: () => void): () => void {
      const layer = { close };
      layers.push(layer);
      plan();
      return () => {
        if (!layers.includes(layer)) return;
        layers = layers.filter((l) => l !== layer);
        plan();
      };
    },
    /** The browser moved in its history (popstate). */
    moved(state: unknown) {
      depth = stepOf(state);
      if (moving) moving = false;
      else while (layers.length > depth) layers.pop()!.close();
      if (layers.length !== depth) plan();
    },
  };
}

let shared: ReturnType<typeof makeBack> | null = null;
function back() {
  if (!shared) {
    const made = makeBack(window.history, (run) => setTimeout(run, 0));
    window.history.scrollRestoration = 'manual'; // the browser would put a screen where the one before it was
    window.addEventListener('popstate', (e) => made.moved(e.state));
    shared = made;
  }
  return shared;
}

/** While `open`, the phone's Back button calls `close` instead of leaving Socia. */
export function useBack(open: boolean, close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => (open ? back().add(() => latest.current()) : undefined), [open]);
}
