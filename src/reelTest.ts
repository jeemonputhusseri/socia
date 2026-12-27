import { canMakeReels, drawReel, drawWords, loadReelFonts, makeReel, REEL } from './reelVideo';

/** The trial page for the reel maker (reel-test.html). Remove both once it is in Create, or is dropped. */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('source');
const canvas = $<HTMLCanvasElement>('canvas');
const result = $<HTMLVideoElement>('result');
const make = $<HTMLButtonElement>('make');
const [clip, line, greeting] = [$<HTMLInputElement>('clip'), $<HTMLTextAreaElement>('line'), $<HTMLInputElement>('greeting')];
const words = document.createElement('canvas');
let clipUrl = '';
let resultUrl = '';
let file: File | null = null;
let busy = false;

function say(text: string, bad = false) {
  $('status').textContent = text;
  $('status').className = bad ? 'bad' : '';
}

function opened(el: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((yes, no) => {
    const timer = setTimeout(() => no(new Error('The clip took too long to open.')), 15_000);
    el.addEventListener(event, () => (clearTimeout(timer), yes()), { once: true });
    el.addEventListener('error', () => (clearTimeout(timer), no(new Error('This phone cannot open that clip.'))), { once: true });
  });
}

function preview() {
  if (busy) return;
  drawWords(words, { line: line.value, greeting: greeting.value, handle: '@life.is.beautiful_._' });
  drawReel(canvas.getContext('2d', { alpha: false })!, video, words);
}

clip.addEventListener('change', async () => {
  const picked = clip.files?.[0];
  if (!picked || busy) return;
  make.disabled = true;
  $('done').hidden = true;
  say('Opening the clip…');
  try {
    URL.revokeObjectURL(clipUrl);
    clipUrl = URL.createObjectURL(picked);
    const ready = opened(video, 'loadeddata');
    video.src = clipUrl;
    video.load();
    await ready;
    if (!video.videoWidth || !Number.isFinite(video.duration)) throw new Error('This phone cannot open that clip.');
    $('stage').hidden = false;
    $('picked').textContent = 'Pick another clip';
    $('about').textContent =
      `${video.duration.toFixed(1)} seconds, ${video.videoWidth} x ${video.videoHeight}.` +
      (video.duration > REEL.longest + 0.05 ? ` The first ${REEL.longest} seconds are used.` : '') +
      (Math.abs(video.videoWidth / video.videoHeight - 9 / 16) > 0.02 ? ' It is not a tall reel shape, so the edges are cut.' : '');
    $('about').hidden = false;
    preview();
    const able = await canMakeReels();
    make.disabled = !able;
    say(able ? '' : 'This browser cannot make videos. Try Chrome.', !able);
  } catch (e) {
    say((e as Error).message, true);
  }
});
line.addEventListener('input', preview);
greeting.addEventListener('input', preview);

make.addEventListener('click', async () => {
  if (busy) return;
  preview();
  busy = true;
  const locked = [make, clip, line, greeting];
  const bar = $<HTMLProgressElement>('bar');
  for (const el of locked) el.disabled = true;
  $('done').hidden = true;
  bar.hidden = false;
  bar.value = 0;
  say('Making it. Stay on this page.');
  const lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
  try {
    const began = performance.now();
    const made = await makeReel(video, canvas, words, (part) => (bar.value = part));
    const took = (performance.now() - began) / 1000;
    const d = new Date();
    const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    file = new File([made.blob], `reel-${day}.mp4`, { type: 'video/mp4' });
    URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(file);
    const ready = opened(result, 'loadedmetadata');
    result.src = resultUrl;
    await ready;
    const save = $<HTMLAnchorElement>('save');
    save.href = resultUrl;
    save.download = file.name;
    $('share').hidden = !navigator.canShare?.({ files: [file] });
    $('facts').textContent =
      `${result.videoWidth} x ${result.videoHeight}, ${result.duration.toFixed(1)} seconds, ${(file.size / 1e6).toFixed(1)} MB. ` +
      `${made.pictures} pictures at ${made.fps} a second. Made in ${took.toFixed(0)} seconds.`;
    $('done').hidden = false;
    say('Done.');
  } catch (e) {
    say((e as Error).message || 'It did not work. Please try again.', true);
  } finally {
    void lock?.release();
    busy = false;
    bar.hidden = true;
    for (const el of locked) el.disabled = false;
  }
});

$('share').addEventListener('click', async () => {
  try {
    if (file) await navigator.share({ files: [file] });
  } catch (e) {
    if ((e as Error).name !== 'AbortError') say('Sharing did not work here. Save it, then open it in Instagram.', true);
  }
});

// The text is drawn with these fonts, so draw it again once they are here.
void loadReelFonts().then(preview);
