import { useEffect, useMemo, useState } from 'react';
import type { CreateResponse, ReviewResult } from '../contracts';
import { PenLine, Sparkles } from 'lucide-react';
import { Button, Card } from '../ui';
import { createPackage, reviewPackage } from '../api';
import { ReviewPanel } from '../components/ReviewPanel';
import { applyFix } from '../reviewApply';
import { buildRequest, hasCaption, hashtagsFor, isRemakeTheme, nextAsk, nextRemakes, planSlot, type AskKey, type Format, type PlanSlot } from '../brief';
import { festivalOn } from '../festivals';
import { carouselsInMonth } from '../week';
import { checkCaption, composeCaption, summarise } from '../check';
import { CheckPanel } from '../components/CheckPanel';
import { PackageView } from '../components/PackageView';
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

  // Remake days take the next unused line from the remake bank (not on a festival).
  const defaultRemake = (d: string) => (isRemakeTheme(planSlot(d, settings)?.theme) && !festivalOn(d) ? nextRemakes(live, settings, 1)[0]?.line ?? '' : '');

  const feedPost = (d: string) => live.find((x) => x.date === d && x.format !== 'story');
  const firstOpen = upcoming.find((u) => {
    const p = feedPost(u.date);
    return !p || p.status === 'empty' || p.status === 'idea';
  });

  const initialDate = target?.date ?? firstOpen?.date ?? upcoming[0]?.date ?? today;
  const [format, setFormat] = useState<Format>(planSlot(initialDate, settings)?.format ?? 'reel');
  const [date, setDate] = useState(initialDate);
  const [idea, setIdea] = useState('');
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
      setPkg(draft.pkg);
      setCaption(draft.caption ?? '');
      setIdea(draft.idea ?? '');
      setRemakeOf(draft.remakeOf ?? '');
      setDraftAsk(draft.ask === 'send' || draft.ask === 'save' ? draft.ask : null);
      setDraftId(draft.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a new target arrives
  }, [target]);

  const slot = upcoming.find((u) => u.date === date);
  const hashtags = hashtagsFor(date, settings);
  // One feed post a day: a carousel or image on a reel day replaces the reel. Story frames are separate.
  const existing = hasCaption(format) ? feedPost(date) : live.find((p) => p.date === date && p.format === 'story');

  // Alternate the ask: whichever was used less in the last 14 days (a reviewed draft keeps its own)
  const askKey: AskKey = draftAsk ?? nextAsk(live, today, settings.askMode, format);

  const results = caption
    ? checkCaption(caption, { morning: (slot?.time ?? '07:00') < '12:00', hashtagSet: hashtags, hardDay: /hard|heal/i.test(slot?.theme ?? ''), year: yearOf(date) }, settings)
    : [];
  const { fails } = summarise(results);

  async function write() {
    setBusy(true);
    setRetrying(false);
    setError('');
    const req = buildRequest({ format, date, settings, posts: live, ask: askKey, idea, remakeOf });
    setDraftId(null); // a rewrite is no longer the saved draft
    try {
      const out = await createPackage(req, { retry: true, onRetry: () => setRetrying(true) });
      setPkg(out);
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
      const request = buildRequest({ format, date, settings, posts: live, ask: askKey, idea, remakeOf });
      setReview(await reviewPackage({ request, pkg, caption: hasCaption(format) ? caption : '' }));
      setApplied(new Set());
    } catch (e) {
      setReviewError((e as Error).message);
    } finally {
      setReviewing(false);
    }
  }

  function pickHook(line: string) {
    const [, ...rest] = caption.split('\n');
    setCaption([line, ...rest].join('\n'));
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
      idea: idea || undefined,
      firstLine,
      caption: feed ? caption : undefined,
      ask: feed ? askKey : undefined,
      hashtags: feed ? hashtags : undefined,
      remakeOf: feed && remakeOf ? remakeOf : undefined,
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
    setRemakeOf('');
    setDraftAsk(null);
    setDraftId(null);
    onSaved();
  }

  return (
    <div className="flex flex-col gap-3">
      <IdeaBank
        settings={settings}
        onUse={(i) => {
          setIdea([i.text, i.note].filter(Boolean).join('\n').slice(0, 500));
          setFromIdea(i.id);
          setPkg(null);
          document.getElementById('idea')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }}
      />
      <Steps current={busy ? 2 : !pkg ? 1 : hasCaption(format) && fails ? 3 : 4} />
      <div role="group" aria-label="Format" className="grid grid-cols-4 gap-1 rounded-xl border border-line bg-card p-1">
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

      <div role="group" aria-label="Day" className="flex gap-2 overflow-x-auto pb-1">
        {upcoming.slice(0, 7).map((u) => {
          const p = feedPost(u.date);
          return (
            <button
              key={u.date}
              type="button"
              aria-pressed={date === u.date}
              aria-label={`${shortLabel(u.date)}, ${u.format} day`}
              onClick={() => {
                setDate(u.date);
                // Story stays story; otherwise follow the day's plan (image Thursdays default to Image).
                setFormat((f) => (f === 'story' ? f : u.format));
                setRemakeOf(defaultRemake(u.date));
                setDraftAsk(null);
                setDraftId(null);
              }}
              className={`shrink-0 min-h-11 rounded-xl border px-3 text-[13px] ${date === u.date ? 'border-accent bg-raised font-semibold' : 'border-line text-muted'}`}
            >
              {shortLabel(u.date).slice(0, 6)}
              {u.format === 'image' ? ' · img' : ''}
              {p && (p.status === 'ready' || p.status === 'posted') ? ' ✓' : ''}
            </button>
          );
        })}
      </div>

      <Card>
        <div className="text-xs text-muted">
          {slot ? `${shortLabel(date)} · ${slot.time} · ${slot.theme}` : shortLabel(date)} · ask: {askKey === 'send' ? 'Send this to…' : 'Save this for…'}
        </div>
        <label className="text-xs text-muted" htmlFor="idea">
          Idea (optional)
        </label>
        <input
          id="idea"
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          placeholder={
            format === 'story' ? 'e.g. poll: coffee or tea?' : format === 'carousel' ? 'e.g. five small things for a heavy morning' : 'e.g. rain on the window, soft start'
          }
          className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm"
        />
        {hasCaption(format) && (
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
              <p className="m-0 text-xs text-muted">Your monthly carousel test: a sendable list (like "7 good morning wishes to send this week"), not quote slides.</p>
            );
          })()}
        {existing && pkg && draftId === existing.id ? (
          <p className="m-0 text-xs text-muted">Reviewing this day's draft. Edit the caption if you like, then save it to make it Ready.</p>
        ) : (
          existing &&
          existing.status !== 'empty' && (
            <p className="m-0 text-xs text-warn">
              This day already has {existing.status === 'idea' ? (existing.pkg ? 'a draft' : 'an idea') : `a ${existing.status}`} {existing.format}; saving replaces it.
            </p>
          )
        )}
        <Button variant="primary" onClick={write} disabled={busy}>
          {busy ? (retrying ? 'Gemini is busy, trying again…' : `Writing… ${secs}s`) : pkg ? 'Write again' : 'Write'}
        </Button>
        {busy && <p className="m-0 text-xs text-muted">Gemini thinks it through fully, so this often takes 20 to 60 seconds. Keep Socia open on this screen.</p>}
        {error && <p className="m-0 text-sm text-bad">{error}</p>}
      </Card>

      {pkg && (
        <>
          {hasCaption(format) && <CheckPanel results={results} text={caption} onFix={setCaption} />}

          {/* Your own changes, then a second look from Gemini against the same rules. */}
          <Card>
            <div className="flex flex-wrap gap-2">
              <Button aria-pressed={editing} className="flex-1 min-w-[9rem]" onClick={() => setEditing(!editing)}>
                <PenLine size={16} aria-hidden="true" />
                {editing ? 'Done editing' : 'Edit the package'}
              </Button>
              <Button className="flex-1 min-w-[9rem]" disabled={reviewing} onClick={() => void review()}>
                <Sparkles size={16} aria-hidden="true" />
                {reviewing ? `Reviewing… ${reviewSecs}s` : review_ ? 'Review again' : 'Review it'}
              </Button>
            </div>
            <p className="m-0 text-xs text-muted">
              {editing
                ? 'Change any text: hooks, cards, slides, text on the photo, prompts and the caption. The caption checks update as you type.'
                : 'Edit anything you like, then ask Gemini to review it against your voice and rules. You choose which fixes to apply.'}
            </p>
            {reviewError && <p className="m-0 text-sm text-bad">{reviewError}</p>}
          </Card>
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
          />
          {/* Always within reach while you read the package. */}
          <div className="sticky bottom-24 z-20">
            <Button variant="primary" className="w-full shadow-lg" onClick={save}>
              {hasCaption(format) && fails ? 'Save as idea (fix the caption to make it Ready)' : `Save to Plan · ${shortLabel(date)}`}
            </Button>
          </div>
        </>
      )}

      <details className="rounded-2xl border border-dashed border-line px-4 py-2">
        <summary className="cursor-pointer text-sm font-medium min-h-8 flex items-center">Check a caption you wrote yourself</summary>
        <div className="pt-3">
          <CheckTab settings={settings} />
        </div>
      </details>
    </div>
  );
}

const STEPS = ['Idea', 'Write', 'Check', 'Post'];

/** Where you are in making a post: Idea, Write, Check, Post. */
function Steps({ current }: { current: number }) {
  return (
    <ol className="m-0 p-0 list-none grid grid-cols-4 gap-1" aria-label="Steps">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < current ? 'done' : n === current ? 'now' : 'next';
        return (
          <li key={label} aria-current={state === 'now' ? 'step' : undefined} className="flex flex-col items-center gap-1">
            <span
              className={`h-1.5 w-full rounded-full ${state === 'next' ? 'bg-line' : 'bg-accent'} ${state === 'done' ? 'opacity-50' : ''}`}
              aria-hidden="true"
            />
            <span className={`text-[11px] ${state === 'now' ? 'font-semibold text-accent' : 'text-muted'}`}>
              {state === 'done' ? '✓ ' : ''}
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
