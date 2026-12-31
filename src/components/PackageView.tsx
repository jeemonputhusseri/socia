import { lazy, Suspense, useRef, useState } from 'react';
import type { CreateResponse } from '../contracts';
import type { Post } from '../db';
import { ArrowDown, ExternalLink, Music } from 'lucide-react';
import { stockLinks, type StockKind } from '../stock';
import { Badge, Button, Card, CardHeader, CopyButton } from '../ui';
import { scoreHook } from '../hooks';
import { coverLine, newerLine, quoteAt, sameLine, withCover } from '../cover';
import { TEXT_STYLE } from '../scenes';
import { toast } from '../toast';
import { markMade } from '../made';
import type { GreetingOption } from '../greetings';

// Loaded when a reel is shown: the video maker is no use anywhere else.
const ReelMaker = lazy(() => import('./ReelMaker'));
const PhotoPoster = lazy(() => import('./PhotoPoster'));

/** Is this hook the caption's quote line (a line of its own, anywhere)? */
const inCaption = (caption: string, line: string) => !!line.trim() && caption.split('\n').some((l) => l.trim() === line.trim());

const verdictTone = { STRONG: 'good', OK: 'neutral', WEAK: 'warn' } as const;

/** Text that becomes an edit box while editing. */
function T({ value, editing, onChange, label, className = '' }: { value: string; editing?: boolean; onChange: (v: string) => void; label: string; className?: string }) {
  if (!editing) return <span className={className}>{value}</span>;
  return (
    <textarea
      aria-label={label}
      value={value}
      rows={Math.min(8, Math.max(1, Math.ceil(value.length / 40)))}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full min-w-0 rounded-lg border border-accent-line bg-ground px-2 py-1.5 leading-snug ${/\btext-(\[|xs|sm|base)/.test(className) ? '' : 'text-sm'} ${className}`}
    />
  );
}

const MAKE: Partial<Record<CreateResponse['kind'], string>> = { reel: 'Make the reel', image: 'Make the photo', carousel: 'Make the slides' };
/** The maker sits below the whole package, screens down on a phone: this goes straight to it. */
export function GoToMaker({ kind }: { kind: CreateResponse['kind'] }) {
  if (!MAKE[kind]) return null;
  return (
    <Button onClick={() => document.getElementById('make')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
      <ArrowDown size={16} aria-hidden="true" />
      {MAKE[kind]}
    </Button>
  );
}

/** Shows a Create package with a Copy button on everything you paste somewhere else. */
export function PackageView({
  pkg,
  caption,
  onCaptionChange,
  onPickHook,
  remake,
  editing,
  onEdit,
  greetings,
  handle,
  post,
  onCover,
}: {
  pkg: CreateResponse;
  caption?: string;
  onCaptionChange?: (v: string) => void;
  onPickHook?: (line: string) => void;
  /** A remake of a past winner (a Trial reel is then offered as an option). */
  remake?: boolean;
  /** Every text part becomes editable; changes go to onEdit as a new package. */
  editing?: boolean;
  onEdit?: (pkg: CreateResponse) => void;
  /** Scored cover greetings to choose from (Create); without them the chosen one is just shown. */
  greetings?: GreetingOption[];
  /** The page's name, to make the finished reel or pictures here; left out where the post is already up. */
  handle?: string;
  /** The Ready post on Plan this package belongs to: a photo or carousel can then be posted from here. */
  post?: Post;
  /** Keeps the package after its words were brought in line with the caption. */
  onCover?: (pkg: CreateResponse) => void;
}) {
  // Which caption line a text is tied to, and whether the cover says the same. Kept while the line is empty, so
  // clearing it and typing a new one still changes all three.
  const tie = useRef({ field: '', at: -1, cover: false });
  const tieOf = (field: string, line: string, at: number) => {
    if (sameLine(line, line) || tie.current.field !== field) tie.current = { field, at, cover: sameLine(line, coverLine(pkg)) };
    return tie.current;
  };

  // Edits work on a copy, so the saved package only changes when you save.
  const edit = (change: (draft: any) => void) => {
    if (!onEdit) return;
    const next = structuredClone(pkg);
    change(next);
    onEdit(next);
  };

  if (pkg.kind === 'story') {
    return (
      <div className="flex flex-col gap-3">
        {pkg.frames.map((f, i) => (
          <Card key={i}>
            <CardHeader title={`Frame ${i + 1} · ${f.type}`} right={f.wording && !editing ? <CopyButton text={f.wording} label="Copy sticker" /> : undefined} />
            <p className="m-0 text-sm text-ink-soft">{f.image}</p>
            {(f.wording || editing) && (
              <div className="m-0 text-sm flex items-start gap-1.5">
                <span className="shrink-0">Sticker:</span>
                <T value={f.wording ?? ''} editing={editing} label={`Frame ${i + 1} sticker wording`} className="font-medium" onChange={(v) => edit((d) => (d.frames[i].wording = v))} />
              </div>
            )}
            <p className="m-0 text-xs text-muted">Placement: {f.placement}</p>
            {f.prompt && (
              <div className="flex items-start gap-2">
                <T value={f.prompt} editing={editing} label={`Frame ${i + 1} image prompt`} className="m-0 flex-1 text-[13px] text-ink-soft" onChange={(v) => edit((d) => (d.frames[i].prompt = v))} />
                {!editing && <CopyButton text={f.prompt} label="Copy prompt" />}
              </div>
            )}
          </Card>
        ))}
      </div>
    );
  }

  const newer = newerLine(pkg, caption ?? '');
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader title={editing ? 'Hook options · editing' : 'Hook options'} />
        {editing &&
          pkg.hooks.map((h, i) => {
            const s = scoreHook(h.line);
            return (
              <div key={i} className="flex flex-col gap-1">
                <T
                  value={h.line}
                  editing
                  label={`Hook ${i + 1}`}
                  onChange={(typed) => {
                    // The hook in use is also the caption's quote line (line 1, or line 2 after a lead line) and the words on the cover: keep them together.
                    const v = typed.replace(/\n/g, ' ');
                    const { at, cover } = tieOf(`hook ${i}`, h.line, (caption ?? '').split('\n').findIndex((l) => l.trim() && l.trim() === h.line.trim()));
                    if (at >= 0) onCaptionChange?.((caption ?? '').split('\n').map((l, k) => (k === at ? v : l)).join('\n'));
                    const next = structuredClone(cover ? withCover(pkg, v) : pkg);
                    next.hooks[i].line = v;
                    onEdit?.(next);
                  }}
                />
                <div className="flex items-center gap-2 text-xs text-muted">
                  <Badge tone={verdictTone[s.verdict]}>
                    {s.score} {s.verdict.toLowerCase()}
                  </Badge>
                  {s.flags[0] ?? ''}
                </div>
              </div>
            );
          })}
        {!editing && pkg.hooks.map((h, i) => {
          const s = scoreHook(h.line);
          const weakest = s.checks.find((c) => c.name === s.weakest);
          return (
            <button
              key={i}
              type="button"
              onClick={() => onPickHook?.(h.line)}
              aria-label={`${h.line}. Hook score ${s.score}, ${s.verdict}`}
              className={`text-left rounded-xl border px-3 py-2 min-h-11 flex flex-col gap-1 ${caption && inCaption(caption, h.line) ? 'border-accent bg-raised' : 'border-line bg-transparent'}`}
            >
              <div className="flex items-start gap-2">
                <span className="flex-1 text-sm font-medium">{h.line}</span>
                <Badge tone={verdictTone[s.verdict]}>
                  {s.score} {s.verdict.toLowerCase()}
                </Badge>
              </div>
              <div className="text-xs text-muted">
                {h.formula ? `${h.formula} · ` : ''}
                {h.why}
              </div>
              {s.verdict === 'WEAK' && <div className="text-xs text-muted">{s.flags[0] ?? weakest?.detail}</div>}
            </button>
          );
        })}
        {!editing && <p className="m-0 text-[11px] text-muted">Tap a hook to use it as the first line. The score checks length, opening, a picture and "you"; Numbers is the real judge.</p>}
      </Card>

      {pkg.kind === 'image' && (
        <Card>
          <CardHeader title="Text on the photo · 4:5" />
          <p className="m-0 text-sm">{pkg.imageType}</p>
          <div className="rounded-xl border border-line bg-raised p-3 flex flex-col gap-1">
            <div className="flex items-start gap-2">
              <T value={pkg.textOnImage} editing={editing} label="Text on the photo" className="flex-1 text-sm font-semibold" onChange={(v) => edit((d) => (d.textOnImage = v))} />
              {!editing && <CopyButton text={pkg.textOnImage} label="Copy text" />}
            </div>
            <span className="text-xs text-muted">Text on the photo · {handle !== undefined ? 'Make the photo, below, puts it on' : 'you add it'} · {pkg.placement}</span>
          </div>
        </Card>
      )}

      {pkg.kind === 'carousel' && (
        <Card>
          <CardHeader title={`Slides · ${pkg.slides.length} at 4:5${handle !== undefined ? '' : ' · you add the text'}`} />
          <ol className="m-0 p-0 list-none flex flex-col gap-3">
            {pkg.slides.map((s, i) => (
              <li key={s.n} className="rounded-xl border border-line p-3 flex flex-col gap-1.5">
                <div className="flex items-start gap-2">
                  <span className="w-6 h-6 shrink-0 rounded-md bg-raised text-xs flex items-center justify-center font-semibold">{s.n}</span>
                  <T value={s.text} editing={editing} label={`Slide ${s.n} text`} className={`flex-1 text-sm ${s.n === 1 ? 'font-semibold' : ''}`} onChange={(v) => edit((d) => (d.slides[i].text = v))} />
                  {!editing && <CopyButton text={s.text} label="Copy text" />}
                </div>
                <div className="text-xs text-muted">{s.imageType}</div>
                <div className="flex items-start gap-2">
                  <T value={s.prompt} editing={editing} label={`Slide ${s.n} prompt`} className="m-0 flex-1 text-[13px] leading-relaxed text-ink-soft" onChange={(v) => edit((d) => (d.slides[i].prompt = v))} />
                  {!editing && <CopyButton text={s.prompt} label="Copy prompt" />}
                </div>
              </li>
            ))}
          </ol>
          <p className="m-0 text-xs text-muted">{handle !== undefined ? 'Make the slides, below, puts the text on your photos. ' : ''}Slide 1 is the cover. Keep the photos in one light and palette so it reads as one piece.</p>
        </Card>
      )}

      {pkg.kind === 'reel' && (
      <>
      <Card>
        <CardHeader title="On-screen text" />
        <p className="m-0 text-xs text-muted">{handle !== undefined ? 'Make the reel, below, puts this on your clip. ' : ''}If you add it yourself: {TEXT_STYLE}</p>
        {pkg.cards.map((c, i) => (
          <div key={i} className="flex gap-3 text-sm">
            <span className="w-14 shrink-0 text-muted">
              {c.from}–{c.to}s
            </span>
            <T value={c.text} editing={editing} label={`Card ${i + 1}, ${c.from} to ${c.to} seconds`} className={`flex-1 ${i === 0 ? 'font-semibold' : ''}`} onChange={(v) => edit((d) => (d.cards[i].text = v))} />
          </div>
        ))}
        {(pkg.greeting !== undefined || greetings) && (
          <GreetingPicker
            value={pkg.greeting ?? ''}
            options={greetings}
            editing={editing}
            lengthSec={pkg.shotPlan.lengthSec}
            onChange={onEdit ? (v) => edit((d) => (d.greeting = v)) : undefined}
          />
        )}
        <div className="rounded-xl border border-info-line bg-info-ground p-2.5 flex gap-2 text-[13px]">
          <Music size={16} className="text-info shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">Audio</div>
            <div className="text-ink-soft">{pkg.shotPlan.audio}</div>
            <div className="text-xs text-muted mt-0.5">
              In Instagram's audio picker, prefer a track with the trending arrow ↗. Mute the generated clip's own sound.
            </div>
          </div>
        </div>
      </Card>

      </>
      )}

      {caption !== undefined && (
        <Card>
          <CardHeader title="Caption" right={<CopyButton text={caption} label="Copy caption" primary />} />
          <label className="sr-only" htmlFor="caption-edit">
            Caption
          </label>
          <textarea
            id="caption-edit"
            value={caption}
            onChange={(e) => {
              onCaptionChange?.(e.target.value);
              // The quote line changed here: the words on the video or photo change with it.
              const was = caption.split('\n');
              const now = e.target.value.split('\n');
              const last = tie.current;
              const at = last.field === 'caption' && !sameLine(was[last.at] ?? '', was[last.at] ?? '') ? last.at : quoteAt(pkg, caption);
              const { cover } = tieOf('caption', was[at] ?? '', at);
              const line = now[at]?.trim();
              if (cover && line && now.length === was.length && line !== coverLine(pkg)) onEdit?.(withCover(pkg, line));
            }}
            rows={12}
            className="w-full rounded-xl border border-line bg-ground p-3 text-[13px] leading-relaxed"
          />
          {pkg.kind === 'reel' && <p className="m-0 text-xs text-muted">{pkg.storyNote}</p>}
        </Card>
      )}

      <VisualCard pkg={pkg} editing={editing} edit={edit} />

      {handle !== undefined && (
        <div id="make" className="scroll-mt-20 flex flex-col gap-3">
          {newer && onCover && (
            <Card tone="warn">
              <p className="m-0 text-sm">
                Your caption now says “{newer}”, but {pkg.kind === 'reel' ? 'the video' : pkg.kind === 'image' ? 'the photo' : 'slide 1'} still says “{coverLine(pkg)}”.
              </p>
              <Button variant="primary" onClick={() => onCover(withCover(pkg, newer, true))}>
                Use the caption’s line
              </Button>
            </Card>
          )}
          <Suspense fallback={null}>
            {pkg.kind === 'reel' ? <ReelMaker pkg={pkg} caption={caption} handle={handle} onTaken={post && (() => markMade(post))} /> : <PhotoPoster pkg={pkg} caption={caption} handle={handle} post={post} />}
          </Suspense>
        </div>
      )}

      <BeforePosting kind={pkg.kind} audio={pkg.kind === 'reel' ? pkg.shotPlan.audio : undefined} remake={!!remake} />
    </div>
  );
}

/**
 * The cover greeting as its own text, under the hook: the chosen one, and (in Create) the day's
 * options, each with a score and the reasons behind it.
 */
function GreetingPicker({
  value,
  options,
  editing,
  lengthSec,
  onChange,
}: {
  value: string;
  options?: GreetingOption[];
  editing?: boolean;
  lengthSec: number;
  onChange?: (v: string) => void;
}) {
  const tone = { STRONG: 'good', OK: 'neutral', WEAK: 'warn' } as const;
  const pickable = !!options && !!onChange && !editing;
  return (
    <div className="rounded-xl border border-line p-2.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">Greeting · under the hook, on screen from the first frame</span>
        {value && !editing && <CopyButton text={value} />}
      </div>
      {editing && onChange ? (
        <T value={value} editing label="Greeting" className="text-sm" onChange={onChange} />
      ) : !pickable ? (
        <span className="text-sm">{value || 'No greeting'}</span>
      ) : (
        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Greeting">
          {[...options!, { text: '', score: -1, verdict: 'OK' as const, why: ['Only the hook on the cover'] }].map((o) => {
            const on = o.text === value;
            return (
              <button
                key={o.text || 'none'}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange!(o.text)}
                className={`text-left rounded-lg border px-2.5 py-1.5 min-h-11 flex flex-col gap-0.5 ${on ? 'border-accent bg-raised' : 'border-line bg-transparent'}`}
              >
                <span className="flex items-center gap-2">
                  <span className={`flex-1 text-sm ${on ? 'font-semibold' : ''}`}>{o.text || 'No greeting'}</span>
                  {o.score >= 0 && (
                    <Badge tone={tone[o.verdict]}>
                      {o.score} {o.verdict.toLowerCase()}
                    </Badge>
                  )}
                </span>
                <span className="text-[11px] text-muted">{o.why.slice(0, 2).join(' · ')}</span>
              </button>
            );
          })}
        </div>
      )}
      <p className="m-0 text-[11px] text-muted">
        On the cover from the first frame, smaller than the hook, and again for the last second (about {Math.max(1, lengthSec - 1)}–{lengthSec}s). The score weighs fit to the
        day, what worked on your page, freshness and length.
      </p>
    </div>
  );
}

/**
 * The visual, two ways: the AI prompts, or search terms for real footage from free stock sites
 * (no AI label). One card with a switch, so the page stays short.
 */
function VisualCard({ pkg, editing, edit }: { pkg: Exclude<CreateResponse, { kind: 'story' }>; editing?: boolean; edit: (change: (draft: any) => void) => void }) {
  const hasStock = pkg.pexels.length > 0;
  // The film day's reel comes with a shot list for the phone, shown first.
  const shots = pkg.kind === 'reel' ? (pkg.phoneShots ?? []) : [];
  const [mode, setMode] = useState<'film' | 'ai' | 'real'>(shots.length ? 'film' : 'ai');
  const shown = editing ? 'ai' : mode === 'real' && !hasStock ? 'ai' : mode === 'film' && !shots.length ? 'ai' : mode;
  const video = pkg.kind === 'reel';
  const modes = [
    ...(shots.length ? [['film', 'Film it'] as const] : []),
    ['ai', video ? (shots.length ? 'AI prompt' : 'AI video prompt') : 'AI photo prompt'] as const,
    ...(hasStock ? [['real', video ? 'Real footage' : 'Real photo'] as const] : []),
  ];
  return (
    <Card>
      <CardHeader title={video ? 'The video' : pkg.kind === 'carousel' ? 'The photos' : 'The photo'} />
      {modes.length > 1 && !editing && (
        <div role="group" aria-label="Where the visual comes from" className={`grid ${modes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'} gap-1 rounded-xl border border-line bg-ground p-1`}>
          {modes.map(([m, label]) => (
            <button
              key={m}
              type="button"
              aria-pressed={shown === m}
              onClick={() => setMode(m)}
              className={`min-h-9 rounded-lg text-[13px] ${shown === m ? 'bg-raised text-ink font-semibold' : 'text-muted'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {shown === 'film' ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-xs text-muted">Film day: shoot this one on your phone. Real footage is the most original thing you can post, and it needs no AI label.</p>
          <ol className="m-0 pl-5 flex flex-col gap-1.5 text-[13px] leading-relaxed">
            {shots.map((shot) => (
              <li key={shot}>{shot}</li>
            ))}
          </ol>
          <p className="m-0 text-xs text-muted">Vertical, 4K or 1080p, held still or resting on something. No people or hands in the frame. Trim to the best 7 to 10 seconds.</p>
        </div>
      ) : shown === 'ai' ? (
        <div className="flex flex-col gap-3">
          {pkg.kind === 'reel' && (
            <p className="m-0 text-xs text-muted">
              {pkg.shotPlan.lengthSec}s · {pkg.shotPlan.clips.map((c) => `${c.id}: ${c.look}`).join(' · ')}
            </p>
          )}
          {pkg.kind === 'reel' &&
            pkg.prompts.map((p, i) => (
              <div key={p.clip} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Clip {p.clip}</span>
                  {!editing && <CopyButton text={p.prompt} label="Copy prompt" />}
                </div>
                <T value={p.prompt} editing={editing} label={`Video prompt, clip ${p.clip}`} className="m-0 text-[13px] leading-relaxed text-ink-soft" onChange={(v) => edit((d) => (d.prompts[i].prompt = v))} />
              </div>
            ))}
          {pkg.kind === 'image' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">{pkg.imageType}</span>
                {!editing && <CopyButton text={pkg.prompt} label="Copy prompt" />}
              </div>
              <T value={pkg.prompt} editing={editing} label="Photo prompt" className="m-0 text-[13px] leading-relaxed text-ink-soft" onChange={(v) => edit((d) => (d.prompt = v))} />
            </div>
          )}
          {pkg.kind === 'carousel' && <p className="m-0 text-xs text-muted">Each slide's photo prompt is with its slide above.</p>}
          {!editing && (
            <p className="m-0 rounded-lg border border-warn-line bg-warn-ground px-2.5 py-2 text-xs text-ink-soft">
              <strong className="text-warn">Made with AI? Turn on the AI label when you post.</strong> Instagram limits the reach of realistic AI posts without one; the
              label itself costs no reach.
            </p>
          )}
          <details>
            <summary className="cursor-pointer text-xs font-semibold min-h-8 flex items-center">Negative prompt</summary>
            <div className="flex items-start gap-2 pt-1">
              <p className="m-0 flex-1 text-[13px] text-ink-soft">{pkg.negativePrompt}</p>
              <CopyButton text={pkg.negativePrompt} />
            </div>
          </details>
        </div>
      ) : (
        <StockList terms={pkg.pexels} kind={video ? 'video' : 'photo'} />
      )}
    </Card>
  );
}

/** Search terms for free stock sites, best match first, each opening the search. */
function StockList({ terms, kind }: { terms: string[]; kind: StockKind }) {
  const video = kind === 'video';
  return (
    <div className="flex flex-col gap-2">
      <ul className="m-0 p-0 list-none flex flex-col divide-y divide-line rounded-xl border border-line">
        {terms.map((t) => (
          <li key={t} className="flex items-center gap-2 px-3 py-1.5">
            <button
              type="button"
              aria-label={`Copy ${t}`}
              onClick={() => void navigator.clipboard?.writeText(t).then(() => toast(`Copied "${t}"`), () => {})}
              className="flex-1 min-w-0 min-h-9 text-left text-sm font-medium break-words bg-transparent border-0 p-0 text-ink"
            >
              {t}
            </button>
            {stockLinks(t, kind).map((l) => (
              <a
                key={l.site}
                href={l.url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Search ${l.site} for ${t}`}
                className="inline-flex items-center gap-0.5 min-h-9 px-1.5 text-xs font-medium text-accent"
              >
                {l.site}
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            ))}
          </li>
        ))}
      </ul>
      <p className="m-0 text-xs text-muted">
        {video
          ? 'Pick a vertical clip where something already moves in the first second, 7 to 10 seconds long. Mute its sound, then add the text and audio.'
          : 'Pick a portrait photo with a calm, empty area for the text.'}{' '}
        Tap a term to copy it. Free to use, no credit needed, and real footage needs no AI label.
      </p>
      <div className="rounded-lg border border-line bg-raised px-2.5 py-2 text-xs text-ink-soft flex flex-col gap-1">
        <strong className="text-ink">Keep it original</strong>
        <span>
          The first results are on thousands of other pages, and Instagram holds back {video ? 'reels' : 'posts'} it sees as copies. Scroll past the first rows, or
          search the second or third term.
        </span>
        <span>
          {video
            ? 'Make the clip yours: crop to one detail, trim to the best 7 to 10 seconds, or slow it a little. '
            : 'Make the photo yours: crop to one detail and match your house light. '}
          Your own words and audio on top are what make it original.
        </span>
      </div>
    </div>
  );
}

/** The steps in Instagram itself, ticked on this screen as you go (not saved). */
function BeforePosting({ kind, audio, remake }: { kind: string; audio?: string; remake: boolean }) {
  const steps = [
    'AI label, every time the video or photo is AI-made: in the last step in Instagram, open Advanced settings and turn on "Add AI label". Since 2 December 2026 Instagram limits the reach of realistic AI posts it finds without one; the label itself costs no reach. Real footage needs none.',
    `No logo or garbled letters in the ${kind === 'reel' ? 'clip' : 'photo'}: watch it once at full size. If a tool's logo or watermark shows, or there are letters that look like gibberish (on a mug, a sign, a book), don't use it: make a new one, or film it yourself. Don't crop or blur a logo out. Instagram shows these to fewer people.`,
    ...(kind === 'reel' ? [`Audio: search "${audio ?? 'soft piano morning'}", prefer a trending ↗ track, and mute the clip's own sound.`] : []),
    ...(kind === 'reel'
      ? [
          'Cover: tap Edit cover and pick a frame with the hook on it. Then check the profile-grid crop (the grid shows a taller 3:4 crop) so the words are not cut off.',
          'Keep "Show in feed" (or "Also share to feed") turned on, so the reel stays on your profile grid.',
        ]
      : ['Grid: your profile grid crops posts to 3:4. Check the words on the first image still fit inside that crop.']),
    ...(kind === 'reel' ? ['Not up at 7? Schedule it in the Instagram app the night before (Advanced settings, then Schedule). The music library still works there.'] : []),
    'Caption: paste it as it is (sign-off and hashtags are already in).',
    'Location (optional): add your city. Instagram lists it among the sharing steps, and it can show the post to people nearby.',
    'Alt text: in Advanced settings, then Accessibility, describe the visual in one line (for example: steam rising from a cup by a sunlit window). It helps people using screen readers, and may help Instagram understand the post.',
    ...(remake && kind === 'reel' ? ['Trial reel (optional): a Trial reel goes only to people who don\'t follow you, and stays off your feed. The one tried so far got 146 views, so a normal reel is the better choice.'] : []),
    'Brand deal? Turn on the Paid partnership label. Instagram requires it for paid or gifted posts.',
    'After posting: reshare to your story at about 7:05. Socia ticks the post and the story by itself once Instagram shows them.',
  ];
  return (
    <details className="fade-in rounded-2xl border border-info-line bg-info-ground px-4 py-3">
      <summary className="cursor-pointer min-h-8 flex items-center font-display text-[15px] font-semibold">
        Before you post · {steps.length} steps<span className="ml-1.5 font-sans text-xs font-normal text-muted">AI label first</span>
      </summary>
      <ul className="m-0 mt-2 p-0 list-none flex flex-col gap-2">
        {steps.map((s) => (
          <li key={s}>
            <label className="flex items-start gap-2 text-[13px] leading-snug">
              <input type="checkbox" className="mt-0.5 shrink-0" />
              <span>{s}</span>
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}
