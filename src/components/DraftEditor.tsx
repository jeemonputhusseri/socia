import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, ChevronRight, Clapperboard, Maximize2, Minimize2, Play, Plus, Search, Square, Undo2, X } from 'lucide-react';
import { Button, Card, CardHeader } from '../ui';
import { newId, type Post } from '../db';
import type { Settings } from '../settings';
import { addDays, mondayOf, shortLabel, todayIST } from '../dates';
import { crowded, withDrafts } from '../next';
import { openAfter } from '../reelDays';
import { buildWeek } from '../week';
import { INKS, SHADOW_KEYS, SHADOWS, veilFor, type Ink } from '../ink';
import { megabytes } from '../clips';
import { allDrafts, getClips, keepClip, keptClip, missingClips, saveDraft } from '../draftStore';
import { openVideo } from '../clipReader';
import { findLook, inLook, needOfPart, shadeOn } from '../draftLook';
import { drawPicture, drawWords, layOut, makeDraft, needBehind, outside, shadeFor, WIDEST, type Layout } from '../draftVideo';
import { draftIdOf, draftLink, lengthOf, LETTER_KEYS, LETTERS, MARK_SIZE, markFor, MOST_PARTS, MOVE_KEYS, MOVES, newPart, onCover, PART, SAFE, SIZE, termsFor, wordsOf, type DraftClip, type DraftLine, type DraftMark, type DraftPart, type Letters, type Move, type ReelDraft } from '../reelDraft';
import { canMakeReels, factsOf, goTo, loadReelFonts, REEL, setQuote } from '../reelVideo';
import { breakLine, MOST_LINES, named } from '../ownDraft';
import { familyIn } from '../family';
import { toast } from '../toast';
import { madeKey, markMade } from '../made';
import { keepFiles, keptFiles } from '../madeFiles';
import { widthOf } from '../nameSpot';
import { ChooseSheet } from './ChooseSheet';
import { FindClips } from './FindClips';
import { NameChoice, NameHandle, NameSpotControls } from './NameSpot';
import { ReadyReel } from './ReadyReel';
import { SafeRange } from './SafeRange';
import { WholeReel } from './WholeReel';

interface Made {
  key: string;
  url: string;
  file: File;
  facts: string;
  bare: boolean;
}

function Slider({ label, value, shown, min, max, step, disabled, onChange }: { label: string; value: number; shown: string; min: number; max: number; step: number; disabled?: boolean; onChange: (v: number) => void }) {
  return (
    <label className="grid grid-cols-[96px_1fr_44px] items-center gap-2 min-h-11 text-[13px]">
      <span>{label}</span>
      <SafeRange shown={shown} min={min} max={max} step={step} value={value} disabled={disabled} onChange={onChange} />
      <span className="text-right text-xs text-muted tabular-nums">{shown}</span>
    </label>
  );
}

/** Two or three choices next to each other, one of them on. */
function Choice<T extends string | number | boolean>({ label, value, options, disabled, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; disabled?: boolean; onPick: (v: T) => void }) {
  return (
    <div className="grid grid-cols-[96px_1fr] items-center gap-2 min-h-11 text-[13px]">
      <span>{label}</span>
      <div role="group" aria-label={label} className="grid grid-flow-col auto-cols-fr gap-1 rounded-xl border border-line bg-ground p-1">
        {options.map(([v, name]) => (
          <button key={name} type="button" aria-pressed={value === v} disabled={disabled} onClick={() => onPick(v)} className={`min-h-9 rounded-lg border-0 bg-transparent px-1 text-[13px] ${value === v ? 'bg-raised text-ink font-semibold' : 'text-muted'}`}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

const seconds = (n: number) => `${n.toFixed(1)}s`;

let ruler: CanvasRenderingContext2D | null = null;
/** How wide some text is on the reel. */
function wide(text: string, letters: Letters, size: number): number {
  ruler ??= document.createElement('canvas').getContext('2d')!;
  ruler.font = LETTERS[letters].font.replace('{}', String(size));
  return ruler.measureText(text).width;
}
/** A line that does not fit is written smaller. By this much it gets hard to read. */
const tooLong = (l: DraftLine) => l.text.trim().includes(' ') && wide(l.text.trim(), l.letters, l.size) > WIDEST * 1.25;

/** What you change, one group at a time, under the picture. */
const GROUPS = { words: 'Words', clip: 'Clip', look: 'Look', finish: 'Finish' } as const;
type Group = keyof typeof GROUPS;

interface Props {
  id: string;
  handle: string;
  posts: Post[];
  settings: Settings;
  /** The day it is for, for the top of the screen. */
  onDay: (day: string | null) => void;
  onClose: () => void;
}

/** Opens a draft by its name, and shows the editor once it is read. */
export default function DraftEditor({ id, handle, onClose, ...rest }: Props) {
  const [draft, setDraft] = useState<ReelDraft | null | undefined>();
  useEffect(() => {
    void allDrafts().then((all) => setDraft(all.find((d) => d.id === id) ?? null));
  }, [id]);
  if (draft === undefined) return <p className="m-0 text-sm text-muted">Opening the draft…</p>;
  if (draft === null)
    return (
      <Card>
        <p className="m-0 text-sm">This draft is not here any more.</p>
        <Button onClick={onClose}>Back to Plan</Button>
      </Card>
    );
  return <Editor {...rest} first={draft} handle={handle ? `@${handle}` : ''} />;
}

/**
 * Changes a reel draft on the phone, one part at a time: its clip, words, letters, place and timing. The picture
 * stays on top while you do. Then the phone makes the video. Every change is saved and synced; nothing else is uploaded.
 */
function Editor({ first, handle, posts, settings, onDay }: Omit<Props, 'id' | 'onClose'> & { first: ReelDraft }) {
  const [draft, setDraft] = useState(first);
  const [past, setPast] = useState<ReelDraft[]>([]);
  const [at, setAt] = useState(0);
  const [missing, setMissing] = useState<DraftClip[] | null>(null); // null until looked at
  const [got, setGot] = useState<number | null>(null); // bytes fetched; null when not fetching
  const [clip, setClip] = useState<HTMLVideoElement | null>(null);
  const [hint, setHint] = useState<{ outside: boolean; shade: number | null }>({ outside: false, shade: null });
  const [name, setName] = useState<Layout['mark']>(null); // the page name as it lies on this part
  const [playing, setPlaying] = useState(false);
  const terms = termsFor(draft.id, posts);
  const ofPost = posts.some((p) => draftIdOf(p.id) === draft.id); // its caption is the post's
  const family = familyIn(`${wordsOf(draft)}\n${draft.caption}`);
  const [finding, setFinding] = useState(() => !first.parts[0].clip && terms.length > 0); // a post's reel without a clip starts there
  const [bare, setBare] = useState(false);
  const [done, setDone] = useState<number | null>(null); // how much is made; null when not making
  const [made, setMade] = useState<Made | null>(null);
  const [message, setMessage] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const [group, setGroup] = useState<Group>(finding ? 'clip' : 'words');
  const [openLine, setOpenLine] = useState<string | null>(null); // the line whose letters and timing show
  const [big, setBig] = useState(false); // the picture
  const [choosing, setChoosing] = useState(false);
  const [whole, setWhole] = useState(false); // the whole reel plays, over the screen
  const top = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const work = useRef<AbortController | null>(null);
  const lastChange = useRef(0);
  const url = useRef('');
  const latest = useRef(draft); // for what takes a while
  latest.current = draft;
  const [tuning, setTuning] = useState(false);
  const looked = useRef(false);

  const index = Math.min(at, draft.parts.length - 1);
  const part = draft.parts[index];
  const busy = done !== null || got !== null;
  const keyOf = (noWords: boolean) => JSON.stringify([draft.parts, draft.ink, draft.melt, draft.mark, draft.markEach, draft.soundOn && draft.sound, noWords]);
  const key = keyOf(bare);
  const ready = made?.key === key ? made : null;
  const clipName = part.clip ? `${part.clip.from}/${part.clip.id}` : '';
  const isMissing = !!part.clip && !!missing?.some((c) => `${c.from}/${c.id}` === clipName);
  const free = (missing ?? []).flatMap((c) => (c.from === 'pixabay' ? [c] : []));
  const weight = free.reduce((n, c) => n + c.bytes, 0);

  /* ---------- changing and saving ---------- */

  function change(next: (d: ReelDraft) => ReelDraft) {
    // A slider gives many small changes: they are one step back.
    const now = Date.now();
    if (now - lastChange.current > 700) setPast((p) => [...p.slice(-29), draft]);
    lastChange.current = now;
    setPlaying(false);
    setDraft((d) => named(next(d)));
  }
  const changePart = (patch: Partial<DraftPart>) => change((d) => ({ ...d, parts: d.parts.map((p, i) => (i === index ? { ...p, ...patch } : p)) }));
  const changeLine = (n: number, patch: Partial<DraftLine>) => changePart({ lines: part.lines.map((l, i) => (i === n ? { ...l, ...patch } : l)) });
  const mark = markFor(draft, part);
  const changeMark = (patch: Partial<DraftMark>) => (draft.markEach ? changePart({ mark: { ...mark, ...patch } }) : change((d) => ({ ...d, mark: { ...d.mark, ...patch } })));
  /** Plays the part, so the new animation can be seen. */
  function pickMove(n: number, move: Move) {
    changeLine(n, { move });
    if (clip) setTimeout(() => setPlaying(true), 50); // after the change is drawn, or it would play the old one
  }
  function undo() {
    const last = past[past.length - 1];
    if (!last) return;
    lastChange.current = 0;
    setPlaying(false);
    setPast((p) => p.slice(0, -1));
    setDraft(last);
  }

  // Saved a moment after the last change, and at once when the screen is left.
  const unsaved = useRef<ReelDraft | null>(null);
  const saved = useRef(first);
  useEffect(() => {
    unsaved.current = draft === saved.current ? null : draft;
    if (!unsaved.current) return;
    const timer = setTimeout(save, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the draft changes
  }, [draft]);
  function save() {
    const d = unsaved.current;
    unsaved.current = null;
    if (!d) return;
    saved.current = d;
    void saveDraft(d).catch(() => setMessage('The change could not be saved on this phone.'));
  }
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      save();
      work.current?.abort();
      if (url.current) URL.revokeObjectURL(url.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);

  // The video you made before is still here, as long as nothing on it changed.
  const [kept, setKept] = useState(false);
  useEffect(() => {
    let old = false;
    void keptFiles(first).then((k) => {
      if (old || k?.words !== madeKey(first)[1] || url.current) return;
      url.current = URL.createObjectURL(k.files[0]);
      setBare(k.bare);
      setKept(true);
      setGroup('finish');
      setMade({ key: keyOf(k.bare), url: url.current, file: k.files[0], bare: k.bare, facts: k.facts });
    });
    return () => {
      old = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);

  /* ---------- the clips ---------- */

  const clipNames = draft.parts.map((p) => (p.clip ? `${p.clip.from}/${p.clip.id}` : '')).join(' ');
  useEffect(() => {
    let old = false;
    void missingClips(draft)
      .then((m) => !old && setMissing(m))
      .catch(() => !old && setMessage('This browser cannot keep clips. Try Chrome.'));
    return () => {
      old = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clipNames stands for the clips
  }, [clipNames]);

  async function get() {
    const stop = new AbortController();
    work.current = stop;
    setMessage('');
    setGot(0);
    try {
      await getClips(free, setGot, stop.signal);
    } catch (e) {
      if (!stop.signal.aborted) setMessage(e instanceof TypeError ? 'The connection dropped. Try again.' : (e as Error).message);
    }
    if (stop.signal.aborted) return;
    setMissing(await missingClips(draft));
    setGot(null);
  }

  async function useClip(next: DraftClip, file: Blob) {
    setMessage('');
    try {
      const { video, close } = await openVideo(file, host.current); // proves that the phone can show it
      const seconds = Math.max(PART.shortest, Math.min(part.seconds, Math.floor((video.duration / part.speed) * 10) / 10));
      // The shade was set for the clip before.
      const need = await needOfPart(video, { ...part, start: 0, seconds }, draft, handle).catch(() => null);
      close();
      await keepClip(next, file);
      changePart({ clip: next, start: 0, seconds, ...(need && { shade: shadeOn(need, draft.ink) }) });
      setFinding(false);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  /** Socia picks the look from the clips. The arrow back undoes it. */
  async function tune() {
    if (tuning) return;
    setTuning(true);
    setPlaying(false);
    const seen = latest.current;
    try {
      const look = await findLook(seen, handle, host.current);
      if (gone.current || !look) return;
      const now = latest.current;
      setPast((p) => [...p.slice(-29), { ...now, tune: undefined }]);
      lastChange.current = 0;
      setPlaying(false);
      setDraft(inLook(now, seen, look));
      toast('Socia set the colour, darkness and shadow to suit your clips');
    } catch {
      if (!gone.current) setMessage('Socia could not look at the clips. Set the look yourself, or try again.');
    } finally {
      if (!gone.current) setTuning(false);
    }
  }
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  // A new draft gets its look once, as soon as it has clips and they are here.
  useEffect(() => {
    if (!draft.tune || looked.current || missing === null || missing.length || busy || !clipNames.trim()) return;
    looked.current = true;
    void tune();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, [draft.tune, missing, busy, clipNames]);

  // Only the clip of the part you look at is open.
  useEffect(() => {
    let old = false;
    let close = () => {};
    setClip(null);
    if (!part.clip || missing === null || isMissing || whole) return; // the whole reel opens its own clips
    void (async () => {
      try {
        const file = await keptClip(part.clip!);
        if (!file || old) return;
        const open = await openVideo(file, host.current);
        if (old) return open.close();
        close = open.close;
        open.video.className = 'absolute inset-0 w-full h-full object-cover';
        setClip(open.video);
      } catch (e) {
        if (!old) setMessage((e as Error).message);
      }
    })();
    return () => {
      old = true;
      close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clipName stands for the clip
  }, [part.id, clipName, isMissing, missing === null, whole]);

  /* ---------- looking at a part ---------- */

  const place = { seconds: part.seconds, first: index === 0, last: index === draft.parts.length - 1 };

  // The part with all of its words in their place.
  useEffect(() => {
    if (playing || done !== null) return;
    let old = false;
    void (async () => {
      await loadReelFonts();
      const ctx = canvas.current?.getContext('2d', { alpha: false });
      if (old || !ctx) return;
      if (clip) {
        const shown = Math.min(part.seconds * 0.7, Math.max(0, ...part.lines.map((l) => l.at)) + 0.5);
        const to = Math.max(0, Math.min(part.start + shown * part.speed, clip.duration - 0.05));
        // Already there while the name is dragged or words are typed: no need to look it up in the clip again.
        if (clip.readyState < 2 || Math.abs(clip.currentTime - to) > 0.001) await goTo(clip, to).catch(() => undefined);
        if (old) return;
      }
      const layout = layOut(ctx, bare ? { ...part, lines: [] } : part, mark, bare ? '' : handle, draft.markEach);
      const picture = (shade: number) => {
        ctx.fillStyle = '#1c1a1d';
        ctx.fillRect(0, 0, REEL.width, REEL.height);
        if (clip) drawPicture(ctx, clip, clip.videoWidth, clip.videoHeight, shade, layout, draft.ink);
      };
      picture(0);
      const need = needBehind(canvas.current!, layout);
      picture(part.shade);
      const enough = !clip || !layout.lines.length || veilFor(needBehind(canvas.current!, layout), draft.ink) < 0.04;
      drawWords(ctx, layout, draft.ink, 'all', place);
      setName(layout.mark);
      setHint({ outside: outside(layout), shade: enough ? null : shadeFor(need, draft.ink) });
    })();
    return () => {
      old = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `place` follows from these
  }, [part, index, draft.parts.length, draft.ink, mark, draft.markEach, clip, bare, playing, done === null]);

  // The part as it will move.
  useEffect(() => {
    if (!playing || !clip) return;
    const ctx = canvas.current!.getContext('2d', { alpha: false })!;
    const layout = layOut(ctx, bare ? { ...part, lines: [] } : part, mark, bare ? '' : handle, draft.markEach);
    let frame = 0;
    let old = false;
    let began = 0;
    const tick = (now: number) => {
      const t = (now - began) / 1000;
      if (t >= part.seconds) return setPlaying(false);
      drawPicture(ctx, clip, clip.videoWidth, clip.videoHeight, part.shade, layout, draft.ink);
      drawWords(ctx, layout, draft.ink, t, place);
      frame = requestAnimationFrame(tick);
    };
    void (async () => {
      await goTo(clip, Math.min(part.start, clip.duration - 0.05)).catch(() => undefined);
      if (old) return;
      clip.playbackRate = part.speed;
      await clip.play().catch(() => undefined);
      if (old) return;
      began = performance.now();
      frame = requestAnimationFrame(tick);
    })();
    return () => {
      old = true;
      cancelAnimationFrame(frame);
      clip.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- any change stops it first
  }, [playing, clip]);

  function go(to: number) {
    setPlaying(false);
    setFinding(false);
    setMessage('');
    setAt(to);
    setOpenLine(null);
  }

  function playWhole() {
    setPlaying(false);
    setWhole(true);
  }

  /* ---------- the parts ---------- */

  function move(by: -1 | 1) {
    change((d) => {
      const parts = [...d.parts];
      [parts[index], parts[index + by]] = [parts[index + by], parts[index]];
      return { ...d, parts };
    });
    go(index + by);
  }
  function add() {
    change((d) => ({ ...d, parts: [...d.parts.slice(0, index + 1), { ...newPart(newId()), shadow: part.shadow }, ...d.parts.slice(index + 1)] }));
    go(index + 1);
  }
  function drop() {
    change((d) => ({ ...d, parts: d.parts.filter((_, i) => i !== index) }));
    go(Math.max(0, index - 1));
  }

  /* ---------- the video ---------- */

  async function make() {
    if (busy || !canvas.current) return;
    const stop = new AbortController();
    work.current = stop;
    setPlaying(false);
    setMessage('');
    setDone(0);
    const lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
    try {
      if (!(await canMakeReels())) throw new Error('This browser cannot make videos. Try Chrome.');
      const reel = await makeDraft(draft, canvas.current, host.current, handle, bare, (p) => setDone(Math.floor(p * 100) / 100), stop.signal);
      if (stop.signal.aborted) return;
      if (url.current) URL.revokeObjectURL(url.current);
      const file = new File([reel.blob], `reel-${todayIST()}-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.mp4`, { type: 'video/mp4' });
      url.current = URL.createObjectURL(file);
      const music = !reel.sound ? 'This browser could not put the music in: add it in Instagram.' : draft.sound && draft.soundOn ? 'The music is in it.' : 'It has no sound: add the audio in Instagram.';
      const facts = `${factsOf(reel)}. ${music}`;
      setKept(await keepFiles(draft, [file], facts, bare));
      markMade(draft);
      if (stop.signal.aborted) return;
      setMade({ key, url: url.current, file, bare, facts });
    } catch (e) {
      if (!stop.signal.aborted) setMessage((e as Error).message || 'It did not work. Please try again.');
    } finally {
      void lock?.release();
      if (!stop.signal.aborted) setDone(null);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(await draftLink(draft, window.location.origin));
      toast('Copied. Paste it to Claude, or open it on another phone.');
    } catch {
      setMessage('Copying did not work here.');
    }
  }

  const spare = clip ? clip.duration - part.seconds * part.speed : 0;
  const nameHandle = mark.spot && mark.place !== 'off' && name && !bare && !playing && done === null && <NameHandle box={name.box} turn={mark.spot.turn} of={REEL} disabled={busy} onMove={(spot) => changeMark({ spot })} />;

  /* ---------- its day ---------- */

  const today = todayIST();
  const kin = useLiveQuery(allDrafts, []);
  const all = [draft, ...(kin ?? []).filter((d) => d.id !== draft.id)];
  const day = draft.day ?? null;
  const planDay = kin && day && day >= today ? withDrafts(buildWeek(mondayOf(day), settings, posts), all).find((d) => d.date === day && !d.second) : undefined;
  const nextDay = kin && !day ? openAfter(addDays(today, -1), 'reel', settings, posts, all) : null;
  const setDay = (to: string | null) => change((d) => ({ ...d, day: to }));
  useEffect(() => {
    onDay(day);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the day changes
  }, [day]);

  /* ---------- what shows ---------- */

  const finished = group === 'finish' && !!ready && !busy; // the video itself shows now
  // Another group starts at its top, right under the picture.
  useLayoutEffect(() => {
    const gap = (below.current?.getBoundingClientRect().top ?? 0) - (top.current?.getBoundingClientRect().bottom ?? 0);
    if (gap < 0) window.scrollBy(0, gap - 12);
  }, [group]);
  const heading = (text: string, right?: ReactNode) => (
    <div className="flex items-center justify-between gap-2 min-h-8 text-[13px] font-semibold">
      {text}
      {right}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <h2 className="m-0 font-display text-lg">{draft.title}</h2>

      {free.length > 0 && (
        <Card tone="hero">
          <p className="m-0 text-sm">
            {free.length === 1 ? 'One clip is' : `${free.length} clips are`} not on this phone yet. They come straight from Pixabay, once. Wi-Fi is best.
          </p>
          <Button variant="primary" disabled={busy} onClick={() => void get()}>
            {got === null ? `Get the clips · ${megabytes(weight)}` : `Getting them… ${Math.min(99, Math.round((got / weight) * 100))}%`}
          </Button>
        </Card>
      )}

      <div ref={top} className="sticky top-[68px] z-[5] -mx-4 px-4 py-2 flex flex-col gap-2 bg-ground border-b border-line">
        {/* The picture stays in the page while the finished video shows: the next one is made on it. */}
        <div className={finished ? 'hidden' : big ? 'flex justify-center' : 'grid grid-cols-[auto_minmax(0,1fr)] gap-3'}>
          <div className={`relative ${big ? 'w-[min(260px,30dvh)]' : 'w-[min(150px,18dvh)]'} aspect-[9/16] overflow-hidden rounded-xl bg-black`}>
            <div ref={host} aria-hidden="true" className="absolute inset-0" />
            <canvas ref={canvas} width={REEL.width} height={REEL.height} role="img" aria-label={`Part ${index + 1}: ${part.lines.map((l) => l.text).join(' ')}`} className="absolute inset-0 w-full h-full" />
            {!clip && !busy && <p className="absolute inset-x-2 bottom-3 m-0 text-center text-xs text-white/80">{!part.clip ? 'No clip yet' : isMissing ? 'The clip is not on this phone yet' : 'Opening…'}</p>}
            <button type="button" aria-label={big ? 'Show the picture smaller' : 'Show the picture larger'} onClick={() => setBig(!big)} className="absolute inset-0 flex justify-end items-start p-1.5 bg-transparent border-0 cursor-pointer">
              <span className="grid place-items-center w-7 h-7 rounded-full bg-black/45 text-white">{big ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}</span>
            </button>
            {nameHandle}
          </div>
          {!big && (
            <div className="relative">
              <div className="absolute inset-0 flex flex-col gap-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <Button className="px-1 whitespace-nowrap" aria-label={playing ? 'Stop' : `Play part ${index + 1}`} disabled={busy || !clip} onClick={() => setPlaying((p) => !p)}>
                    {playing ? <Square size={16} className="shrink-0" aria-hidden="true" /> : <Play size={16} className="shrink-0" aria-hidden="true" />}
                    {playing ? 'Stop' : `Part ${index + 1}`}
                  </Button>
                  <Button className="px-1" aria-label="Play the whole reel" disabled={busy || missing === null} onClick={playWhole}>
                    <Play size={16} aria-hidden="true" />
                    All
                  </Button>
                </div>
                <div role="group" aria-label="Parts of the reel" className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-line divide-y divide-line">
                  {draft.parts.map((p, i) => (
                    <button key={p.id} type="button" aria-pressed={i === index} disabled={busy} onClick={() => go(i)} className={`w-full min-h-11 px-3 text-left text-[13px] cursor-pointer border-0 border-l-3 ${i === index ? 'border-l-accent bg-card text-ink font-semibold' : 'border-l-transparent bg-transparent text-muted'}`}>
                      <span className="block truncate">
                        {i + 1}. {p.lines.map((l) => l.text.trim()).find(Boolean) ?? 'No words'}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4">
                  <Button variant="quiet" className="px-0" disabled={busy || index === 0} aria-label="Move this part earlier" onClick={() => move(-1)}>
                    <ArrowUp size={16} aria-hidden="true" />
                  </Button>
                  <Button variant="quiet" className="px-0" disabled={busy || index === draft.parts.length - 1} aria-label="Move this part later" onClick={() => move(1)}>
                    <ArrowDown size={16} aria-hidden="true" />
                  </Button>
                  <Button variant="quiet" className="px-0" disabled={busy || draft.parts.length >= MOST_PARTS} aria-label="Add a part after this one" onClick={add}>
                    <Plus size={16} aria-hidden="true" />
                  </Button>
                  <Button variant="quiet" className="px-0" disabled={busy || draft.parts.length === 1} aria-label="Remove this part" onClick={drop}>
                    <X size={16} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1">
          <div role="group" aria-label="What to change" className="flex-1 grid grid-cols-4 gap-1 rounded-xl border border-line bg-raised p-1">
            {(Object.keys(GROUPS) as Group[]).map((g) => (
              <button key={g} type="button" aria-pressed={group === g} disabled={busy} onClick={() => { setPlaying(false); setGroup(g); }} className={`min-h-10 rounded-lg border-0 px-1 text-[13px] cursor-pointer ${group === g ? 'bg-card text-ink font-semibold shadow-sm' : 'bg-transparent text-muted'}`}>
                {GROUPS[g]}
              </button>
            ))}
          </div>
          <Button variant="quiet" className="px-3" aria-label="Undo" disabled={busy || !past.length} onClick={undo}>
            <Undo2 size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div ref={below} className="flex flex-col gap-3">
        {group === 'words' && (
          <Card>
            <CardHeader title={`Words of part ${index + 1}`} />
            {part.lines.map((l, n) => (
              <div key={n} className="flex flex-col rounded-xl border border-line px-3 py-2">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={l.text}
                    maxLength={200}
                    disabled={busy}
                    aria-label={`Line ${n + 1}`}
                    placeholder="Your words"
                    onChange={(e) => changeLine(n, { text: e.target.value })}
                    className="flex-1 min-w-0 min-h-11 rounded-lg border border-line-strong bg-ground px-3 text-base text-ink scroll-mt-96"
                  />
                  <Button variant="quiet" className="px-2" disabled={busy} aria-label={`Remove line ${n + 1}`} onClick={() => changePart({ lines: part.lines.filter((_, i) => i !== n) })}>
                    <X size={16} aria-hidden="true" />
                  </Button>
                </div>
                {tooLong(l) && part.lines.length < MOST_LINES && (
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs text-warn">
                    <span>This line is long, so it shows small.</span>
                    <Button className="shrink-0 px-3 text-xs" disabled={busy} onClick={() => changePart({ lines: part.lines.flatMap((x, i) => (i === n ? breakLine(x, part.seconds, MOST_LINES - part.lines.length + 1, (text) => setQuote(text, 860, (s, px) => wide(s, x.letters, px))) : [x])) })}>
                      Break it up
                    </Button>
                  </div>
                )}
                <button type="button" aria-expanded={openLine === `${part.id} ${n}`} onClick={() => setOpenLine((o) => (o === `${part.id} ${n}` ? null : `${part.id} ${n}`))} className="min-h-11 flex items-center gap-1 text-left text-[13px] text-muted cursor-pointer">
                  <span className="flex-1 min-w-0 truncate">
                    {LETTERS[l.letters].label} · {MOVES[l.move]}
                  </span>
                  <ChevronRight size={16} className={`shrink-0 transition-transform ${openLine === `${part.id} ${n}` ? 'rotate-90' : ''}`} aria-hidden="true" />
                </button>
                {openLine === `${part.id} ${n}` && (
                  <>
                    <label className="grid grid-cols-[96px_1fr] items-center gap-2 min-h-11 text-[13px]">
                      Letters
                      <select value={l.letters} disabled={busy} onChange={(e) => changeLine(n, { letters: e.target.value as Letters })} className="min-h-9 min-w-0 rounded-lg border border-line-strong bg-ground px-2 text-[13px] text-ink">
                        {LETTER_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {LETTERS[k].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid grid-cols-[96px_1fr] items-center gap-2 min-h-11 text-[13px]">
                      Animation
                      <select value={l.move} disabled={busy} onChange={(e) => pickMove(n, e.target.value as Move)} className="min-h-9 min-w-0 rounded-lg border border-line-strong bg-ground px-2 text-[13px] text-ink">
                        {MOVE_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {MOVES[k]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {l.move !== 'rise' && l.move !== 'none' && onCover(l, index === 0) && <p className="m-0 pb-1 text-xs text-warn">This line is there from the start, because the reel's first picture is its cover. To see it move, set "Comes in at" above 0.</p>}
                    <Slider label="Size" value={l.size} shown={String(Math.round(l.size))} min={SIZE.least} max={SIZE.most} step={2} disabled={busy} onChange={(size) => changeLine(n, { size })} />
                    <Slider label="Comes in at" value={l.at} shown={seconds(l.at)} min={0} max={Math.max(0.1, part.seconds - 0.6)} step={0.1} disabled={busy} onChange={(v) => changeLine(n, { at: v })} />
                  </>
                )}
              </div>
            ))}
            <Button disabled={busy || part.lines.length >= MOST_LINES} onClick={() => changePart({ lines: [...part.lines, { text: '', letters: 'serif', size: 110, at: 0, move: 'rise' }] })}>
              <Plus size={16} aria-hidden="true" />
              Add a line
            </Button>
            {part.lines.length > 0 && (
              <div>
                <Slider label="Up or down" value={part.place} shown={`${Math.round(part.place * 100)}%`} min={0.1} max={0.9} step={0.01} disabled={busy} onChange={(v) => changePart({ place: v })} />
                <Slider label="Darken clip" value={part.shade} shown={`${Math.round(part.shade * 100)}%`} min={0} max={0.8} step={0.02} disabled={busy} onChange={(shade) => changePart({ shade })} />
                <Choice label="Shadow" value={part.shadow ?? 'none'} options={SHADOW_KEYS.map((k) => [k, SHADOWS[k]] as const)} disabled={busy} onPick={(shadow) => changePart({ shadow })} />
                {draft.parts.some((p) => (p.shadow ?? 'none') !== (part.shadow ?? 'none')) && (
                  <button type="button" disabled={busy} className="min-h-11 text-[13px] font-medium quiet-link cursor-pointer" onClick={() => change((d) => ({ ...d, parts: d.parts.map((p) => ({ ...p, shadow: part.shadow })) }))}>
                    Use this shadow on all parts
                  </button>
                )}
              </div>
            )}
            {hint.outside && <p className="m-0 text-xs text-warn">Instagram's own buttons may cover these words. Move them towards the upper middle, or make them smaller.</p>}
            {hint.shade !== null && (
              <div className="flex items-center justify-between gap-2 text-xs text-warn">
                <span>The words may be hard to read on this clip.</span>
                <Button className="shrink-0 px-3 text-xs" disabled={busy} onClick={() => changePart({ shade: hint.shade! })}>
                  {INKS[draft.ink].light ? 'Darken it' : 'Lighten it'}
                </Button>
              </div>
            )}
          </Card>
        )}

        {group === 'clip' && (
          <Card>
            <CardHeader title={`Clip of part ${index + 1}`} />
            <div>
              <Slider label="On screen" value={part.seconds} shown={seconds(part.seconds)} min={PART.shortest} max={Math.min(PART.longest, 10)} step={0.1} disabled={busy} onChange={(v) => changePart({ seconds: v })} />
              {spare > 0.1 && <Slider label="Starts at" value={part.start} shown={seconds(part.start)} min={0} max={spare} step={0.1} disabled={busy} onChange={(start) => changePart({ start })} />}
              <Choice label="Speed" value={part.speed} options={[[1, 'Normal'], [0.6, 'Slow'], [0.4, 'Slower']]} disabled={busy} onPick={(speed) => changePart({ speed })} />
            </div>
            {clip && part.start + part.seconds * part.speed > clip.duration + 0.1 && <p className="m-0 text-xs text-warn">The clip ends before this part does, so its last picture stands still.</p>}
            {part.clip?.from === 'phone' && isMissing && <p className="m-0 text-xs text-warn">This clip is on your other phone. Pick it again here, or use another one.</p>}
            {part.clip?.from === 'pixabay' && (
              <p className="m-0 text-xs text-muted">
                <a href={part.clip.page} target="_blank" rel="noreferrer" className="inline-flex items-center min-h-6 quiet-link">
                  From Pixabay{part.clip.by && `, by ${part.clip.by}`}
                </a>
                {part.clip.ai && '. Made with AI, so turn on Instagram’s AI label.'}
              </p>
            )}
            {finding ? (
              <FindClips
                terms={terms}
                room={1}
                onAdd={async ([one]) => {
                  if (one) await useClip({ from: 'pixabay', id: one.from.id, page: one.from.page, by: one.from.by, ai: one.from.ai, file: one.from.file, bytes: one.from.bytes }, one.file);
                }}
              />
            ) : (
              <Button disabled={busy} onClick={() => setFinding(true)}>
                <Search size={16} aria-hidden="true" />
                {part.clip ? 'Find another free clip' : 'Find a free clip'}
              </Button>
            )}
            <label className={`relative inline-flex items-center justify-center gap-2 min-h-11 rounded-xl px-4 text-sm font-medium border border-line-strong cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
              <Clapperboard size={16} aria-hidden="true" />
              Use one from this phone
              <input
                type="file"
                accept="video/*"
                disabled={busy}
                className="absolute opacity-0 w-px h-px"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void useClip({ from: 'phone', id: newId(), name: file.name.slice(0, 200) }, file);
                }}
              />
            </label>
          </Card>
        )}

        {group === 'look' && (
          <Card>
            {heading('Colour of the words', <span className="font-normal text-muted">{INKS[draft.ink].label}</span>)}
            <div role="group" aria-label="Colour of the words" className="grid grid-cols-5 gap-2">
              {(Object.keys(INKS) as Ink[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-label={INKS[k].label}
                  aria-pressed={draft.ink === k}
                  disabled={busy}
                  onClick={() => change((d) => ({ ...d, ink: k, tune: undefined }))}
                  className={`min-h-10 rounded-lg border border-line-strong ${draft.ink === k ? 'outline-2 outline-offset-2 outline-accent' : ''}`}
                  style={{ background: INKS[k].fill }}
                />
              ))}
            </div>
            <Button disabled={busy || tuning || !!missing?.length || !draft.parts.some((p) => p.clip)} onClick={() => void tune()}>
              {tuning ? 'Looking at your clips…' : 'Let Socia pick the look'}
            </Button>
            <p className="m-0 text-xs text-muted">It sets the colour, how dark each clip is, and the shadow. The arrow next to Finish takes it back.</p>
            <div>
              <Choice label="Clips change" value={draft.melt > 0} options={[[true, 'Softly'], [false, 'At once']]} disabled={busy} onPick={(soft) => change((d) => ({ ...d, melt: soft ? 0.4 : 0 }))} />
              {draft.sound && <Choice label="Music" value={draft.soundOn} options={[[true, draft.sound.name], [false, 'None']]} disabled={busy} onPick={(soundOn) => change((d) => ({ ...d, soundOn }))} />}
            </div>
          </Card>
        )}

        {group === 'look' && handle && !bare && (
          <Card>
            <CardHeader title={draft.markEach ? `Page name on part ${index + 1}` : 'Page name'} />
            {draft.parts.length > 1 && <NameChoice label="Set the page name for" value={draft.markEach ? 'each' : 'all'} options={[['all', 'Whole reel'], ['each', 'Each part']]} disabled={busy} onPick={(k) => change((d) => ({ ...d, markEach: k === 'each' }))} />}
            {draft.markEach && draft.parts.length > 1 && <p className="m-0 text-xs text-muted">Pick the part next to the picture.</p>}
            <NameChoice
              label="Page name"
              value={mark.place === 'off' ? 'off' : mark.spot ? 'free' : mark.place}
              options={[['under', 'Higher'], ['low', 'Lower'], ['free', 'Any place'], ['off', 'Off']]}
              disabled={busy}
              // "Any place" starts where the name is now.
              onPick={(k) => changeMark(k === 'free' ? { place: mark.place === 'off' ? 'under' : mark.place, spot: mark.spot ?? { x: 0.5, y: name ? name.box.y / REEL.height : 0.6, turn: 0 } } : { place: k, spot: null })}
            />
            {mark.place !== 'off' && (
              <>
                {!name && done === null && !playing && <p className="m-0 text-xs text-muted">The words of this part already say your page name, so it is not put on again.</p>}
                {mark.spot && <p className="m-0 text-xs text-muted">Drag the name on the picture, or tap a place.</p>}
                {mark.spot && name && <NameSpotControls spot={mark.spot} wide={widthOf(handle, mark.size)} size={mark.size} of={REEL} safe={SAFE} disabled={busy} onSpot={(spot) => changeMark({ spot })} />}
                <div>
                  <Slider label="Size" value={mark.size} shown={String(mark.size)} min={MARK_SIZE.least} max={MARK_SIZE.most} step={2} disabled={busy} onChange={(size) => changeMark({ size })} />
                  <Slider label="Strength" value={mark.strength} shown={`${Math.round(mark.strength * 100)}%`} min={0.2} max={1} step={0.05} disabled={busy} onChange={(strength) => changeMark({ strength })} />
                </div>
              </>
            )}
          </Card>
        )}

        {group === 'finish' && (
          <Card>
            <label className="flex items-center justify-between gap-3 min-h-11 text-sm">
              The day it is for
              <input type="date" value={day ?? ''} disabled={busy} onChange={(e) => setDay(e.target.value || null)} className="min-h-11 rounded-xl border border-line-strong bg-ground px-3 text-sm text-ink" />
            </label>
            {nextDay && (
              <Button disabled={busy} onClick={() => setDay(nextDay)}>
                Put it on {shortLabel(nextDay)}, your next open day
              </Button>
            )}
            {planDay && crowded(planDay) && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-warn-line bg-warn-ground pl-3 text-sm">
                <span className="min-w-0">Another post waits for this day too.</span>
                <button type="button" className="shrink-0 min-h-11 px-3 font-semibold quiet-link cursor-pointer" disabled={busy} onClick={() => setChoosing(true)}>
                  Choose
                </button>
              </div>
            )}
            {!ofPost && (
              <label className="flex flex-col gap-1 text-sm">
                Caption
                <textarea value={draft.caption} rows={5} maxLength={2200} disabled={busy} placeholder="What goes under the reel on Instagram" onChange={(e) => change((d) => ({ ...d, caption: e.target.value }))} className="w-full rounded-xl border border-line-strong bg-ground p-3 text-base leading-relaxed text-ink" />
              </label>
            )}
            {family.length > 0 && <p className="m-0 text-xs text-warn">This reel mentions family: {family.join(', ')}. Your posts leave family members out.</p>}
            <Choice label="Words" value={bare} options={[[false, 'On the video'], [true, 'Add in Edits']]} disabled={busy} onPick={(v) => { setPlaying(false); setBare(v); }} />
            {!ready && (
              <Button disabled={busy || missing === null} onClick={playWhole}>
                <Play size={16} aria-hidden="true" />
                Play the whole reel first
              </Button>
            )}
            {!ready && (
              <Button variant="primary" disabled={busy || missing === null || missing.length > 0 || draft.parts.some((p) => !p.clip)} onClick={() => void make()}>
                {done !== null ? `Making it… ${Math.round(done * 100)}%` : `${made ? 'Something changed: make it again' : 'Make the reel'} · ${seconds(lengthOf(draft))}`}
              </Button>
            )}
            {done !== null && <p className="m-0 text-xs text-muted">Stay on this screen until it is done.</p>}
            {ready && !busy && (
              <ReadyReel url={ready.url} file={ready.file} bare={ready.bare} words={wordsOf(draft)} caption={draft.caption} kept={kept} onProblem={setMessage}>
                {ready.facts}
              </ReadyReel>
            )}
            <Button variant="quiet" disabled={busy} onClick={() => void copyLink()}>
              Copy this draft for Claude
            </Button>
          </Card>
        )}
      </div>

      <p role="status" className={`sticky bottom-24 m-0 rounded-xl border border-line bg-card p-3 text-sm went-wrong ${message ? '' : 'hidden'}`}>
        {message}
      </p>
      {whole && (
        <WholeReel
          draft={draft}
          handle={handle}
          bare={bare}
          onClose={(to) => {
            setWhole(false);
            if (to !== null) go(to);
          }}
        />
      )}
      {choosing && planDay && crowded(planDay) && (
        <ChooseSheet
          day={planDay}
          drafts={all}
          posts={posts}
          settings={settings}
          onClose={() => setChoosing(false)}
          onMove={({ what, to }) => {
            if (what.draft?.id !== draft.id) return false;
            setDay(to);
            return true;
          }}
        />
      )}
    </div>
  );
}
