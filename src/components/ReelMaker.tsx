import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Clapperboard, Pencil, Play, Search, X } from 'lucide-react';
import type { FoundClip, ReelPackage } from '../contracts';
import { Button, Card, CardHeader } from '../ui';
import { splitCover } from '../greetings';
import { todayIST } from '../dates';
import { NO_NEED, pickInk, together, veilFor, type Ink, type Shadow } from '../ink';
import { keepUsed, MOST_CLIPS } from '../clips';
import { FindClips } from './FindClips';
import { InkChoice, ShadowChoice } from './InkChoice';
import { NameChoice, NameHandle, NameSpotControls } from './NameSpot';
import { SafeRange } from './SafeRange';
import { boxFor, NAME_SIZE, widthOf, type NameSpot } from '../nameSpot';
import type { PickedClip } from '../postDraft';
import { MOVE_KEYS, MOVES, SAFE, type Move } from '../reelDraft';
import { useKept } from '../kept';
import { ALL_IN, canMakeReels, drawReel, drawWords, factsOf, fitCards, goTo, keepLook, layersOf, loadReelFonts, LOOK_KEYS, LOOKS, makeReel, needsOf, REEL, savedLook, shares, versionInk, wordless, wordsAt, type Look } from '../reelVideo';

interface Clip {
  id: number;
  url: string;
  video: HTMLVideoElement;
  start: number;
  /** Where it was found; nothing for a clip from the phone. */
  from?: FoundClip;
}
interface Made {
  key: string;
  url: string;
  file: File;
  facts: string;
}

let nextId = 1;
const tall = (v: HTMLVideoElement) => Math.abs(v.videoWidth / v.videoHeight - 9 / 16) < 0.02;

/** Opens a picked file far enough to show its first picture. */
function openClip(file: File, from?: FoundClip): Promise<Clip> {
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  const url = URL.createObjectURL(file);
  return new Promise((yes, no) => {
    const fail = (why: string) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      no(new Error(why));
    };
    const timer = setTimeout(() => fail('The clip took too long to open.'), 15_000);
    video.onerror = () => fail('This phone cannot open that clip.');
    video.onloadeddata = () => {
      if (!video.videoWidth || !Number.isFinite(video.duration)) return fail('This phone cannot open that clip.');
      clearTimeout(timer);
      yes({ id: nextId++, url, video, start: 0, from });
    };
    video.src = url;
    video.load();
  });
}

/** Keeps a clip's video in the page, behind the picture: a phone may not load one that is nowhere. */
function Behind({ video }: { video: HTMLVideoElement }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    video.className = 'absolute inset-0 w-full h-full object-cover';
    box.current?.append(video);
    return () => video.remove();
  }, [video]);
  return <div ref={box} aria-hidden="true" />;
}

/**
 * The finished reel, made on the phone: find free clips or pick your own (or the film day's shots), and the
 * package's words go on them with their timings. Or no words, to finish it in Instagram's Edits app. Nothing is uploaded, and the video is not kept in Socia.
 */
export default function ReelMaker({ pkg, handle, editor, onFull, onMade, onNext }: { pkg: ReelPackage; handle: string; /** The boxes to change the words on the video. */ editor: ReactNode; /** Opens it in the editor for reel drafts, with these clips. */ onFull: (clips: PickedClip[]) => Promise<void>; /** The post's page keeps the video. */ onMade: (file: File, facts: string, bare: boolean) => void; /** To posting. */ onNext: () => void }) {
  const [clips, setClips] = useState<Clip[]>([]);
  const [part, setPart] = useState<number | null>(null); // how much is made; null when not making
  const [message, setMessage] = useState('');
  const [made, setMade] = useState<Made | null>(null);
  const [look, setLook] = useState(savedLook);
  const [ink, setInk] = useState<Ink | null>(null); // null: Socia picks it from the clips
  const [shadow, setShadow] = useKept<Shadow>('shadow', 'strong'); // also next time, and for photos
  const [hard, setHard] = useState(false); // to read, without a shadow
  const [seen, setSeen] = useState<{ of: string; ink: Ink } | null>(null); // the pick, and the clips it was made from
  const [name, setName] = useKept<{ at: 'under' | 'free' | 'off'; spot: NameSpot }>('name-reel', { at: 'under', spot: { x: 0.5, y: 0.6, turn: 0 } }); // where the page's name goes, also next time
  const [finding, setFinding] = useState(false);
  const [bare, setBare] = useState(false); // no words on it: they are added in Edits
  const [move, setMove] = useKept<Move>('move-reel', 'none'); // how the words come in, also next time
  const [opening, setOpening] = useState(false); // the full editor
  const [writing, setWriting] = useState(false); // the boxes with the words are open
  const show = useRef<(() => void) | null>(null); // plays the words coming in, over the first picture
  const wanted = useRef(false); // a tap on an animation shows it, once it is drawn
  const playing = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const small = useRef<Partial<Record<Look, HTMLCanvasElement | null>>>({}); // the three versions to choose from
  const stop = useRef<AbortController | null>(null);
  const urls = useRef(new Set<string>());
  const busy = part !== null;

  const cut = JSON.stringify(clips.map((c) => [c.id, c.start]));
  const picked = versionInk(look, seen?.ink ?? 'plain-light');
  const shown = ink ?? picked;
  const text = useMemo(() => {
    const p = splitCover(pkg) as ReelPackage; // older reels keep the greeting inside the first card
    const words = { cards: p.cards, greeting: p.greeting ?? '', handle: handle && name.at !== 'off' ? `@${handle}` : '', spot: name.at === 'free' ? name.spot : null };
    return { ...(bare ? { cards: [], greeting: '', handle: '', spot: null } : words), look, ink: shown, shadow, move: bare || !MOVE_KEYS.includes(move) ? 'none' : move };
  }, [pkg, handle, look, shown, bare, name, shadow, move]);
  const seconds = shares(clips.map((c) => c.video.duration));
  const total = seconds.reduce((a, b) => a + b, 0);
  const key = JSON.stringify([text, cut]);
  const ready = made?.key === key ? made : null;

  // Leaving the screen stops the work and lets the clips go.
  useEffect(
    () => () => {
      stop.current?.abort();
      urls.current.forEach((u) => URL.revokeObjectURL(u));
      urls.current.clear();
    },
    [],
  );

  // The first picture in each version, drawn again when the clip, its start or the words change.
  useEffect(() => {
    const first = clips[0];
    if (!first || busy) return;
    let old = false;
    void (async () => {
      await Promise.all([loadReelFonts(), new Promise((r) => setTimeout(r, 120))]); // not again for every letter you type
      if (old) return;
      const layer = document.createElement('canvas');
      const words = wordsAt(fitCards(text.cards, total), text.greeting, total, 0, text.look); // the first card: the same words in each version
      // The colour is picked once for all versions, from as far down as any of them goes.
      const lowest = Math.max(...LOOK_KEYS.map((l) => drawWords(layer, words, text.handle, l, text.ink, text.spot)));
      const start = Math.min(first.start, first.video.duration - seconds[0]);
      const needs = [];
      for (const [i, c] of clips.entries()) {
        needs.push(await needsOf({ video: c.video, start: Math.min(c.start, c.video.duration - seconds[i]), seconds: seconds[i] }, lowest).catch(() => NO_NEED));
        if (old) return;
      }
      const pick = pickInk(needs);
      setSeen((s) => (s?.of === cut && s.ink === pick ? s : { of: cut, ink: pick }));
      await goTo(first.video, start).catch(() => undefined);
      if (old) return;
      const full = Object.assign(document.createElement('canvas'), { width: REEL.width, height: REEL.height });
      const ctx = full.getContext('2d', { alpha: false })!;
      for (const l of LOOK_KEYS) {
        const own = ink ?? versionInk(l, pick);
        const end = drawWords(layer, words, text.handle, l, own, text.spot, text.shadow, 1, text.move === 'none' ? undefined : { move: text.move, coming: ALL_IN });
        drawReel(ctx, first.video, layer, { amount: wordless(text) || text.shadow === 'none' ? 0 : veilFor(needs[0], own), end, ink: own });
        if (l === text.look) setHard(veilFor(together(needs), own) > 0.04);
        for (const to of [small.current[l], l === text.look ? canvas.current : null]) to?.getContext('2d', { alpha: false })?.drawImage(full, 0, 0, to.width, to.height);
        if (l !== text.look || text.move === 'none') continue;
        // The same first picture without its words, for them to come in over.
        const under = Object.assign(document.createElement('canvas'), { width: REEL.width, height: REEL.height });
        layer.width = 1; // empties it
        drawReel(under.getContext('2d', { alpha: false })!, first.video, layer, { amount: text.shadow === 'none' ? 0 : veilFor(needs[0], own), end, ink: own });
        const cards = fitCards(text.cards, total);
        const at = layersOf({ ...text, ink: own }, cards, total);
        const until = Math.min(total, cards[0]?.to ?? 1);
        const whole = Object.assign(document.createElement('canvas'), { width: REEL.width, height: REEL.height });
        whole.getContext('2d', { alpha: false })!.drawImage(full, 0, 0);
        show.current = () => {
          cancelAnimationFrame(playing.current);
          const began = performance.now();
          const tick = (now: number) => {
            const time = (now - began) / 1000;
            if (old) return;
            const done = time >= until * 0.75;
            const words = done ? null : at(Math.max(0.001, time), 0.6);
            // Also on the small picture of this version: the large one may be out of sight.
            for (const to of [canvas.current, small.current[l]]) {
              const on = to?.getContext('2d', { alpha: false });
              if (!to || !on) continue;
              on.drawImage(done ? whole : under, 0, 0, to.width, to.height);
              if (words) on.drawImage(words, 0, 0, to.width, to.height);
            }
            if (done) return;
            playing.current = requestAnimationFrame(tick);
          };
          playing.current = requestAnimationFrame(tick);
        };
      }
      if (wanted.current) show.current?.();
      wanted.current = false;
    })();
    return () => {
      old = true;
      show.current = null;
      cancelAnimationFrame(playing.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key holds the words, the clips and their starts
  }, [key, busy]);

  async function add(files: { file: File; from?: FoundClip }[]) {
    setMessage(files.length ? 'Opening…' : '');
    let problem = '';
    for (const { file, from } of files) {
      try {
        const clip = await openClip(file, from);
        urls.current.add(clip.url);
        setClips((list) => [...list, clip]);
      } catch (e) {
        problem = (e as Error).message;
      }
    }
    if (!problem && files.length && !(await canMakeReels())) problem = 'This browser cannot make videos. Try Chrome.';
    setMessage(problem);
  }

  function drop(clip: Clip) {
    URL.revokeObjectURL(clip.url);
    urls.current.delete(clip.url);
    setClips((list) => list.filter((c) => c !== clip));
  }
  const moveUp = (i: number) => setClips((list) => list.map((c, k) => (k === i - 1 ? list[i] : k === i ? list[i - 1] : c)));
  const setStart = (clip: Clip, start: number) => setClips((list) => list.map((c) => (c.id === clip.id ? { ...c, start } : c)));

  async function make() {
    if (busy || !canvas.current) return;
    const work = new AbortController();
    stop.current = work;
    setMessage('');
    setPart(0);
    const lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
    try {
      const shots = clips.map((c, i) => ({ video: c.video, start: Math.min(c.start, c.video.duration - seconds[i]), seconds: seconds[i] }));
      const reel = await makeReel(shots, text, canvas.current, (p) => setPart(p), work.signal);
      if (work.signal.aborted) return;
      if (made) {
        URL.revokeObjectURL(made.url);
        urls.current.delete(made.url);
      }
      // The time in the name keeps a second try apart from the first one on the phone.
      const file = new File([reel.blob], `reel-${todayIST()}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.mp4`, { type: 'video/mp4' });
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      keepUsed(clips.flatMap((c) => (c.from ? [c.from.id] : [])));
      const facts = factsOf(reel);
      setMade({ key, url, file, facts });
      onMade(file, facts, bare);
    } catch (e) {
      if (!work.signal.aborted) setMessage((e as Error).message || 'It did not work. Please try again.');
    } finally {
      void lock?.release();
      setPart(null);
    }
  }

  const picker = (label: string) => (
    <label
      className={`relative inline-flex items-center justify-center gap-2 min-h-11 rounded-xl px-4 text-sm cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent border border-line-strong font-medium ${busy ? 'opacity-50 pointer-events-none' : ''}`}
    >
      <Clapperboard size={16} aria-hidden="true" />
      {label}
      <input
        type="file"
        accept="video/*"
        multiple
        disabled={busy}
        className="absolute opacity-0 w-px h-px"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ''; // the same clip can be picked again
          void add(files.map((file) => ({ file })));
        }}
      />
    </label>
  );

  return (
    <Card>
      <CardHeader title="Make the reel" />
      <p className="m-0 text-xs text-muted">
        Find free clips here, or pick your own from this phone. Several are joined into one reel, and Socia puts your words on it. Nothing is uploaded.
      </p>

      {clips.length > 0 && (
        <>
          <div className="relative mx-auto w-full max-w-[240px] aspect-[9/16] overflow-hidden rounded-xl bg-black">
            {clips.map((c) => (
              <Behind key={c.id} video={c.video} />
            ))}
            <canvas ref={canvas} width={REEL.width} height={REEL.height} role="img" aria-label="Your clip with the words on it" className="absolute inset-0 w-full h-full" />
            {!bare && !busy && text.handle && text.spot && <NameHandle box={boxFor(text.spot, widthOf(text.handle, NAME_SIZE), NAME_SIZE, REEL)} turn={text.spot.turn} of={REEL} onMove={(spot) => setName((n) => ({ ...n, spot }))} />}
          </div>
          <div role="group" aria-label="Where the words go on" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-ground p-1">
            {([[false, 'Words on it'], [true, 'Finish in Edits']] as const).map(([v, label]) => (
              <button key={label} type="button" aria-pressed={bare === v} disabled={busy} onClick={() => setBare(v)} className={`min-h-9 rounded-lg text-[13px] ${bare === v ? 'bg-raised text-ink font-semibold' : 'text-muted'}`}>
                {label}
              </button>
            ))}
          </div>
          {bare && <p className="m-0 text-xs text-muted">Socia joins and trims the clips and leaves the words off. You add them in Instagram's Edits app, where you can change everything.</p>}
          {!bare && (
            <>
              {writing && !busy && editor}
              <Button disabled={busy} aria-expanded={writing && !busy} onClick={() => setWriting(!writing)}>
                <Pencil size={16} aria-hidden="true" />
                {writing && !busy ? 'Done' : 'Change the words'}
              </Button>
              <div className="text-[13px] font-semibold">Pick a version</div>
              <div role="group" aria-label="Version" className="-mt-1 grid grid-cols-3 gap-2">
                {LOOK_KEYS.map((l) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={look === l}
                    disabled={busy}
                    onClick={() => {
                      setLook(l);
                      keepLook(l);
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-1 pb-1.5 bg-transparent text-[13px] ${look === l ? 'border-accent outline-1 outline-accent text-ink font-semibold' : 'border-line text-muted'}`}
                  >
                    <canvas
                      ref={(c) => {
                        small.current[l] = c;
                      }}
                      width={270}
                      height={480}
                      aria-hidden="true"
                      className="w-full aspect-[9/16] rounded-lg bg-black"
                    />
                    {LOOKS[l].label}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2 min-h-8">
                <span className="text-[13px] font-semibold">Animation of the words</span>
                {text.move !== 'none' && (
                  <button type="button" disabled={busy} onClick={() => show.current?.()} className="min-h-8 inline-flex items-center gap-1 bg-transparent border-0 p-0 text-xs font-medium quiet-link">
                    <Play size={12} aria-hidden="true" />
                    Show it again
                  </button>
                )}
              </div>
              <div role="group" aria-label="Animation of the words" className="-mt-1 grid grid-cols-3 gap-1 rounded-xl border border-line bg-ground p-1">
                {MOVE_KEYS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={text.move === m}
                    disabled={busy}
                    onClick={() => {
                      if (m === text.move) return show.current?.();
                      wanted.current = m !== 'none';
                      setMove(m);
                    }}
                    className={`min-h-9 rounded-lg border-0 bg-transparent px-1 text-[13px] ${text.move === m ? 'bg-raised text-ink font-semibold' : 'text-muted'}`}
                  >
                    {m === 'none' ? 'None' : MOVES[m]}
                  </button>
                ))}
              </div>
              {text.move !== 'none' && <p className="m-0 text-xs text-muted">The very first picture still shows all the words, because Instagram uses it as the cover.</p>}
              <InkChoice picked={[picked]} own={ink} disabled={busy} what={clips.length > 1 ? 'clips' : 'clip'} onPick={setInk} />
              <ShadowChoice value={shadow} hard={hard} disabled={busy} onPick={setShadow} />
              {handle && (
                <>
                  <div className="text-[13px] font-semibold">Page name</div>
                  <NameChoice label="Page name" value={name.at} options={[['under', 'Under the words'], ['free', 'Any place'], ['off', 'Off']]} disabled={busy} onPick={(at) => setName((n) => ({ ...n, at }))} />
                  {name.at === 'free' && (
                    <>
                      <p className="m-0 text-xs text-muted">Drag the name on the picture, or tap a place.</p>
                      <NameSpotControls spot={name.spot} wide={widthOf(`@${handle}`, NAME_SIZE)} size={NAME_SIZE} of={REEL} safe={SAFE} disabled={busy} onSpot={(spot) => setName((n) => ({ ...n, spot }))} />
                    </>
                  )}
                </>
              )}
            </>
          )}
          <ol className="m-0 p-0 list-none flex flex-col divide-y divide-line rounded-xl border border-line">
            {clips.map((c, i) => {
              const spare = c.video.duration - seconds[i];
              return (
                <li key={c.id} className="flex flex-col gap-1 px-3 py-1.5 text-[13px]">
                  <div className="flex items-center gap-1">
                    <span className="flex-1 min-w-0">
                      Clip {i + 1} · {seconds[i].toFixed(1)}s{spare > 0.05 ? ` of ${c.video.duration.toFixed(1)}s` : ''}
                      {!tall(c.video) && <span className="text-muted"> · edges cut to fit</span>}
                      {c.from && (
                        <>
                          {' · '}
                          <a href={c.from.page} target="_blank" rel="noreferrer" className="quiet-link">
                            Pixabay
                          </a>
                        </>
                      )}
                    </span>
                    {i > 0 && (
                      <Button variant="quiet" className="px-2" disabled={busy} aria-label={`Move clip ${i + 1} up`} onClick={() => moveUp(i)}>
                        <ArrowUp size={16} aria-hidden="true" />
                      </Button>
                    )}
                    <Button variant="quiet" className="px-2" disabled={busy} aria-label={`Remove clip ${i + 1}`} onClick={() => drop(c)}>
                      <X size={16} aria-hidden="true" />
                    </Button>
                  </div>
                  {spare > 0.05 && (
                    <label className="flex items-center gap-2 pb-1.5 text-xs text-muted">
                      Starts at {Math.min(c.start, spare).toFixed(1)}s
                      <SafeRange min={0} max={spare} step={0.1} value={c.start} disabled={busy} onChange={(v) => setStart(c, v)} />
                    </label>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}

      {finding ? (
        <FindClips
          terms={pkg.pexels}
          room={MOST_CLIPS - clips.length}
          onAdd={async (files) => {
            await add(files);
            setFinding(false);
          }}
        />
      ) : (
        clips.length < MOST_CLIPS && (
          <Button variant={clips.length ? 'ghost' : 'primary'} disabled={busy} onClick={() => setFinding(true)}>
            <Search size={16} aria-hidden="true" />
            {clips.length ? 'Find more clips' : 'Find free clips'}
          </Button>
        )
      )}
      {picker(clips.length ? 'Add one from this phone' : 'Pick from this phone')}

      {clips.length > 0 && !ready && (
        <Button variant="primary" disabled={busy || (!ink && seen?.of !== cut)} onClick={() => void make()}>
          {busy ? `Making it… ${Math.round(part * 100)}%` : made ? 'Something changed: make it again' : `Make the reel · ${total.toFixed(1)}s`}
        </Button>
      )}
      {!busy && (
        <div className="flex flex-col gap-1">
          <Button
            disabled={opening}
            onClick={() => {
              setMessage('');
              setOpening(true);
              void onFull(clips.map((c) => ({ url: c.url, start: c.start, seconds: c.video.duration, from: c.from })))
                .catch((e: Error) => setMessage(e.message))
                .finally(() => setOpening(false));
            }}
          >
            {opening ? 'Opening…' : 'Open it in the full editor'}
          </Button>
          <p className="m-0 text-xs text-muted">The one your reel drafts use: letters, size, animation and time for each line.</p>
        </div>
      )}
      {busy && <p className="m-0 text-xs text-muted">Stay on this screen until it is done.</p>}
      <p role="status" className={`m-0 text-sm ${message === 'Opening…' ? 'text-muted' : 'went-wrong'} ${message ? '' : 'hidden'}`}>
        {message}
      </p>

      {ready && !busy && (
        <div className="flex flex-col gap-2 rounded-xl border border-good-line bg-good-ground p-3">
          <div className="text-sm font-semibold">Your video is ready</div>
          <video src={ready.url} controls playsInline loop className="mx-auto w-full max-w-[240px] aspect-[9/16] rounded-xl bg-black" />
          <Button variant="primary" onClick={onNext}>
            Good, go to posting
          </Button>
        </div>
      )}
    </Card>
  );
}
