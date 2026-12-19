import { useEffect, useMemo, useState } from 'react';
import type { CreateResponse, ReviewResult } from '../contracts';
import { PenLine, RefreshCw, Sparkles } from 'lucide-react';
import { Button, Card, CardHeader } from '../ui';
import { createPackage, rateQuoteWithGemini, reviewPackage } from '../api';
import { QuoteBox } from '../components/QuoteBox';
import { ReviewPanel } from '../components/ReviewPanel';
import { applyFix } from '../reviewApply';
import { buildRequest, hasCaption, hashtagsFor, isRemakeDay, nextAsk, nextRemakes, planSlot, type AskKey, type Format, type PlanSlot } from '../brief';
import { festivalOn } from '../festivals';
import { carouselsInMonth } from '../week';
import { checkCaption, composeCaption, summarise } from '../check';
import { CheckPanel } from '../components/CheckPanel';
import { PackageView } from '../components/PackageView';
import { PostPreview } from '../components/PostPreview';
import { greetingOptions, splitCover } from '../greetings';
import { captionOpenOf, LINE_TYPES, lineTypeFor, swapQuoteLine, type LineType } from '../creative';
import { IdeaBank } from '../components/IdeaBank';
import { markUsed } from '../ideas';
import { toast } from '../toast';
import { CheckTab } from './CheckTab';
import { newId, upsertPost, type Post } from '../db';
import { addDays, shortLabel, todayIST, weekdayOf, yearOf } from '../dates';
import type { Settings } from '../settings';

interface Props {
  settings: Settings;
  posts: Post[];
  target: { date?: string; remakeOf?: string; format?: 'story' } | null;
  onSaved: () => void;
}

export function CreateTab({ settings, posts, target, onSaved }: Props) {
  const today = todayIST();
  const live = posts.filter((p) => !p.deleted_at);

  // Planned days in the next 14 (reel slots, image Thursdays, and festivals on rest days), earliest first
  const upcoming = useMemo(() => {
    const out: (PlanSlot & { date: string })[] = [];
    for (let i = 0; i < 14; i++) {
      const date = addDays(today, i);
      const s = planSlot(date, settings);
      const fest = festivalOn(date);
      if (s) out.push({ ...s, date });
      else if (fest) out.push({ time: '07:00', theme: `${fest.name} greeting`, set: 'sun', format: 'reel', date });
    }
    return out;
  }, [today, settings]);

  // Remake days (Wednesday, and Sunday without a line of your own) take the next unused remake-bank line.
  const defaultRemake = (d: string) => (isRemakeDay(d, settings, !!feedPost(d)?.idea) ? nextRemakes(live, settings, 1)[0]?.line ?? '' : '');

  const feedPost = (d: string) => live.find((x) => x.date === d && x.format !== 'story');
  const firstOpen = upcoming.find((u) => {
    const p = feedPost(u.date);
    return !p || p.status === 'empty' || p.status === 'idea';
  });

  const initialDate = target?.date ?? firstOpen?.date ?? upcoming[0]?.date ?? today;
  const [format, setFormat] = useState<Format>(planSlot(initialDate, settings)?.format ?? 'reel');
  const [date, setDate] = useState(initialDate);
  const [idea, setIdea] = useState('');
  // My quote: the creator types the line; it is rated, then the post is written around it word for word.
  const [mode, setMode] = useState<'socia' | 'quote'>('socia');
  const [quote, setQuote] = useState('');
  const [quoteBy, setQuoteBy] = useState('');
  const [lineType, setLineType] = useState<LineType | null>(null); // null: the day's rotation
  const [fromIdea, setFromIdea] = useState<string | null>(null); // idea-bank id the post is written from
  const [remakeOf, setRemakeOf] = useState(target?.remakeOf ?? defaultRemake(initialDate));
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
  const [pkg, setPkg] = useState<CreateResponse | null>(null);
  const [editing, setEditing] = useState(false);
  // Once a post is written, the setup folds into one line; Change opens it again.
  const [setupOpen, setSetupOpen] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [review_, setReview] = useState<ReviewResult | null>(null);
  const [reviewError, setReviewError] = useState('');
  const [applied, setApplied] = useState<Set<number>>(new Set());
  const [reviewSecs, setReviewSecs] = useState(0);
  useEffect(() => {
    if (!reviewing) return;
    setReviewSecs(0);
    const t0 = Date.now();
    const tick = window.setInterval(() => setReviewSecs(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(tick);
  }, [reviewing]);
  // A new package (written, or a draft opened) starts without an old review or edit mode.
  const pkgKind = pkg?.kind;
  useEffect(() => {
    if (!busy) return;
    setEditing(false);
    setReview(null);
    setReviewError('');
  }, [busy, pkgKind]);
  const [caption, setCaption] = useState('');

  const [draftAsk, setDraftAsk] = useState<AskKey | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null); // the draft open for review, if any

  useEffect(() => {
    if (target?.date) setDate(target.date);
    if (target?.remakeOf) setRemakeOf(target.remakeOf);
    else if (target?.date) setRemakeOf(defaultRemake(target.date));
    // A draft from "Plan my week" opens here for review: its package, caption and ask come with it.
    if (target?.format) setFormat(target.format);
    else if (target?.date) setFormat(planSlot(target.date, settings)?.format ?? 'reel');
    // A Ready post opens the same way, to edit and save again (a posted one stays as it went out).
    const draft = target?.date
      ? live.find(
          (p) =>
            p.date === target.date && (target.format === 'story' ? p.format === 'story' : p.format !== 'story') && (p.status === 'idea' || p.status === 'ready') && p.pkg,
        )
      : undefined;
    if (draft?.pkg) {
      setFormat(draft.format);
      setPkg(splitCover(draft.pkg));
      setCaption(draft.caption ?? '');
      setIdea(draft.idea ?? '');
      setRemakeOf(draft.remakeOf ?? '');
      setDraftAsk(draft.ask === 'send' || draft.ask === 'save' ? draft.ask : null);
      setDraftId(draft.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a new target arrives
  }, [target]);

  const slot = upcoming.find((u) => u.date === date);
  const quoteOn = mode === 'quote' && (format === 'reel' || format === 'image');
  const myQuote = quoteOn ? { quote, quoteBy } : {};
  const recentLines = useMemo(() => [...live].filter((p) => p.firstLine && p.status !== 'empty').sort((a, b) => a.date.localeCompare(b.date)).map((p) => p.firstLine!).slice(-30), [live]);
  const hashtags = hashtagsFor(date, settings);
  // One feed post a day: a carousel or image on a reel day replaces the reel. Story frames are separate.
  const existing = hasCaption(format) ? feedPost(date) : live.find((p) => p.date === date && p.format === 'story');

  // Alternate the ask: whichever was used less in the last 14 days (a reviewed draft keeps its own)
  const askKey: AskKey = draftAsk ?? nextAsk(live, today, settings.askMode, format);

  const hookLines = pkg && 'hooks' in pkg ? pkg.hooks.map((h) => h.line) : [];
  const results = caption
    ? checkCaption(caption, { morning: (slot?.time ?? '07:00') < '12:00', hashtagSet: hashtags, hardDay: /hard|heal/i.test(slot?.theme ?? ''), year: yearOf(date), lead: captionOpenOf(date, format, caption, hookLines) === 'lead' }, settings)
    : [];
  const { fails } = summarise(results);
  // Cover greetings for a reel, scored for this day (best first).
  const morningPost = (slot?.time ?? '07:00') < '12:00';
  const greetings = format === 'reel' ? greetingOptions(date, morningPost, live) : undefined;

  async function write() {
    setBusy(true);
    setRetrying(false);
    setError('');
    const req = buildRequest({ format, date, settings, posts: live, ask: askKey, idea, remakeOf, lineType: lineType ?? undefined, ...myQuote });
    setDraftId(null); // a rewrite is no longer the saved draft
    try {
      let out = await createPackage(req, { retry: true, onRetry: () => setRetrying(true) });
      // The greeting is its own text: start with the day's best option (none on an evening post).
      if (out.kind === 'reel' && out.greeting === undefined) {
        const best = greetingOptions(date, morningPost, live)[0];
        out = { ...out, greeting: morningPost || festivalOn(date) ? (best?.text ?? '') : '' };
      }
      setPkg(out);
      setSetupOpen(false);
      setCaption(out.kind !== 'story' ? composeCaption(out.caption, settings, hashtags, yearOf(date)) : '');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setRetrying(false);
    }
  }

  async function review() {
    if (!pkg) return;
    setReviewing(true);
    setReviewError('');
    try {
      const request = buildRequest({ format, date, settings, posts: live, ask: askKey, idea, remakeOf, lineType: lineType ?? undefined, ...myQuote });
      setReview(await reviewPackage({ request, pkg, caption: hasCaption(format) ? caption : '' }));
      setApplied(new Set());
    } catch (e) {
      setReviewError((e as Error).message);
    } finally {
      setReviewing(false);
    }
  }

  function pickHook(line: string) {
    // The quote line may be line 1 or, in the caption test, the line after the lead line.
    setCaption(swapQuoteLine(caption, hookLines, line));
  }

  async function save() {
    if (!pkg) return;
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
    setDraftId(null);
    onSaved();
  }

  const showSetup = !pkg || setupOpen;
  const handle = settings.pageName ? settings.pageName.replace(/^@/, '') : 'life.is.beautiful_._';

  return (
    <div className="flex flex-col gap-3">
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
            {upcoming.slice(0, 7).map((u) => {
              const p = feedPost(u.date);
              const done = p && (p.status === 'ready' || p.status === 'posted');
              return (
                <button
                  key={u.date}
                  type="button"
                  aria-pressed={date === u.date}
                  aria-label={`${shortLabel(u.date)}, ${u.format} day${done ? ', done' : ''}`}
                  onClick={() => {
                    setDate(u.date);
                    // Story stays story; otherwise follow the day's plan (image Thursdays default to Image).
                    setFormat((f) => (f === 'story' ? f : u.format));
                    setRemakeOf(defaultRemake(u.date));
                    setLineType(null);
                    setDraftAsk(null);
                    setDraftId(null);
                  }}
                  className={`shrink-0 min-h-12 min-w-14 rounded-xl border px-2.5 flex flex-col items-center justify-center leading-tight ${date === u.date ? 'border-accent bg-raised' : 'border-line'}`}
                >
                  <span className={`text-[11px] ${date === u.date ? 'text-accent font-semibold' : 'text-muted'}`}>{shortLabel(u.date).slice(0, 3)}</span>
                  <span className={`text-sm ${date === u.date ? 'font-semibold' : ''}`}>
                    {shortLabel(u.date).slice(4, 6)}
                    {done ? ' ✓' : u.format === 'image' ? ' ·img' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          {format !== 'story' && !festivalOn(date) && !quoteOn && (
            <div role="group" aria-label="First line" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-ground p-1">
              {(['thought', 'wish'] as LineType[]).map((t) => {
                const on = (lineType ?? lineTypeFor(date)) === t;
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
              askGemini={() => rateQuoteWithGemini({ request: buildRequest({ format, date, settings, posts: live, ask: askKey, ...myQuote }), quote: quote.trim(), quoteBy: quoteBy.trim() || undefined })}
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
                  Post it as a <strong>Trial reel</strong>: Instagram shows it to non-followers first. Same message, new footage and slightly new words.
                </p>
              )}
            </>
          )}
          {format === 'carousel' &&
            (() => {
              const others = carouselsInMonth(live, date.slice(0, 7)).filter((p) => p.date !== date);
              return others.length ? (
                <p className="m-0 text-xs text-warn">
                  You already have a carousel this month ({shortLabel(others[0].date)}). Carousels did 0.28x your usual; the playbook says one test a month at most.
                </p>
              ) : (
                <p className="m-0 text-xs text-muted">Your monthly carousel test: a sendable list (like "7 good morning wishes for the people you love"), not quote slides.</p>
              );
            })()}
          {existing && existing.status !== 'empty' && !(pkg && draftId === existing.id) && (
            <p className="m-0 text-xs text-warn">
              This day already has {existing.status === 'idea' ? (existing.pkg ? 'a draft' : 'an idea') : `a ${existing.status}`} {existing.format}; saving replaces it.
            </p>
          )}
          <Button variant="primary" onClick={write} disabled={busy || (quoteOn && !quote.trim())}>
            <Sparkles size={16} aria-hidden="true" />
            {busy ? (retrying ? 'Gemini is busy, trying again…' : `Writing… ${secs}s`) : pkg ? 'Write again' : quoteOn ? 'Create the post from my quote' : 'Write'}
          </Button>
          {error && <p className="m-0 text-sm text-bad">{error}</p>}
        </Card>
      ) : (
        <Card className="!py-3">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-accent truncate">
                {format} · {shortLabel(date).slice(0, 6)}
                {format !== 'story' ? ` · ${festivalOn(date) ? 'wish' : (lineType ?? lineTypeFor(date))}` : ''}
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
          {existing && pkg && draftId === existing.id && <p className="m-0 text-xs text-muted">This day's saved {existing.status === 'ready' ? 'post' : 'draft'}. Change anything, then save.</p>}
          {error && <p className="m-0 text-sm text-bad">{error}</p>}
        </Card>
      )}

      {busy && <WritingCard secs={secs} retrying={retrying} reel={format === 'reel'} />}

      {pkg && !busy && (
        <>
          <PostPreview pkg={pkg} caption={hasCaption(format) ? caption : undefined} handle={handle} />

          {/* Your own changes, then a second look from Gemini against the same rules. */}
          <div className="grid grid-cols-2 gap-2">
            <Button aria-pressed={editing} className={editing ? 'border-accent text-accent' : ''} onClick={() => setEditing(!editing)}>
              <PenLine size={16} aria-hidden="true" />
              {editing ? 'Done editing' : 'Edit'}
            </Button>
            <Button disabled={reviewing} onClick={() => void review()}>
              <Sparkles size={16} aria-hidden="true" />
              {reviewing ? `Reviewing… ${reviewSecs}s` : review_ ? 'Review again' : 'Review it'}
            </Button>
          </div>
          {editing && <p className="m-0 -mt-1 text-xs text-muted">Every text below is editable: hooks, cards, slides, prompts and the caption. Then tap Review it for a second look.</p>}
          {reviewError && <p className="m-0 text-sm text-bad">{reviewError}</p>}
          {review_ && (
            <ReviewPanel
              result={review_}
              applied={applied}
              onClose={() => setReview(null)}
              onApply={(fix, i) => {
                const out = applyFix(pkg, caption, fix);
                if (!out.applied) {
                  toast('That text has changed since the review. Edit it by hand, or review again.', 'warn');
                  return;
                }
                setPkg(out.pkg);
                setCaption(out.caption);
                setApplied(new Set(applied).add(i));
              }}
            />
          )}

          <PackageView
            pkg={pkg}
            caption={hasCaption(format) ? caption : undefined}
            onCaptionChange={setCaption}
            onPickHook={pickHook}
            remake={!!remakeOf}
            editing={editing}
            onEdit={setPkg}
            checks={hasCaption(format) ? <CheckPanel results={results} text={caption} onFix={setCaption} /> : undefined}
            greetings={greetings}
          />
          {/* Always within reach while you read the package. */}
          <div className="sticky bottom-24 z-20">
            <Button variant="primary" className="w-full shadow-lg" onClick={save}>
              {hasCaption(format) && fails ? `Save as draft · ${fails} to fix for Ready` : `Save to Plan · ${shortLabel(date)}`}
            </Button>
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

/** While Gemini writes: what is happening, and the shape of what is coming. */
function WritingCard({ secs, retrying, reel }: { secs: number; retrying: boolean; reel: boolean }) {
  const stage = retrying ? 'Gemini is busy. Waiting a moment, then trying again.' : secs < 8 ? 'Reading your recent posts and the plan…' : secs < 30 ? 'Drafting lines and keeping the strongest…' : 'Writing the caption and the visual, then checking it…';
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
