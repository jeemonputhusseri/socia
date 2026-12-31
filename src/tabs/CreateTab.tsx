import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, ImagePlus, Sparkles, X } from 'lucide-react';
import type { CreateResponse } from '../contracts';
import { Button, Card, CardHeader } from '../ui';
import { QuoteBox } from '../components/QuoteBox';
import { buildRequest, hasCaption, hashtagsFor, isRemakeDay, nextAsk, nextRemakes, planSlot, planSlots, type AskKey, type Format, type PlanSlot } from '../brief';
import { festivalOn } from '../festivals';
import { bestOf, extraCarousels, isCarouselThursday, samePlace } from '../week';
import { captionOpenOf, LINE_TYPES, lineTypeFor, type LineType } from '../creative';
import { IdeaBank } from '../components/IdeaBank';
import { markUsed, unusedIdeas, type Idea } from '../ideas';
import { baseOf, dropWork, keepWork, readWorks, workFor, type Work } from '../createWork';
import { keepPhoto, keptPhoto } from '../startPhoto';
import { writeKept } from '../kept';
import { clockOf } from '../next';
import { ownQuote } from '../quoteMode';
import { writePost, type Words } from '../write';
import { toast } from '../toast';
import { CheckTab } from './CheckTab';
import { newId, upsertPost, type Post } from '../db';
import { addDays, shortLabel, todayIST } from '../dates';
import type { Settings } from '../settings';
import type { ReelDraft } from '../reelDraft';

type Target = { date?: string; remakeOf?: string; format?: 'story' | 'photo' } | null;
interface Props {
  settings: Settings;
  posts: Post[];
  /** The reel drafts from Claude: a day that has one is not open. */
  drafts: ReelDraft[];
  target: Target;
  /** Written and saved as a draft: it opens on its own page. */
  onSaved: (id: string) => void;
}

const KIND: Record<Format, string> = { reel: 'Reel', image: 'Photo', carousel: 'Carousel', story: 'Story' };
const FAMOUS = /^"(.+)" \((.+)\)$/;

/**
 * Create: one box for what you want to say (or nothing), one line for what it becomes and when, one button.
 * What it writes is saved as a draft and opens on its own page (PostPage), where it is read and changed.
 */
export function CreateTab({ target, ...rest }: Props) {
  const [at, setAt] = useState<{ target: Target; fresh: boolean; run: number }>({ target, fresh: false, run: 0 });
  return <Writer key={at.run} {...rest} target={at.target} fresh={at.fresh} onFresh={() => setAt((a) => ({ target: null, fresh: true, run: a.run + 1 }))} />;
}

interface WriterProps extends Props {
  /** A new post was asked for: the work left unsaved waits. */
  fresh: boolean;
  onFresh: () => void;
}

function Writer({ settings, posts, drafts, target, onSaved, fresh, onFresh }: WriterProps) {
  const today = todayIST();
  const live = posts.filter((p) => !p.deleted_at);

  // Planned days in the next 14 (every place of the day, and festivals on rest days), earliest first
  const upcoming = useMemo(() => {
    const out: (PlanSlot & { date: string })[] = [];
    for (let i = 0; i < 14; i++) {
      const date = addDays(today, i);
      const slots = planSlots(date, settings);
      const fest = festivalOn(date);
      if (slots.length) out.push(...slots.map((s) => ({ ...s, date })));
      else if (fest) out.push({ time: '07:00', theme: `${fest.name} greeting`, set: 'sun', format: 'reel', date });
    }
    return out;
  }, [today, settings]);

  // Remake days (Wednesday) take the next unused remake-bank line.
  const defaultRemake = (d: string, f: Format) => (f === 'reel' && isRemakeDay(d, settings) ? nextRemakes(live, settings, 1)[0]?.line ?? '' : '');
  const feedPost = (d: string, f: Format) => bestOf(live.filter((x) => x.date === d && x.format !== 'story' && samePlace(d, settings, x.format, f)));
  /** The next day with nothing written, for any post or for one kind (a reel, or a photo or carousel). */
  /** A reel draft from Claude that has this place. */
  const draftAt = (d: string, f: Format) => (f !== 'story' && samePlace(d, settings, 'reel', f) ? drafts.find((x) => x.day === d) : undefined);
  const nextOpen = (kind?: Format) =>
    upcoming.find((u) => {
      if (kind && (kind === 'reel') !== (u.format === 'reel')) return false;
      if (draftAt(u.date, u.format)) return false;
      const p = feedPost(u.date, u.format);
      return !p || p.status === 'empty' || (p.status === 'idea' && !p.pkg);
    });

  // Worked out once, as the screen opens.
  const [start] = useState(() => {
    const open = nextOpen();
    const date = target?.date ?? open?.date ?? upcoming[0]?.date ?? today;
    const story = target?.format === 'story';
    // On a day with a reel and a photo: the one asked for, or the open one.
    const wants: Format = story ? 'story' : ((target?.date ? planSlot(date, settings, target.format === 'photo' ? 'image' : 'reel') : (open ?? upcoming[0]))?.format ?? 'reel');
    const fits = (f: Format) => samePlace(date, settings, f, wants);
    // A saved post opens to change what it is about (a posted one stays as it went out).
    const opens = target?.date ? bestOf(live.filter((p) => p.date === target.date && fits(p.format) && (p.status === 'idea' || p.status === 'ready') && p.pkg)) : undefined;
    const own = opens?.pkg ? ownQuote(opens.pkg) : null; // it was written around your exact words
    const plan: Work = {
      id: newId(),
      at: 0,
      date,
      format: opens?.format ?? wants,
      mode: own ? 'quote' : 'socia',
      idea: own ? '' : (opens?.idea ?? ''),
      quote: own?.quote ?? '',
      quoteBy: own?.by ?? '',
      lineType: null,
      fromIdea: null,
      remakeOf: opens ? (opens.remakeOf ?? '') : (target?.remakeOf ?? defaultRemake(date, wants)),
      pkg: null,
      caption: '',
      draftAsk: opens?.ask === 'send' || opens?.ask === 'save' ? opens.ask : null,
      openedId: opens?.id ?? null,
      base: baseOf(opens),
    };
    const left = fresh || target?.remakeOf ? undefined : workFor(readWorks(today), live, target?.date ? { date: target.date, story, opens, fits } : undefined);
    return { work: left ?? plan, back: !!left };
  });
  const first = start.work;
  const [format, setFormat] = useState<Format>(first.format);
  const [date, setDate] = useState(first.date);
  // One box: an idea for Socia to write from, or your own words, used exactly.
  const [exact, setExact] = useState(first.mode === 'quote');
  const [text, setText] = useState(first.mode === 'quote' ? first.quote : first.idea);
  const [note, setNote] = useState(first.mode === 'quote' ? first.idea : ''); // a saved idea's note, next to its exact words
  const [quoteBy, setQuoteBy] = useState(first.quoteBy);
  const [lineType, setLineType] = useState<LineType | null>(first.lineType); // null: the day's rotation
  const [fromIdea, setFromIdea] = useState<string | null>(first.fromIdea); // idea-bank id the post is written from
  const [remakeOf, setRemakeOf] = useState(first.remakeOf);
  const [draftAsk, setDraftAsk] = useState<AskKey | null>(first.draftAsk);
  const openedId = first.openedId; // the saved post this changes, if any
  const opened = live.find((p) => p.id === openedId);
  const [dayPicked, setDayPicked] = useState(!!target?.date || !!first.openedId);
  const [setup, setSetup] = useState(false);
  const [ideas, setIdeas] = useState(false);

  /* ---------- a photo of your own ---------- */

  const [photo, setPhoto] = useState<File | null>(null);
  const [photoMadeIt, setPhotoMadeIt] = useState(false); // the photo turned a reel into a photo post
  const thumb = useUrl(photo);
  useEffect(() => {
    void keptPhoto(first.id).then((f) => f && setPhoto((had) => had ?? f));
  }, [first.id]);
  function pickPhoto(file: File | null) {
    setPhoto(file);
    void keepPhoto(first.id, file);
    if (file && (format === 'reel' || format === 'story')) {
      pickKind('image');
      setPhotoMadeIt(true);
    }
    if (!file && photoMadeIt) pickKind('reel');
  }

  /* ---------- kept on this device until it is written ---------- */

  const canQuote = format === 'reel' || format === 'image';
  const quoteOn = exact && canQuote && !!text.trim();
  const work: Work = { ...first, date, format, mode: exact ? 'quote' : 'socia', idea: exact ? note : text, quote: exact ? text : '', quoteBy, lineType, fromIdea, remakeOf, draftAsk };
  const now = JSON.stringify(work);
  const [asOpened] = useState(now);
  const saved = useRef(false);
  useEffect(() => {
    if (saved.current || (!start.back && now === asOpened)) return;
    keepWork({ ...work, at: Date.now() }, today);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` holds all of it
  }, [now]);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  function clear() {
    setText('');
    setNote('');
    setQuoteBy('');
    setExact(false);
    setFromIdea(null);
  }

  function useIdea(i: Idea) {
    setFromIdea(i.id);
    setIdeas(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    // A famous line keeps its words and its author; the note still guides the post.
    const famous = canQuote ? FAMOUS.exec(i.text.trim()) : null;
    setExact(!!famous);
    setText(famous ? famous[1] : [i.text, i.note].filter(Boolean).join('\n').slice(0, 500));
    setQuoteBy(famous ? famous[2] : '');
    setNote(famous ? (i.note ?? '').slice(0, 500) : '');
  }

  /* ---------- what it becomes, and when ---------- */

  const slot = upcoming.find((u) => u.date === date && (format === 'story' || samePlace(date, settings, u.format, format)));
  const time = slot?.time ?? '07:00';
  // The evening photo is an ordinary one, also on a festival.
  const fest = slot?.second ? undefined : festivalOn(date);
  const dayLine: LineType = time < '12:00' ? lineTypeFor(date) : 'thought'; // the other one is a morning wish
  const story = !hasCaption(format);
  // What went out is never replaced: a post saved on that day stands next to it.
  const sameDay = live.filter((p) => p.date === date && samePlace(date, settings, p.format, format));
  const wentOut = sameDay.some((p) => p.status === 'posted');
  const existing = bestOf(sameDay.filter((p) => p.status !== 'posted' && p.id !== openedId));
  // Another draft (or Ready post) is on that day already. Not the one open here: that one is meant to change.
  const other = existing && (existing.pkg || existing.firstLine || existing.idea) ? existing : undefined;
  const moved = !!opened && opened.date !== date;
  const claudes = draftAt(date, format);
  const isNext = !!slot && nextOpen(format) === slot;
  // Alternate the ask: whichever was used less in the last 14 days (a saved post keeps its own)
  const askKey: AskKey = draftAsk ?? nextAsk(live, today, settings.askMode, format);

  function pickDay(u: PlanSlot & { date: string }) {
    setDate(u.date);
    setDayPicked(true);
    // Story stays story; otherwise follow the day's plan.
    const next = format === 'story' ? format : samePlace(u.date, settings, u.format, format) && planSlots(u.date, settings).length > 1 ? format : u.format;
    setFormat(next);
    setRemakeOf(defaultRemake(u.date, next));
    setLineType(null);
    if (!openedId) setDraftAsk(null);
  }
  function pickKind(f: Format) {
    setPhotoMadeIt(false);
    setFormat(f);
    // You did not choose a day yourself: the next one that is open for this kind.
    const open = dayPicked || f === 'story' ? undefined : nextOpen(f);
    const day = open?.date ?? date;
    setDate(day);
    setRemakeOf(target?.remakeOf ?? defaultRemake(day, f));
  }

  /* ---------- writing ---------- */

  const [secs, setSecs] = useState<number | null>(null); // null when not writing
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');

  /** Saves it as a draft in its place on Plan. */
  async function put({ pkg, caption }: Words): Promise<string> {
    const feed = hasCaption(format);
    const hooks = 'hooks' in pkg ? pkg.hooks.map((h) => h.line) : [];
    const id = openedId ?? existing?.id ?? first.id;
    // The words that were there can be brought back on the post's page.
    const was = live.find((p) => p.id === id);
    if (was?.pkg) writeKept<{ id: string; words: Words } | null>('words-before', { id, words: { pkg: was.pkg, caption: was.caption ?? '' } }, null);
    await upsertPost({
      id,
      date,
      time,
      format,
      theme: slot?.theme ?? (feed ? 'Feed post' : 'Story'),
      status: feed ? 'idea' : 'ready',
      idea: text.trim() || undefined,
      firstLine: feed ? caption.split('\n').find((l) => l.trim())?.trim() : text.trim() || 'Story frames',
      caption: feed ? caption : undefined,
      ask: feed ? askKey : undefined,
      hashtags: feed ? hashtagsFor(date, settings, format) : undefined,
      remakeOf: feed && remakeOf && !quoteOn ? remakeOf : undefined,
      captionOpen: feed ? captionOpenOf(date, format, caption, hooks) : undefined,
      pkg,
    });
    saved.current = true;
    dropWork(first.id, today);
    if (photo && format !== 'reel' && feed) await keepPhoto(id, photo);
    if (fromIdea) await markUsed(fromIdea, date);
    return id;
  }

  async function write() {
    setError('');
    setRetrying(false);
    setSetup(false);
    setSecs(0);
    window.scrollTo(0, 0);
    const start = Date.now();
    // A seconds counter while it writes: full thinking can take a minute.
    const tick = window.setInterval(() => here.current && setSecs(Math.round((Date.now() - start) / 1000)), 1000);
    try {
      const request = buildRequest({
        format,
        date,
        settings,
        posts: live,
        ask: askKey,
        idea: quoteOn ? note : text,
        remakeOf,
        lineType: lineType ?? undefined,
        ...(quoteOn ? { quote: text, quoteBy } : {}),
      });
      const id = await put(await writePost(request, { date, time, format }, live, settings, () => here.current && setRetrying(true)));
      if (here.current) onSaved(id);
      else toast(`Your ${KIND[format].toLowerCase()} for ${shortLabel(date)} is written. It is on Plan.`, 'good', 5000);
    } catch (e) {
      if (here.current) setError((e as Error).message);
      else toast('Your post could not be written. What you typed is still in Create.', 'warn', 5000);
    } finally {
      clearInterval(tick);
      if (here.current) setSecs(null);
    }
  }

  /** Only another day: the words stay as they are. */
  async function move() {
    await upsertPost({ ...opened!, date, time, theme: slot?.theme ?? opened!.theme });
    saved.current = true;
    dropWork(first.id, today);
    toast(`Moved to ${shortLabel(date)}`);
    onSaved(opened!.id);
  }

  if (first.pkg && start.back)
    return <LeftHere work={{ ...first, pkg: first.pkg }} settings={settings} posts={live} onSaved={onSaved} onNew={onFresh} />;
  if (secs !== null) return <WritingCard what={`Your ${KIND[format].toLowerCase()} for ${shortLabel(date)}`} secs={secs} retrying={retrying} reel={format === 'reel'} />;

  const unused = unusedIdeas(settings.ideas).length;
  const under = story ? ['a few frames to put up that day'] : [slot ? clockOf(time) : '', opened && !moved ? 'the post you opened' : isNext ? 'your next open day' : (fest?.name ?? '')].filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      <h2 className="m-0 px-1 font-display text-[22px] font-semibold">{openedId ? 'Change what it is about' : 'What do you want to say?'}</h2>

      <section className="rounded-2xl border-2 border-line-strong bg-card p-3 flex flex-col gap-2 focus-within:border-accent">
        <label className="sr-only" htmlFor="idea">
          An idea or a line (you can leave it empty)
        </label>
        <textarea
          id="idea"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={text.length > 80 ? 5 : 3}
          maxLength={exact && canQuote ? 300 : 500}
          placeholder={format === 'story' ? 'An idea, or leave this empty (like “poll: coffee or tea?”)' : 'Type an idea or a line, or leave this empty'}
          className="w-full resize-none bg-transparent px-1 py-1 text-base leading-relaxed outline-none"
        />
        <div className="flex items-center gap-2">
          {thumb ? (
            <span className="flex items-center gap-2 text-sm">
              <img src={thumb} alt="Your photo" className="w-11 h-11 rounded-lg object-cover" />
              <button type="button" aria-label="Take the photo out" onClick={() => pickPhoto(null)} className="w-11 h-11 flex items-center justify-center text-muted cursor-pointer">
                <X size={18} aria-hidden="true" />
              </button>
            </span>
          ) : (
            <label className="relative min-h-11 px-1 flex items-center gap-2 text-[15px] text-ink-soft cursor-pointer rounded-lg focus-within:outline-2 focus-within:outline-accent">
              <ImagePlus size={20} aria-hidden="true" />
              Add a photo
              <input
                type="file"
                accept="image/*"
                className="absolute opacity-0 w-px h-px"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = ''; // the same photo can be picked again
                  if (file) pickPhoto(file);
                }}
              />
            </label>
          )}
          {text && (
            <button type="button" onClick={clear} className="ml-auto min-h-11 px-2 text-sm text-muted cursor-pointer">
              Clear
            </button>
          )}
        </div>
        {text.trim() && canQuote && (
          <Choice label="How to use what you typed" options={{ idea: 'It is an idea', exact: 'Use my exact words' }} value={exact ? 'exact' : 'idea'} onPick={(v) => setExact(v === 'exact')} />
        )}
        {quoteOn && <QuoteBox quote={text} by={quoteBy} onBy={setQuoteBy} recentLines={recentLines(live)} />}
      </section>

      <section className="rounded-2xl border border-line bg-card">
        <button type="button" aria-expanded={setup} onClick={() => setSetup(!setup)} className="w-full min-h-16 px-4 py-2.5 flex items-center gap-3 text-left cursor-pointer">
          <span className="flex-1 min-w-0">
            <span className="block text-base">
              {KIND[format]} for {shortLabel(date)}
            </span>
            {under.length > 0 && <span className="block text-sm text-muted">{under.join(', ')}</span>}
            {remakeOf && !quoteOn && !story && <span className="block truncate text-sm text-muted">A new take on “{remakeOf}”</span>}
          </span>
          <span className="shrink-0 text-[15px] font-semibold quiet-link">{setup ? 'Close' : 'Change'}</span>
        </button>
        {setup && (
          <div className="px-4 pb-4 flex flex-col gap-4">
            <Field label="Kind">
              <Choice label="Kind" options={KIND} value={format} onPick={pickKind} />
            </Field>
            <Field label="Day">
              <div role="group" aria-label="Day" className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1">
                {upcoming.slice(0, 12).map((u) => {
                  const p = feedPost(u.date, u.format);
                  const taken = !!draftAt(u.date, u.format) || (!!p && (p.status === 'ready' || p.status === 'posted' || !!p.pkg));
                  return (
                    <button
                      key={`${u.date}-${u.format}`}
                      type="button"
                      aria-pressed={slot === u}
                      onClick={() => pickDay(u)}
                      className={`shrink-0 min-h-14 min-w-16 rounded-xl border px-3 flex flex-col items-center justify-center leading-tight cursor-pointer ${slot === u ? 'border-accent bg-raised font-semibold' : 'border-line'}`}
                    >
                      <span className="text-sm">{shortLabel(u.date).slice(0, 6)}</span>
                      <span className="text-xs text-muted font-normal">{taken ? 'written' : KIND[u.format].toLowerCase()}</span>
                    </button>
                  );
                })}
              </div>
            </Field>
            {!story && !quoteOn && (
              <details className="group">
                <summary className="cursor-pointer min-h-11 flex items-center gap-1 text-sm text-muted">
                  More choices
                  <ChevronRight size={16} className="transition-transform group-open:rotate-90" aria-hidden="true" />
                </summary>
                <div className="flex flex-col gap-4 pt-1">
                  {!fest && (
                    <Field label="First line">
                      <Choice label="First line" options={LINE_TYPES} value={lineType ?? dayLine} onPick={setLineType} />
                    </Field>
                  )}
                  <Field label="Make a past post again">
                    <RemakePicker value={remakeOf} onPick={setRemakeOf} settings={settings} posts={live} />
                    {remakeOf && <p className="m-0 text-xs text-muted">Same message, new footage and slightly new words.</p>}
                  </Field>
                  <p className="m-0 text-xs text-muted">The caption ends with: {askKey === 'send' ? 'For someone…' : 'Save this for…'}</p>
                </div>
              </details>
            )}
          </div>
        )}
      </section>

      {wentOut && !openedId && <p className="m-0 px-1 text-sm text-warn">A post already went out on this day. Pick another day for this one.</p>}
      {format === 'carousel' && <CarouselNote date={date} posts={live} />}
      {claudes && !other && !wentOut && (
        <p className="m-0 rounded-2xl border border-warn-line bg-warn-ground px-4 py-3 text-sm">
          This day has the reel draft “{claudes.title}” already. If you write this one too, you choose on Plan which one goes out.
        </p>
      )}
      {other && (
        <div className="flex items-center gap-3 rounded-2xl border border-warn-line bg-warn-ground px-4 py-2">
          <p className="m-0 flex-1 min-w-0 text-sm">
            This day already has {nameOf(other)}.{other.firstLine && <span className="block truncate text-muted">{other.firstLine}</span>}
            {openedId && <span className="block">Pick another day for this one.</span>}
          </p>
          {other.pkg && (
            <button type="button" className="shrink-0 min-h-11 px-1 text-[15px] font-semibold quiet-link cursor-pointer" onClick={() => onSaved(other.id)}>
              Open it
            </button>
          )}
        </div>
      )}

      {moved && opened.format === format && !other && (
        <Button variant="primary" className="min-h-13 text-base font-semibold" onClick={() => void move()}>
          Keep the words, move it to {shortLabel(date)}
        </Button>
      )}
      <Button variant={moved && opened.format === format && !other ? 'ghost' : 'primary'} className="min-h-13 text-base font-semibold" disabled={!!openedId && !!other} onClick={() => void write()}>
        <Sparkles size={18} aria-hidden="true" />
        {openedId ? 'Write it again' : other ? 'Write a new one in its place' : quoteOn ? 'Write the rest for me' : 'Write it for me'}
      </Button>
      {error && (
        <p role="alert" className="m-0 px-1 text-sm went-wrong">
          {error}
        </p>
      )}

      <Fold label="Pick from your saved ideas" count={unused} open={ideas} onOpen={setIdeas}>
        <IdeaBank settings={settings} onUse={useIdea} />
      </Fold>
      <Fold label="Check a caption you wrote yourself">
        <CheckTab settings={settings} />
      </Fold>
    </div>
  );
}

const recentLines = (posts: Post[]) =>
  posts
    .filter((p) => p.firstLine && p.status !== 'empty')
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p) => p.firstLine!)
    .slice(-30);

const nameOf = (p: Post) => (p.status === 'ready' ? `a finished ${KIND[p.format].toLowerCase()}` : p.pkg ? `a draft ${KIND[p.format].toLowerCase()}` : 'an idea');

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-sm text-muted">{label}</div>
      {children}
    </div>
  );
}

function Choice<K extends string>({ label, options, value, onPick }: { label: string; options: Record<K, string>; value: K; onPick: (k: K) => void }) {
  const keys = Object.keys(options) as K[];
  return (
    <div role="group" aria-label={label} className="grid gap-1 rounded-xl border border-line bg-ground p-1" style={{ gridTemplateColumns: `repeat(${keys.length}, 1fr)` }}>
      {keys.map((k) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(k)} className={`min-h-11 rounded-lg text-sm cursor-pointer ${value === k ? 'bg-raised text-ink font-semibold' : 'text-muted'}`}>
          {options[k]}
        </button>
      ))}
    </div>
  );
}

/** A row that opens in place. What is in it is only there while it is open. */
function Fold({ label, count, open: held, onOpen, children }: { label: string; count?: number; open?: boolean; onOpen?: (open: boolean) => void; children: ReactNode }) {
  const [own, setOwn] = useState(false);
  const open = held ?? own;
  return (
    <section className="rounded-2xl border border-line bg-card">
      <button type="button" aria-expanded={open} onClick={() => (onOpen ?? setOwn)(!open)} className="w-full min-h-14 px-4 flex items-center gap-2 text-left text-[15px] cursor-pointer">
        <span className="flex-1">{label}</span>
        {!!count && <span className="text-muted">{count}</span>}
        <ChevronRight size={18} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}

function RemakePicker({ value, onPick, settings, posts }: { value: string; onPick: (line: string) => void; settings: Settings; posts: Post[] }) {
  const bank = settings.remakeBank ?? [];
  const unused = new Set(nextRemakes(posts, settings).map((n) => n.line));
  return (
    <select aria-label="Make a past post again" value={value} onChange={(e) => onPick(e.target.value)} className="min-h-11 w-full rounded-xl border border-line bg-ground px-3 text-sm">
      <option value="">None</option>
      <optgroup label="Your best ones, in order">
        {bank.map((r) => (
          <option key={r.line} value={r.line}>
            {unused.has(r.line) ? '' : '✓ '}
            {r.line} · {r.proof}
          </option>
        ))}
      </optgroup>
      <optgroup label="Your posts">
        {posts
          .filter((p) => p.status === 'posted' && p.firstLine && !bank.some((r) => r.line === p.firstLine))
          .map((p) => (
            <option key={p.id} value={p.firstLine}>
              {p.firstLine}
            </option>
          ))}
      </optgroup>
    </select>
  );
}

function CarouselNote({ date, posts }: { date: string; posts: Post[] }) {
  if (isCarouselThursday(date)) return <p className="m-0 px-1 text-sm text-muted">Part of the Thursday carousel test: a list people keep, one thought on each slide.</p>;
  const others = extraCarousels(posts, date.slice(0, 7)).filter((p) => p.date !== date);
  return others.length ? (
    <p className="m-0 px-1 text-sm text-warn">
      You already have a carousel this month ({shortLabel(others[0].date)}). Carousels did 0.28x your usual; the playbook says one test a month at most.
    </p>
  ) : (
    <p className="m-0 px-1 text-sm text-muted">Your monthly carousel test: a list to send (like “7 good morning wishes for the people you love”), not quote slides.</p>
  );
}

function useUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return url;
}

/** A post written in Create before it saved by itself, never put on Plan. Throwing it away takes a second tap. */
function LeftHere({ work, settings, posts, onSaved, onNew }: { work: Work & { pkg: CreateResponse }; settings: Settings; posts: Post[]; onSaved: (id: string) => void; onNew: () => void }) {
  const [sure, setSure] = useState(false);
  const { date, format, pkg, caption } = work;
  const day = shortLabel(date);
  const mine = posts.find((p) => p.id === work.openedId);
  const there = bestOf(posts.filter((p) => p.date === date && p.status !== 'posted' && samePlace(date, settings, p.format, format) && p.id !== work.openedId));
  const taken = !mine && there?.pkg;
  async function save() {
    const slot = planSlot(date, settings, format);
    const id = mine?.id ?? there?.id ?? work.id;
    if (taken) writeKept<{ id: string; words: Words } | null>('words-before', { id, words: { pkg: there.pkg!, caption: there.caption ?? '' } }, null);
    const feed = hasCaption(format);
    await upsertPost({
      ...(mine ?? { theme: slot?.theme ?? (feed ? 'Feed post' : 'Story'), time: slot?.time ?? '07:00' }),
      id,
      date,
      format,
      status: feed ? 'idea' : 'ready',
      idea: (work.mode === 'quote' ? work.quote : work.idea).trim() || undefined,
      firstLine: feed ? caption.split('\n').find((l) => l.trim())?.trim() : work.idea || 'Story frames',
      caption: feed ? caption : undefined,
      ask: feed ? (work.draftAsk ?? mine?.ask ?? nextAsk(posts, todayIST(), settings.askMode, format)) : undefined,
      hashtags: feed ? hashtagsFor(date, settings, format) : undefined,
      remakeOf: (feed && work.mode !== 'quote' && work.remakeOf) || undefined,
      captionOpen: feed ? captionOpenOf(date, format, caption, 'hooks' in pkg ? pkg.hooks.map((h) => h.line) : []) : undefined,
      pkg,
    });
    dropWork(work.id, todayIST());
    if (work.fromIdea) await markUsed(work.fromIdea, date);
    onSaved(id);
  }
  return (
    <Card tone="info">
      <CardHeader title={mine ? `Your changes for ${day} are not saved yet` : `A post you wrote for ${day} is not saved yet`} />
      <p className="m-0 text-[15px] line-clamp-3">{caption || work.idea || 'Story frames'}</p>
      {taken && <p className="m-0 text-sm text-warn">That day has {nameOf(there)} now. This one would take its place.</p>}
      <Button variant="primary" onClick={() => void save()}>
        {taken ? 'Put it in its place' : 'Save it and open it'}
      </Button>
      <Button
        onClick={() => {
          if (!sure) return setSure(true);
          dropWork(work.id, todayIST());
          onNew();
        }}
      >
        {sure ? 'Sure? Tap again' : mine ? 'Undo changes' : 'Throw it away'}
      </Button>
      <Button variant="quiet" onClick={onNew}>
        Start a new post
      </Button>
    </Card>
  );
}

/** While it is written: what is happening, and the shape of what is coming. */
function WritingCard({ what, secs, retrying, reel }: { what: string; secs: number; retrying: boolean; reel: boolean }) {
  const stage = retrying ? 'The AI is busy. Waiting a moment, then trying again.' : secs < 8 ? 'Reading your recent posts and the plan…' : secs < 30 ? 'Drafting lines and keeping the strongest…' : 'Writing the caption and the picture, then checking it…';
  return (
    <Card>
      <CardHeader title={what} right={<span className="text-sm text-muted">{secs}s</span>} />
      <div className="flex items-center gap-3">
        <div className={`shrink-0 rounded-xl bg-raised animate-pulse ${reel ? 'w-[72px] aspect-[9/16]' : 'w-[84px] aspect-[4/5]'}`} aria-hidden="true" />
        <div className="flex-1 flex flex-col gap-2">
          <div className="text-[15px] font-medium" aria-live="polite">
            {stage}
          </div>
          <div className="h-2.5 w-11/12 rounded bg-raised animate-pulse" aria-hidden="true" />
          <div className="h-2.5 w-3/4 rounded bg-raised animate-pulse" aria-hidden="true" />
        </div>
      </div>
      <p className="m-0 text-sm text-muted">This often takes 20 to 60 seconds. You can look around in Socia, but keep it open.</p>
    </Card>
  );
}
