import type { CreateResponse } from '../contracts';
import { ExternalLink, Music } from 'lucide-react';
import { stockLinks, type StockKind } from '../stock';
import { Badge, Card, CardHeader, CopyButton } from '../ui';
import { scoreHook } from '../hooks';
import { checkCards } from '../cards';
import { TEXT_STYLE } from '../scenes';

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

/** Shows a Create package with a Copy button on everything you paste somewhere else. */
export function PackageView({
  pkg,
  caption,
  onCaptionChange,
  onPickHook,
  remake,
  editing,
  onEdit,
}: {
  pkg: CreateResponse;
  caption?: string;
  onCaptionChange?: (v: string) => void;
  onPickHook?: (line: string) => void;
  /** A remake of a past winner: post it as a Trial reel. */
  remake?: boolean;
  /** Every text part becomes editable; changes go to onEdit as a new package. */
  editing?: boolean;
  onEdit?: (pkg: CreateResponse) => void;
}) {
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
                  onChange={(v) => {
                    // The hook in use is also the caption's first line: keep the two together.
                    if (caption?.startsWith(h.line)) onCaptionChange?.(v + caption.slice(h.line.length));
                    edit((d) => (d.hooks[i].line = v));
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
              className={`text-left rounded-xl border px-3 py-2 min-h-11 flex flex-col gap-1 ${caption?.startsWith(h.line) ? 'border-accent bg-raised' : 'border-line bg-transparent'}`}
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
              {s.flags.map((f) => (
                <div key={f} className="text-xs text-bad">
                  {f}
                </div>
              ))}
              {!s.flags.length && s.verdict !== 'STRONG' && weakest && <div className="text-xs text-muted">Weakest: {weakest.detail}</div>}
            </button>
          );
        })}
        <p className="m-0 text-xs text-muted">Hook score checks length, opening, a picture to see and speaking to "you". It isn't a view predictor; Numbers is.</p>
      </Card>

      {pkg.kind === 'image' && (
        <Card>
          <CardHeader title="The photo · 4:5" right={<CopyButton text={pkg.prompt} label="Copy prompt" />} />
          <p className="m-0 text-sm">{pkg.imageType}</p>
          <div className="rounded-xl border border-line bg-raised p-3 flex flex-col gap-1">
            <div className="flex items-start gap-2">
              <T value={pkg.textOnImage} editing={editing} label="Text on the photo" className="flex-1 text-sm font-semibold" onChange={(v) => edit((d) => (d.textOnImage = v))} />
              {!editing && <CopyButton text={pkg.textOnImage} label="Copy text" />}
            </div>
            <span className="text-xs text-muted">Text on the photo · you add it · {pkg.placement}</span>
          </div>
          <T value={pkg.prompt} editing={editing} label="Photo prompt" className="m-0 text-[13px] leading-relaxed text-ink-soft" onChange={(v) => edit((d) => (d.prompt = v))} />
        </Card>
      )}

      {pkg.kind === 'carousel' && (
        <Card>
          <CardHeader title={`Slides · ${pkg.slides.length} at 4:5 · you add the text`} />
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
          <p className="m-0 text-xs text-muted">Slide 1 is the cover. Keep the photos in one light and palette so it reads as one piece.</p>
        </Card>
      )}

      {pkg.kind === 'reel' && (
      <>
      <Card>
        <CardHeader title="On-screen text · you add it" />
        <p className="m-0 text-xs text-muted">Text style: {TEXT_STYLE}</p>
        {pkg.cards.map((c, i) => (
          <div key={i} className="flex gap-3 text-sm">
            <span className="w-14 shrink-0 text-muted">
              {c.from}–{c.to}s
            </span>
            <T value={c.text} editing={editing} label={`Card ${i + 1}, ${c.from} to ${c.to} seconds`} className={`flex-1 ${i === 0 ? 'font-semibold' : ''}`} onChange={(v) => edit((d) => (d.cards[i].text = v))} />
          </div>
        ))}
        <p className="m-0 text-xs text-muted">
          {pkg.shotPlan.lengthSec}s · {pkg.shotPlan.clips.map((c) => `${c.id}: ${c.look}`).join(' · ')}
        </p>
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
        {(() => {
          const issues = checkCards(pkg.cards, pkg.shotPlan.lengthSec);
          return issues.length ? (
            <ul className="m-0 pl-4 flex flex-col gap-1 text-xs text-warn">
              {issues.map((x) => (
                <li key={x.message}>{x.message}</li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-xs text-good">Every card is on screen long enough to read.</p>
          );
        })()}
      </Card>

      </>
      )}

      {/* The technical part, folded: open it when you're in the video or photo tool. */}
      <details className="fade-in rounded-2xl border border-line bg-card px-4 py-3" open={editing && pkg.kind === 'reel' ? true : undefined}>
        <summary className="cursor-pointer text-sm font-medium min-h-8 flex items-center">
          {pkg.kind === 'reel' ? 'AI video prompts' : 'Prompt extras'} · negative prompt
        </summary>
        <div className="flex flex-col gap-3 pt-3">
          {pkg.kind === 'reel' &&
            pkg.prompts.map((p, i) => (
              <div key={p.clip} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Video prompt · clip {p.clip}</span>
                  {!editing && <CopyButton text={p.prompt} />}
                </div>
                <T value={p.prompt} editing={editing} label={`Video prompt, clip ${p.clip}`} className="m-0 text-[13px] leading-relaxed text-ink-soft" onChange={(v) => edit((d) => (d.prompts[i].prompt = v))} />
              </div>
            ))}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">Negative prompt</span>
              <CopyButton text={pkg.negativePrompt} />
            </div>
            <p className="m-0 text-[13px] text-ink-soft">{pkg.negativePrompt}</p>
          </div>
        </div>
      </details>

      {pkg.pexels.length > 0 && <StockCard terms={pkg.pexels} kind={pkg.kind === 'reel' ? 'video' : 'photo'} />}

      {caption !== undefined && (
        <Card>
          <CardHeader title="Caption" right={<CopyButton text={caption} primary />} />
          <label className="sr-only" htmlFor="caption-edit">
            Caption
          </label>
          <textarea
            id="caption-edit"
            value={caption}
            onChange={(e) => onCaptionChange?.(e.target.value)}
            rows={14}
            className="w-full rounded-xl border border-line bg-ground p-3 text-[13px] leading-relaxed"
          />
          {pkg.kind === 'reel' && <p className="m-0 text-xs text-muted">{pkg.storyNote}</p>}
        </Card>
      )}

      <BeforePosting kind={pkg.kind} audio={pkg.kind === 'reel' ? pkg.shotPlan.audio : undefined} remake={!!remake} />
    </div>
  );
}

/** The other way to get the visual: real footage or photos from free stock sites, with no AI label. */
function StockCard({ terms, kind }: { terms: string[]; kind: StockKind }) {
  const video = kind === 'video';
  return (
    <Card>
      <CardHeader title={video ? 'Or use real footage · no AI label' : 'Or use a real photo · no AI label'} />
      <p className="m-0 text-xs text-muted">
        Search terms for free stock sites, best match first. Tap a site to open the search.
      </p>
      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {terms.map((t) => (
          <li key={t} className="rounded-xl border border-line px-3 py-2 flex flex-wrap items-center gap-2">
            <span className="flex-1 min-w-[8rem] text-sm font-medium">{t}</span>
            <span className="flex items-center gap-1.5">
              {stockLinks(t, kind).map((l) => (
                <a
                  key={l.site}
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Search ${l.site} for ${t}`}
                  className="inline-flex items-center gap-1 min-h-9 px-2.5 rounded-xl text-xs font-medium border border-line-strong text-ink"
                >
                  {l.site}
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              ))}
              <CopyButton text={t} />
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 text-xs text-muted">
        {video
          ? 'Pick a vertical clip where something already moves in the first second, 7 to 10 seconds long. Mute its sound, then add the on-screen text and audio as usual.'
          : 'Pick a portrait photo with a calm, empty area for the text.'}{' '}
        Pexels and Pixabay are free to use, with no credit needed. Real footage needs no AI label.
      </p>
    </Card>
  );
}

/** The steps in Instagram itself, ticked on this screen as you go (not saved). */
function BeforePosting({ kind, audio, remake }: { kind: string; audio?: string; remake: boolean }) {
  const steps = [
    ...(kind === 'reel' ? [`Audio: search "${audio ?? 'soft piano morning'}", prefer a trending ↗ track, and mute the clip's own sound.`] : []),
    'AI label: if the video or photo is AI-made, turn on Advanced settings, then "Add AI label", in the last step in Instagram. Instagram asks for it on realistic AI content.',
    ...(remake && kind === 'reel' ? ['Trial reel: this is a remake, so share it as a Trial reel (shown to non-followers first).'] : []),
    ...(kind === 'reel' ? ['Not up at 7? Schedule it in the Instagram app the night before (Advanced settings, then Schedule). The music library still works there.'] : []),
    'Caption: paste it as it is (sign-off and hashtags are already in).',
    'Alt text: in Advanced settings, then Accessibility, describe the visual in one line (for example: steam rising from a cup by a sunlit window). It helps people using screen readers, and may help Instagram understand the post.',
    'Brand deal? Turn on the Paid partnership label. Instagram requires it for paid or gifted posts.',
    'After posting: tap Posted in Socia, then reshare to your story at about 7:05.',
  ];
  return (
    <Card tone="info">
      <CardHeader title="Before you post" />
      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {steps.map((s) => (
          <li key={s}>
            <label className="flex items-start gap-2 text-[13px] leading-snug">
              <input type="checkbox" className="mt-0.5 shrink-0" />
              <span>{s}</span>
            </label>
          </li>
        ))}
      </ul>
    </Card>
  );
}
