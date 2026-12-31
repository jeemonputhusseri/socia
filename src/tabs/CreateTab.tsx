import { useEffect, useMemo, useRef, useState } from 'react';
import type { CreateResponse, ReviewFix, ReviewResult } from '../contracts';
import { PenLine, RefreshCw, Sparkles } from 'lucide-react';
import { Button, Card, CardHeader } from '../ui';
import { createPackage, reviewPackage } from '../api';
import { QuoteBox } from '../components/QuoteBox';
import { applyFix } from '../reviewApply';
import { buildRequest, hasCaption, hashtagsFor, isRemakeDay, nextAsk, nextRemakes, planSlot, planSlots, type AskKey, type Format, type PlanSlot } from '../brief';
import { festivalOn } from '../festivals';
import { bestOf, extraCarousels, isCarouselThursday, samePlace } from '../week';
import { checkPost, composeCaption, fixEasy, summarise } from '../check';
import { CheckCard } from '../components/CheckCard';
import { ownQuote } from '../quoteMode';
import { coverFollows } from '../cover';
import { GoToMaker, PackageView } from '../components/PackageView';
import { PostPreview } from '../components/PostPreview';
import { greetingOptions, splitCover } from '../greetings';
import { captionOpenOf, LINE_TYPES, lineTypeFor, swapQuoteLine, type LineType } from '../creative';
import { IdeaBank } from '../components/IdeaBank';
import { markUsed } from '../ideas';
import { baseOf, dropWork, keepWork, readWorks, workFor, type Work } from '../createWork';
import { toast } from '../toast';
import { CheckTab } from './CheckTab';
import { newId, upsertPost, type Post } from '../db';
import { addDays, shortLabel, todayIST, weekdayOf, yearOf } from '../dates';
import type { Settings } from '../settings';

type Target = { date?: string; remakeOf?: string; format?: 'story' | 'photo' } | null;
interface Props {
  settings: Settings;
  posts: Post[];
  target: Target;
  onSaved: () => void;
}

/** Which of a day's posts this is, as Plan asks for it. */
const whichOf = (f: Format) => (f === 'story' ? 'story' : f === 'reel' ? undefined : 'photo');

/** Create, opened on what fits: a day's draft, the work you left unsaved, or a new post for the next open day. */
export function CreateTab({ target, ...rest }: Props) {
  const [at, setAt] = useState<{ target: Target; fresh: boolean; run: number }>({ target, fresh: false, run: 0 });
  return <Writer key={at.run} {...rest} target={at.target} fresh={at.fresh} onOpen={(to, fresh) => setAt((a) => ({ target: to, fresh, run: a.run + 1 }))} />;
}

interface WriterProps extends Props {
  /** A new post was asked for: the work left unsaved waits. */
  fresh: boolean;
  onOpen: (target: Target, fresh: boolean) => void;
}

function Writer({ settings, posts, target, onSaved, fresh, onOpen }: WriterProps) {
  const today = todayIST();
  const live = posts.filter((p) => !p.deleted_at);

  // Planned posts of the next 14 days (reels, photo days, and festivals on rest days), earliest first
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

  // Worked out once, as the screen opens.
  const [start] = useState(() => {
    // The next day with nothing written. A day with a draft is not open: its draft would be written over.
    const open = upcoming.find((u) => {
      const p = feedPost(u.date, u.format);
      return !p || p.status === 'empty' || (p.status === 'idea' && !p.pkg);
    });
    const date = target?.date ?? open?.date ?? upcoming[0]?.date ?? today;
    const story = target?.format === 'story';
    // On a day with a reel and a photo: the one asked for, or the open one.
    const wants: Format = story ? 'story' : ((target?.date ? planSlot(date, settings, target.format === 'photo' ? 'image' : 'reel') : (open ?? upcoming[0]))?.format ?? 'reel');
    const fits = (f: Format) => samePlace(date, settings, f, wants);
    // A draft, or a Ready post, opens to be changed and saved again (a posted one stays as it went out).
    const opens = target?.date ? bestOf(live.filter((p) => p.date === target.date && fits(p.format) && (p.status === 'idea' || p.status === 'ready') && p.pkg)) : undefined;
    const plan: Work = {
      id: newId(),
      at: 0,
      date,
      format: opens?.format ?? wants,
      mode: 'socia',
      idea: opens?.idea ?? '',
      quote: '',
      quoteBy: '',
      lineType: null,
      fromIdea: null,
      remakeOf: opens ? (opens.remakeOf ?? '') : (target?.remakeOf ?? defaultRemake(date, wants)),
      pkg: opens?.pkg ? splitCover(opens.pkg) : null,
      caption: opens?.caption ?? '',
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
  const [idea, setIdea] = useState(first.idea);
  // My quote: the creator types the line; it is rated, then the post is written around it word for word.
  const [mode, setMode] = useState<'socia' | 'quote'>(first.mode);
  const [quote, setQuote] = useState(first.quote);
  const [quoteBy, setQuoteBy] = useState(first.quoteBy);
  const [lineType, setLineType] = useState<LineType | null>(first.lineType); // null: the day's rotation
  const [fromIdea, setFromIdea] = useState<string | null>(first.fromIdea); // idea-bank id the post is written from
  const [remakeOf, setRemakeOf] = useState(first.remakeOf);
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [secs, setSecs] = useState(0);
  // A seconds counter while Gemini writes: full thinking can take a minute.
  useEffect(() => {
    if (!busy) return;
    setSecs(0);
    const t0 = Date.now();
    const tick = window.setInterval(() => setSecs(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(tick);
  }, [busy]);
  const [error, setError] = useState('');
  const [pkg, setPkg] = useState<CreateResponse | null>(first.pkg);
  const [editing, setEditing] = useState(false);
  // Once a post is written, the setup folds into one line; Change opens it again.
  const [setupOpen, setSetupOpen] = useState(false);
  const [review_, setReview] = useState<ReviewResult | null>(null);
  const [applied, setApplied] = useState<Set<number>>(new Set());
  // A new package (written, or a draft opened) starts without an old review or edit mode.
  const pkgKind = pkg?.kind;
  useEffect(() => {
    if (!busy) return;
    setEditing(false);
    setReview(null);
  }, [busy, pkgKind]);
  const [caption, setCaption] = useState(first.caption);

  const [draftAsk, setDraftAsk] = useState<AskKey | null>(first.draftAsk);
  const [openedId, setOpenedId] = useState<string | null>(first.openedId); // the saved post this changes, if any
  const [asking, setAsking] = useState(false); // saving would replace another draft: asked first

  // Kept on this device while it is not saved, so another tab, Back or a closed app loses nothing.
  const work: Work = { ...first, date, format, mode, idea, quote, quoteBy, lineType, fromIdea, remakeOf, pkg, caption, draftAsk, openedId };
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

  const slot = upcoming.find((u) => u.date === date && (format === 'story' || samePlace(date, settings, u.format, format)));
  // The evening photo is an ordinary one, also on a festival.
  const fest = slot?.second ? undefined : festivalOn(date);
  const dayLine: LineType = (slot?.time ?? '07:00') < '12:00' ? lineTypeFor(date) : 'thought'; // the other one is a morning wish
  const quoteOn = mode === 'quote' && (format === 'reel' || format === 'image');
  const myQuote = quoteOn ? { quote, quoteBy } : {};
  const recentLines = useMemo(() => [...live].filter((p) => p.firstLine && p.status !== 'empty').sort((a, b) => a.date.localeCompare(b.date)).map((p) => p.firstLine!).slice(-30), [live]);
  const hashtags = hashtagsFor(date, settings, format);
  // Where the day has one post, a carousel or image replaces the reel. Story frames are separate.
  // What went out is never replaced: a post saved on that day stands next to it.
  const story = !hasCaption(format);
  const sameDay = live.filter((p) => p.date === date && samePlace(date, settings, p.format, format));
  const wentOut = sameDay.find((p) => p.status === 'posted');
  const existing = sameDay.find((p) => p.id === openedId && p.status !== 'posted') ?? bestOf(sameDay.filter((p) => p.status !== 'posted'));
  // Another draft (or Ready post) is on that day already. Not the one open here: that one is meant to change.
  const other = existing && existing.id !== openedId && (existing.pkg || existing.firstLine || existing.idea) ? existing : undefined;

  // Alternate the ask: whichever was used less in the last 14 days (a reviewed draft keeps its own)
  const askKey: AskKey = draftAsk ?? nextAsk(live, today, settings.askMode, format);

  const hookLines = pkg && 'hooks' in pkg ? pkg.hooks.map((h) => h.line) : [];
  const results = caption && pkg
    ? checkPost(caption, { morning: (slot?.time ?? '07:00') < '12:00', hashtagSet: hashtags, hardDay: /hard|heal/i.test(slot?.theme ?? ''), year: yearOf(date), lead: captionOpenOf(date, format, caption, hookLines) === 'lead' }, settings, pkg)
    : [];
  // The fixes that need no decision, made in one tap (none left: no button).
  const easy = pkg && caption ? fixEasy(caption, settings, pkg) : null;
  const canFix = !!easy && (easy.text !== caption || JSON.stringify(easy.pkg) !== JSON.stringify(pkg));
  const { fails } = summarise(results);
  // Cover greetings for a reel, scored for this day (best first).
  const morningPost = (slot?.time ?? '07:00') < '12:00';
  const greetings = format === 'reel' ? greetingOptions(date, morningPost, live) : undefined;

  async function write() {
    setBusy(true);
    setRetrying(false);
    setError('');
    const req = buildRequest({ format, date, settings, posts: live, ask: askKey, idea, remakeOf, lineType: lineType ?? undefined, ...myQuote });
    try {
      let out = await createPackage(req, { retry: true, onRetry: () => setRetrying(true) });
      // The greeting is its own text: start with the day's best option (none on an evening post).
      if (out.kind === 'reel' && out.greeting === undefined) {
        const best = greetingOptions(date, morningPost, live)[0];
        out = { ...out, greeting: morningPost || fest ? (best?.text ?? '') : '' };
      }
      const words = out.kind !== 'story' ? composeCaption(out.caption, settings, hashtags, yearOf(date)) : '';
      if (!here.current) {
        // You went to another screen while it was being written: it waits in Create.
        keepWork({ ...work, pkg: out, caption: words, at: Date.now() }, today);
        toast('Your post is written. Open Create to read it.', 'good', 5000);
        return;
      }
      setPkg(out);
      setSetupOpen(false);
      setCaption(words);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setRetrying(false);
    }
  }

  /** Claude reads the post as it is now; its fixes join the check. */
  async function review() {
    if (!pkg) return;
    // A saved draft written around your own line says so itself.
    const own = ownQuote(pkg);
    const request = buildRequest({ format, date, settings, posts: live, ask: askKey, idea, remakeOf, lineType: lineType ?? undefined, ...(own ? { quote: own.quote, quoteBy: own.by } : {}) });
    setReview(await reviewPackage({ request, pkg, caption: hasCaption(format) ? caption : '' }));
    setApplied(new Set());
  }

  function applyReview(fix: ReviewFix, i: number) {
    if (!pkg) return;
    const out = applyFix(pkg, caption, fix);
    if (!out.applied) {
      toast('That text has changed since. Edit it by hand, or ask Claude again.', 'warn');
      return;
    }
    setPkg(out.pkg);
    setCaption(out.caption);
    setApplied(new Set(applied).add(i));
  }

  function pickHook(line: string) {
    // The quote line may be line 1 or, in the caption test, the line after the lead line.
    setCaption(swapQuoteLine(caption, hookLines, line));
    if (pkg) setPkg(coverFollows(pkg, caption, line)); // the words on the video or photo too
  }

  async function save(replace = false) {
    if (!pkg) return;
    if (other && !replace) return setAsking(true);
    setAsking(false);
    const feed = hasCaption(format);
    const firstLine = feed ? caption.split('\n').find((l) => l.trim())?.trim() : idea || 'Story frames';
    await upsertPost({
      id: existing?.id ?? newId(),
      date,
      time: slot?.time ?? '07:00',
      format,
      theme: slot?.theme ?? (feed ? 'Feed post' : 'Story'),
      status: feed && fails ? 'idea' : 'ready',
      idea: (quoteOn ? quote.trim() : idea) || undefined,
      firstLine,
      caption: feed ? caption : undefined,
      ask: feed ? askKey : undefined,
      hashtags: feed ? hashtags : undefined,
      remakeOf: feed && remakeOf && !quoteOn ? remakeOf : undefined,
      captionOpen: feed ? captionOpenOf(date, format, caption, hookLines) : undefined,
      pkg,
    });
    saved.current = true;
    dropWork(first.id, today);
    if (fromIdea) await markUsed(fromIdea, date);
    toast(feed && fails ? 'Saved as an idea: fix the caption to make it Ready' : `Saved to Plan · ${shortLabel(date)}`, feed && fails ? 'warn' : 'good');
    setFromIdea(null);
    setEditing(false);
    setReview(null);
    setPkg(null);
    setCaption('');
    setIdea('');
    setQuote('');
    setQuoteBy('');
    setMode('socia');
    setRemakeOf('');
    setDraftAsk(null);
    setOpenedId(null);
    onSaved();
  }

  const showSetup = !pkg || setupOpen;
  const handle = settings.pageName ? settings.pageName.replace(/^@/, '') : 'life.is.beautiful_._';

  return (
    <div className="flex flex-col gap-3">
      {start.back && (
        <LeftHere
          day={shortLabel(first.date)}
          changes={!!first.openedId}
          onNew={target?.date ? undefined : () => onOpen(null, true)}
          onDrop={() => {
            saved.current = true;
            dropWork(first.id, today);
            onOpen(first.openedId ? { date: first.date, format: whichOf(first.format) } : target, false);
          }}
        />
      )}
      {showSetup ? (
        <Card tone={pkg ? 'default' : 'hero'}>
          <CardHeader
            eyebrow={pkg ? 'Change, then write again' : 'New post'}
            title={slot ? `${shortLabel(date)} · ${slot.theme}` : shortLabel(date)}
            right={
              pkg ? (
                <Button variant="quiet" className="px-2" onClick={() => setSetupOpen(false)}>
                  Close
                </Button>
              ) : undefined
            }
          />
          <div role="group" aria-label="Format" className="grid grid-cols-4 gap-1 rounded-xl border border-line bg-ground p-1">
            {(['reel', 'image', 'carousel', 'story'] as Format[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={format === f}
                onClick={() => {
                  setFormat(f);
                  setPkg(null);
                }}
                className={`min-h-10 rounded-lg text-sm capitalize ${format === f ? 'bg-accent text-ground font-semibold' : 'text-muted'}`}
              >
                {f}
              </button>
            ))}
          </div>

          {(format === 'reel' || format === 'image') && (
            <div role="group" aria-label="Who writes the line" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-ground p-1">
              {(
                [
                  ['socia', 'Socia writes the line'],
                  ['quote', 'My quote'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => {
                    setMode(m);
                    setPkg(null);
                  }}
                  className={`min-h-10 rounded-lg text-sm ${mode === m ? 'bg-raised text-ink font-semibold border border-accent' : 'text-muted'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div role="group" aria-label="Day" className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {upcoming.slice(0, 9).map((u) => {
              const p = feedPost(u.date, u.format);
              const on = slot === u;
              const done = p && (p.status === 'ready' || p.status === 'posted');
              return (
                <button
                  key={`${u.date}-${u.format}`}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${shortLabel(u.date)}, ${u.format}${done ? ', done' : ''}`}
                  onClick={() => {
                    setDate(u.date);
                    // Story stays story; otherwise follow the day's plan (image Thursdays default to Image).
                    setFormat((f) => (f === 'story' ? f : u.format));
                    setRemakeOf(defaultRemake(u.date, u.format));
                    if (format !== 'story' && format !== u.format) setPkg(null); // as with the format buttons above
                    setLineType(null);
                    setDraftAsk(null);
                    setOpenedId(null);
                    setAsking(false);
                  }}
                  className={`shrink-0 min-h-12 min-w-14 rounded-xl border px-2.5 flex flex-col items-center justify-center leading-tight ${on ? 'border-accent bg-raised' : 'border-line'}`}
                >
                  <span className={`text-[11px] ${on ? 'text-accent font-semibold' : 'text-muted'}`}>{shortLabel(u.date).slice(0, 3)}</span>
                  <span className={`text-sm ${on ? 'font-semibold' : ''}`}>
                    {shortLabel(u.date).slice(4, 6)}
                    {done ? ' ✓' : ''}
                    {u.format === 'image' ? ' ·img' : u.format === 'carousel' ? ' ·slides' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          {format !== 'story' && !fest && !quoteOn && (
            <div role="group" aria-label="First line" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-ground p-1">
              {(['thought', 'wish'] as LineType[]).map((t) => {
                const on = (lineType ?? dayLine) === t;
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setLineType(t)}
                    className={`min-h-10 rounded-lg text-sm ${on ? 'bg-raised text-ink font-semibold border border-accent' : 'text-muted'}`}
                  >
                    {LINE_TYPES[t]}
                    {!lineType && on ? <span className="font-normal text-muted"> · today</span> : null}
                  </button>
                );
              })}
            </div>
          )}
          <div className="text-xs text-muted">
            {slot ? `${slot.time} · ` : ''}ends: {askKey === 'send' ? 'For someone…' : 'Save this for…'}
          </div>
          {quoteOn ? (
            <QuoteBox
              quote={quote}
              onQuote={setQuote}
              by={quoteBy}
              onBy={setQuoteBy}
              recentLines={recentLines}
            />
          ) : (
            <>
          <label className="sr-only" htmlFor="idea">
            Idea (optional)
          </label>
          <textarea
            id="idea"
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            rows={idea.length > 60 ? 3 : 2}
            placeholder={
              format === 'story'
                ? 'Your idea, if you have one (e.g. poll: coffee or tea?)'
                : format === 'carousel'
                  ? 'Your idea, if you have one (e.g. five small things for a heavy morning)'
                  : 'Your idea, if you have one (e.g. rain on the window, soft start)'
            }
            className="rounded-xl border border-line bg-ground px-3 py-2.5 text-sm leading-snug"
          />
            </>
          )}
          {hasCaption(format) && !quoteOn && (
            <>
              <label className="text-xs text-muted" htmlFor="remake">
                Remake of a past post (optional)
              </label>
              <select id="remake" value={remakeOf} onChange={(e) => setRemakeOf(e.target.value)} className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm">
                <option value="">None</option>
                <optgroup label="Remake bank · proven winners, in order">
                  {(settings.remakeBank ?? []).map((r) => {
                    const used = !nextRemakes(live, settings).some((n) => n.line === r.line);
                    return (
                      <option key={r.line} value={r.line}>
                        {used ? '✓ ' : ''}
                        {r.line} · {r.proof}
                      </option>
                    );
                  })}
                </optgroup>
                <optgroup label="Your posts">
                  {live
                    .filter((p) => p.status === 'posted' && p.firstLine && !(settings.remakeBank ?? []).some((r) => r.line === p.firstLine))
                    .map((p) => (
                      <option key={p.id} value={p.firstLine}>
                        {p.firstLine}
                      </option>
                    ))}
                </optgroup>
              </select>
              {remakeOf && (
                <p className="m-0 text-xs text-socia">
                  Same message, new footage and slightly new words. Post it like any other reel.
                </p>
              )}
            </>
          )}
          {format === 'carousel' &&
            (() => {
              if (isCarouselThursday(date)) return <p className="m-0 text-xs text-muted">Part of the Thursday carousel test: a list people keep, one thought on each slide.</p>;
              const others = extraCarousels(live, date.slice(0, 7)).filter((p) => p.date !== date);
              return others.length ? (
                <p className="m-0 text-xs text-warn">
                  You already have a carousel this month ({shortLabel(others[0].date)}). Carousels did 0.28x your usual; the playbook says one test a month at most.
                </p>
              ) : (
                <p className="m-0 text-xs text-muted">Your monthly carousel test: a sendable list (like "7 good morning wishes for the people you love"), not quote slides.</p>
              );
            })()}
          {wentOut && <p className="m-0 text-xs text-warn">A post already went out on this day, and Plan shows that one. Pick another day for this post.</p>}
          {other && (
            <div className="flex items-center gap-3 rounded-xl border border-info-line bg-info-ground px-3 py-2">
              <p className="m-0 flex-1 min-w-0 text-sm">
                This day already has {nameOf(other)}.{other.firstLine && <span className="block truncate text-xs text-muted">{other.firstLine}</span>}
              </p>
              {other.pkg && (
                <Button className="shrink-0 px-3" onClick={() => onOpen({ date, format: whichOf(format) }, false)}>
                  Open it
                </Button>
              )}
            </div>
          )}
          <Button variant="primary" onClick={write} disabled={busy || (quoteOn && !quote.trim())}>
            <Sparkles size={16} aria-hidden="true" />
            {busy ? (retrying ? 'Busy, trying again…' : `Writing… ${secs}s`) : pkg ? 'Write again' : quoteOn ? 'Create the post from my quote' : 'Write'}
          </Button>
          {error && <p className="m-0 text-sm text-bad">{error}</p>}
        </Card>
      ) : (
        <Card className="!py-3">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-accent truncate">
                {format} · {shortLabel(date).slice(0, 6)}
                {format !== 'story' ? ` · ${fest ? 'wish' : (lineType ?? dayLine)}` : ''}
              </div>
              <div className="text-sm font-medium line-clamp-2">
                {slot ? `${slot.time} · ` : ''}
                {slot?.theme ?? 'Post'}
                {quoteOn && quote.trim() ? ` · "${quote.trim()}"` : idea ? ` · ${idea}` : ''}
              </div>
            </div>
            <Button variant="quiet" className="px-2" onClick={() => setSetupOpen(true)}>
              Change
            </Button>
            <Button className="px-3" onClick={write} disabled={busy}>
              <RefreshCw size={15} aria-hidden="true" className={busy ? 'animate-spin' : ''} />
              {busy ? `${secs}s` : 'Again'}
            </Button>
          </div>
          {existing && pkg && openedId === existing.id && <p className="m-0 text-xs text-muted">This day's saved {existing.status === 'ready' ? 'post' : 'draft'}. Change anything, then save.</p>}
          {error && <p className="m-0 text-sm text-bad">{error}</p>}
        </Card>
      )}

      {busy && <WritingCard secs={secs} retrying={retrying} reel={format === 'reel'} />}

      {pkg && !busy && (
        <>
          <PostPreview pkg={pkg} caption={hasCaption(format) ? caption : undefined} handle={handle} />
          <GoToMaker kind={pkg.kind} />

          {/* The one check before posting: the page's rules at once, Claude's reading on a tap. */}
          <CheckCard
            key={`${date}-${format}`}
            results={results}
            onFix={
              canFix
                ? () => {
                    setCaption(easy.text);
                    if (easy.pkg) setPkg(easy.pkg);
                  }
                : undefined
            }
            ask={{ result: review_, applied, run: review, onApply: applyReview }}
          />

          <Button aria-pressed={editing} className={editing ? 'border-accent text-accent' : ''} onClick={() => setEditing(!editing)}>
            <PenLine size={16} aria-hidden="true" />
            {editing ? 'Done editing' : 'Edit the texts'}
          </Button>
          {editing && <p className="m-0 -mt-1 text-xs text-muted">Every text below is editable: hooks, cards, slides, prompts and the caption. The check above follows along.</p>}

          <PackageView
            pkg={pkg}
            caption={hasCaption(format) ? caption : undefined}
            onCaptionChange={setCaption}
            onPickHook={pickHook}
            remake={!!remakeOf}
            editing={editing}
            onEdit={setPkg}
            greetings={greetings}
            handle={handle}
            onCover={setPkg}
          />
          {/* Always within reach while you read the package. */}
          <div className="sticky bottom-24 z-20">
            {asking && other ? (
              <Card tone="warn" className="shadow-lg">
                <p className="m-0 text-sm">
                  {shortLabel(date)} already has {nameOf(other)}.{other.firstLine && <span className="block truncate text-xs text-muted">{other.firstLine}</span>}
                </p>
                <p className="m-0 text-sm font-medium">Put this one in its place?</p>
                <div className="flex gap-2">
                  <Button className="flex-1" onClick={() => setAsking(false)}>
                    Not now
                  </Button>
                  <Button variant="primary" className="flex-1" onClick={() => void save(true)}>
                    Replace it
                  </Button>
                </div>
              </Card>
            ) : (
              <Button variant="primary" className="w-full shadow-lg" onClick={() => void save()}>
                {hasCaption(format) && fails ? `Save as draft · ${fails} to fix for Ready` : `Save to Plan · ${shortLabel(date)}`}
              </Button>
            )}
          </div>
        </>
      )}

      {!pkg && !busy && (
        <>
          <IdeaBank
            settings={settings}
            onUse={(i) => {
              setFromIdea(i.id);
              setPkg(null);
              if (quoteOn) {
                // My quote: the idea's line becomes the quote (a famous one keeps its author); its note still guides the post.
                const famous = /^"(.+)" \((.+)\)$/.exec(i.text.trim());
                setQuote(famous ? famous[1] : i.text.trim());
                setQuoteBy(famous ? famous[2] : '');
                setIdea((i.note ?? '').slice(0, 500));
                document.getElementById('my-quote')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                return;
              }
              setIdea([i.text, i.note].filter(Boolean).join('\n').slice(0, 500));
              document.getElementById('idea')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
          />
          <details className="rounded-2xl border border-dashed border-line px-4 py-2">
            <summary className="cursor-pointer text-sm font-medium min-h-8 flex items-center">Check a caption you wrote yourself</summary>
            <div className="pt-3">
              <CheckTab settings={settings} />
            </div>
          </details>
        </>
      )}
    </div>
  );
}

const nameOf = (p: Post) => (p.status === 'ready' ? `a Ready ${p.format}` : p.pkg ? `a draft ${p.format}` : 'an idea');

/** Work from before, not saved to Plan yet, is open again. Throwing it away takes a second tap. */
function LeftHere({ day, changes, onNew, onDrop }: { day: string; changes: boolean; onNew?: () => void; onDrop: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <Card tone="info">
      <p className="m-0 text-sm">{changes ? `Your changes for ${day} are still here, but not saved yet.` : `This is the post you were writing for ${day}. It is not saved yet.`}</p>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => (sure ? onDrop() : setSure(true))}>
          {sure ? 'Sure? Tap again' : changes ? 'Undo changes' : 'Throw it away'}
        </Button>
        {onNew && (
          <Button className="flex-1" onClick={onNew}>
            Start a new post
          </Button>
        )}
      </div>
    </Card>
  );
}

/** While Gemini writes: what is happening, and the shape of what is coming. */
function WritingCard({ secs, retrying, reel }: { secs: number; retrying: boolean; reel: boolean }) {
  const stage = retrying ? 'The AI is busy. Waiting a moment, then trying again.' : secs < 8 ? 'Reading your recent posts and the plan…' : secs < 30 ? 'Drafting lines and keeping the strongest…' : 'Writing the caption and the visual, then checking it…';
  return (
    <Card>
      <div className="flex items-center gap-3">
        <div className={`shrink-0 rounded-xl bg-raised animate-pulse ${reel ? 'w-[72px] aspect-[9/16]' : 'w-[84px] aspect-[4/5]'}`} aria-hidden="true" />
        <div className="flex-1 flex flex-col gap-2" aria-live="polite">
          <div className="text-sm font-medium">{stage}</div>
          <div className="h-2.5 w-11/12 rounded bg-raised animate-pulse" aria-hidden="true" />
          <div className="h-2.5 w-3/4 rounded bg-raised animate-pulse" aria-hidden="true" />
          <div className="h-2.5 w-1/2 rounded bg-raised animate-pulse" aria-hidden="true" />
          <div className="text-xs text-muted">{secs}s · full thinking often takes 20 to 60 seconds. Keep Socia open on this screen.</div>
        </div>
      </div>
    </Card>
  );
}
