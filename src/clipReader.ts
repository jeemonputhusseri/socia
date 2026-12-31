import { indexOf } from './mp4Read';
import { goTo } from './reelVideo';

/** Gives a clip's pictures one after the other, going forward only. */
export interface ClipReader {
  /** The picture at this moment of the clip. It is only good until the next call. */
  at(seconds: number): Promise<{ picture: CanvasImageSource; width: number; height: number }>;
  close(): void;
}

/** Opens a clip in a <video> that sits in the page (`host`): a phone may not load one that is nowhere. */
export function openVideo(file: Blob, host?: HTMLElement | null): Promise<{ video: HTMLVideoElement; close: () => void }> {
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  const url = URL.createObjectURL(file);
  const close = () => {
    video.removeAttribute('src');
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
  };
  host?.append(video);
  return new Promise((yes, no) => {
    const fail = (why: string) => {
      clearTimeout(timer);
      video.onerror = video.onloadeddata = null;
      close();
      no(new Error(why));
    };
    const timer = setTimeout(() => fail('A clip took too long to open.'), 15_000);
    video.onerror = () => fail('This phone cannot open that clip.');
    video.onloadeddata = () => {
      if (!video.videoWidth || !Number.isFinite(video.duration)) return fail('This phone cannot open that clip.');
      clearTimeout(timer);
      video.onerror = video.onloadeddata = null;
      yes({ video, close });
    };
    video.src = url;
    video.load();
  });
}

/** Straight from the file, in order. Null when this file or this browser cannot do it. */
async function decoded(file: Blob, from: number): Promise<ClipReader | null> {
  if (typeof VideoDecoder === 'undefined') return null;
  const index = await indexOf(file).catch(() => null);
  if (!index) return null;
  const { samples } = index;
  const config: VideoDecoderConfig = { codec: index.codec, description: index.avcC, codedWidth: index.width, codedHeight: index.height };
  if (!(await VideoDecoder.isConfigSupported(config).catch(() => null))?.supported) return null;

  // From the last full picture before the start.
  let next = 0;
  samples.forEach((s, i) => {
    if (s.key && s.time <= from + 1e-3) next = i;
  });
  const ready: VideoFrame[] = [];
  let failed: Error | undefined;
  let ended = false;
  let wake = () => {};
  let skip = from; // pictures wholly before the start are let go at once
  const decoder = new VideoDecoder({
    output: (frame) => {
      const last = ready[ready.length - 1];
      if (last && ready.length === 1 && frame.timestamp / 1e6 <= skip) ready.shift()!.close();
      ready.push(frame);
      wake();
    },
    error: (e) => {
      failed ??= e;
      wake();
    },
  });
  decoder.ondequeue = () => wake();
  const news = () => new Promise<void>((yes) => (wake = yes));

  const reader: ClipReader = {
    async at(seconds) {
      const T = Math.round(seconds * 1e6) + 500;
      skip = seconds;
      for (;;) {
        if (failed) throw new Error('A clip could not be read. Try another clip.');
        while (ready.length > 1 && ready[1].timestamp <= T) ready.shift()!.close();
        // The next picture is known to be later, or there is none.
        if (ready.length > 1 || (ready.length === 1 && (ended || ready[0].timestamp > T))) {
          return { picture: ready[0], width: ready[0].displayWidth, height: ready[0].displayHeight };
        }
        if (ended) throw new Error('A clip could not be read. Try another clip.');
        if (next < samples.length) {
          if (decoder.decodeQueueSize < 6) {
            const s = samples[next++];
            const data = await file.slice(s.at, s.at + s.size).arrayBuffer();
            if (decoder.state !== 'configured') continue; // failed meanwhile
            decoder.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(s.time * 1e6), data }));
          } else await news();
        } else {
          await decoder.flush().catch((e) => (failed ??= e as Error));
          ended = true;
        }
      }
    },
    close() {
      ready.forEach((f) => f.close());
      ready.length = 0;
      if (decoder.state !== 'closed') decoder.close();
    },
  };
  try {
    decoder.configure(config);
    await reader.at(from); // proves that it works before the reel counts on it
    return reader;
  } catch {
    reader.close();
    return null;
  }
}

export async function readClip(file: Blob, from: number, host?: HTMLElement | null): Promise<ClipReader> {
  const fast = await decoded(file, from);
  if (fast) return fast;
  const { video, close } = await openVideo(file, host);
  return {
    async at(seconds) {
      await goTo(video, Math.max(0, Math.min(seconds + 0.001, video.duration - 0.001)));
      return { picture: video, width: video.videoWidth, height: video.videoHeight };
    },
    close,
  };
}
