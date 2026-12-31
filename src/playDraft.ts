import { openVideo } from './clipReader';
import { drawPicture, drawWords, layOut } from './draftVideo';
import { keptClip } from './draftStore';
import { goTo, loadReelFonts, REEL } from './reelVideo';
import { FPS, markFor, momentAt, timeline, type ReelDraft } from './reelDraft';

/** Plays a whole reel draft at once, drawn the way the video will be, without making the video. */

export type PlayState = 'opening' | 'playing' | 'paused' | 'over';
export interface Player {
  play(): void;
  pause(): void;
  close(): void;
}

interface Open {
  video: HTMLVideoElement | null;
  /** Looked for, found or not. A part whose clip is not here plays on a dark picture. */
  done: boolean;
  close(): void;
}

export function playDraft(
  draft: ReelDraft,
  canvas: HTMLCanvasElement,
  host: HTMLElement | null,
  handle: string,
  bare: boolean,
  on: { state(s: PlayState): void; part(n: number): void; progress(p: number): void },
): Player {
  const { parts, ink } = draft;
  const times = timeline(parts);
  const count = times[times.length - 1].to;
  const long = count / FPS;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const music = draft.sound && draft.soundOn ? new Audio(draft.sound.file) : null;
  const open = new Map<number, Open>();
  let layouts: ReturnType<typeof layOut>[] | null = null;
  let t = 0;
  let last = 0;
  let frame = 0;
  let part = -1;
  let running = false;
  let closed = false;
  let state: PlayState | '' = '';
  const say = (s: PlayState) => {
    if (state !== s) on.state((state = s));
  };

  /** Opens a part's clip, standing at its first picture. */
  function fetchPart(n: number) {
    if (n >= parts.length || open.has(n)) return;
    const mine: Open = { video: null, done: false, close: () => {} };
    open.set(n, mine);
    const { clip, start, speed } = parts[n];
    void (async () => {
      try {
        const file = clip && (await keptClip(clip));
        if (!file || open.get(n) !== mine) return;
        const { video, close } = await openVideo(file, host);
        if (open.get(n) !== mine) return close();
        mine.close = close;
        video.playbackRate = speed;
        await goTo(video, Math.max(0, Math.min(start, video.duration - 0.05))).catch(() => undefined);
        mine.video = video;
      } catch {
        /* this phone cannot open it: the words still play */
      } finally {
        mine.done = true;
      }
    })();
  }
  /** Only the clips on screen and the next one stay open: a phone cannot hold many. */
  function drop(keep: (n: number) => boolean) {
    for (const [n, o] of open) {
      if (keep(n)) continue;
      open.delete(n);
      o.close();
    }
  }
  const hush = () => {
    music?.pause();
    for (const o of open.values()) o.video?.pause();
  };

  function tick(now: number) {
    if (!running || !layouts) return;
    frame = requestAnimationFrame(tick);
    const passed = Math.min(0.1, (now - last) / 1000);
    last = now;
    const { n, into, melt } = momentAt(draft, times, Math.min(count - 1, Math.floor(t * FPS)));
    const shown = into < melt ? [n - 1, n] : [n];
    drop((k) => shown.includes(k) || k === n + 1);
    shown.forEach(fetchPart);
    if (shown.some((k) => !open.get(k)?.done)) {
      hush(); // everything waits for the clip, the music too
      return say('opening');
    }
    say('playing');
    fetchPart(n + 1);
    if (n !== part) on.part((part = n));

    shown.forEach((k, over) => {
      const video = open.get(k)!.video;
      if (video?.paused && !video.ended) void video.play().catch(() => undefined);
      ctx.globalAlpha = over ? (into + 1) / (melt + 1) : 1;
      if (video) drawPicture(ctx, video, video.videoWidth, video.videoHeight, parts[k].shade, layouts![k], ink);
      else {
        ctx.fillStyle = '#1c1a1d';
        ctx.fillRect(0, 0, REEL.width, REEL.height);
      }
    });
    ctx.globalAlpha = 1;
    drawWords(ctx, layouts[n], ink, into / FPS, { seconds: parts[n].seconds, first: n === 0, last: n === parts.length - 1 });

    if (music) {
      // The same ending as in the video: music longer than the reel fades out.
      music.volume = music.duration > long + 0.2 ? Math.max(0, Math.min(1, (long - t) / 1.5)) : 1;
      if (Math.abs(music.currentTime - t) > 0.3 && t < (music.duration || 0)) music.currentTime = t;
      if (music.paused && !music.ended) void music.play().catch(() => undefined);
    }
    on.progress(t / long);
    t += passed;
    if (t >= long) {
      running = false;
      cancelAnimationFrame(frame);
      hush();
      on.progress(1);
      say('over');
    }
  }

  function play() {
    if (running || closed) return;
    if (t >= long) {
      t = 0;
      part = -1;
      drop(() => false);
    }
    running = true;
    last = performance.now();
    if (layouts) frame = requestAnimationFrame(tick);
  }
  function pause() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(frame);
    hush();
    say('paused');
  }
  const hide = () => document.hidden && pause();
  document.addEventListener('visibilitychange', hide);

  say('opening');
  void loadReelFonts().then(() => {
    if (closed) return;
    layouts = parts.map((p) => layOut(ctx, bare ? { ...p, lines: [] } : p, markFor(draft, p), bare ? '' : handle, draft.markEach));
    last = performance.now();
    if (running) frame = requestAnimationFrame(tick);
  });
  play();

  return {
    play,
    pause,
    close() {
      closed = true;
      running = false;
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', hide);
      hush();
      music?.removeAttribute('src');
      drop(() => false);
    },
  };
}
