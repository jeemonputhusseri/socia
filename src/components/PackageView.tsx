import type { CreateResponse } from '../contracts';
import { Card, CardHeader, CopyButton } from '../ui';

/** Shows a Create package with a Copy button on everything you paste somewhere else. */
export function PackageView({
  pkg,
  caption,
  onCaptionChange,
  onPickHook,
}: {
  pkg: CreateResponse;
  caption?: string;
  onCaptionChange?: (v: string) => void;
  onPickHook?: (line: string) => void;
}) {
  if (pkg.kind === 'story') {
    return (
      <div className="flex flex-col gap-3">
        {pkg.frames.map((f, i) => (
          <Card key={i}>
            <CardHeader title={`Frame ${i + 1} · ${f.type}`} right={f.wording ? <CopyButton text={f.wording} label="Copy sticker" /> : undefined} />
            <p className="m-0 text-sm text-ink-soft">{f.image}</p>
            {f.wording && <p className="m-0 text-sm">Sticker: <span className="font-medium">{f.wording}</span></p>}
            <p className="m-0 text-xs text-muted">Placement: {f.placement}</p>
            {f.prompt && (
              <div className="flex items-start gap-2">
                <p className="m-0 flex-1 text-[13px] text-ink-soft">{f.prompt}</p>
                <CopyButton text={f.prompt} label="Copy prompt" />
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
        <CardHeader title="Hook options" />
        {pkg.hooks.map((h, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onPickHook?.(h.line)}
            className={`text-left rounded-xl border px-3 py-2 min-h-11 ${caption?.startsWith(h.line) ? 'border-accent bg-raised' : 'border-line bg-transparent'}`}
          >
            <div className="text-sm font-medium">{h.line}</div>
            <div className="text-xs text-muted">{h.why}</div>
          </button>
        ))}
      </Card>

      <Card>
        <CardHeader title="On-screen text · you add it" />
        {pkg.cards.map((c, i) => (
          <div key={i} className="flex gap-3 text-sm">
            <span className="w-14 shrink-0 text-muted">
              {c.from}–{c.to}s
            </span>
            <span className={i === 0 ? 'font-semibold' : ''}>{c.text}</span>
          </div>
        ))}
        <p className="m-0 text-xs text-muted">
          {pkg.shotPlan.lengthSec}s · {pkg.shotPlan.clips.map((c) => `${c.id}: ${c.look}`).join(' · ')} · {pkg.shotPlan.audio}
        </p>
      </Card>

      {pkg.prompts.map((p) => (
        <Card key={p.clip}>
          <CardHeader title={`Video prompt · clip ${p.clip}`} right={<CopyButton text={p.prompt} />} />
          <p className="m-0 text-[13px] leading-relaxed text-ink-soft">{p.prompt}</p>
        </Card>
      ))}

      <Card>
        <CardHeader title="Negative prompt" right={<CopyButton text={pkg.negativePrompt} />} />
        <p className="m-0 text-[13px] text-ink-soft">{pkg.negativePrompt}</p>
        <p className="m-0 text-xs text-muted">Pexels: {pkg.pexels.join(' · ')}</p>
      </Card>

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
          <p className="m-0 text-xs text-muted">{pkg.storyNote}</p>
        </Card>
      )}
    </div>
  );
}
