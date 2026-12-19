import { useMemo, useState } from 'react';
import { CircleCheck, Sparkles, TriangleAlert } from 'lucide-react';
import type { QuoteReview } from '../contracts';
import { rateQuote } from '../quoteMode';
import { Button } from '../ui';

interface Props {
  quote: string;
  onQuote: (q: string) => void;
  by: string;
  onBy: (b: string) => void;
  /** Recent first lines, so a line too close to one is caught. */
  recentLines: string[];
  /** Gemini's second opinion (needs the server). */
  askGemini: () => Promise<QuoteReview>;
}

/** My quote on Create: type the line, see its rating at once, ask Gemini, then write the post around it. */
export function QuoteBox({ quote, onQuote, by, onBy, recentLines, askGemini }: Props) {
  const rating = useMemo(() => (quote.trim() ? rateQuote(quote, recentLines) : null), [quote, recentLines]);
  const [gem, setGem] = useState<{ for: string; review: QuoteReview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Gemini's rating belongs to the exact words it read.
  const review = gem && gem.for === `${quote.trim()}|${by.trim()}` ? gem.review : null;

  async function ask() {
    setBusy(true);
    setError('');
    const key = `${quote.trim()}|${by.trim()}`;
    try {
      setGem({ for: key, review: await askGemini() });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const tone = !rating ? '' : rating.verdict === 'Strong' ? 'border-good-line bg-good-ground' : rating.verdict === 'Good' ? 'border-warn-line bg-warn-ground' : 'border-bad-line bg-bad-ground';

  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs text-muted" htmlFor="my-quote">
        Your quote, exactly as it should appear
      </label>
      <textarea
        id="my-quote"
        value={quote}
        onChange={(e) => onQuote(e.target.value)}
        rows={quote.length > 60 ? 3 : 2}
        maxLength={300}
        placeholder="e.g. What is meant for you will not need to be chased."
        className="rounded-xl border border-line bg-ground px-3 py-2.5 text-sm leading-snug"
      />
      <label className="text-xs text-muted" htmlFor="quote-by">
        Author, only if it's someone else's quote
      </label>
      <input
        id="quote-by"
        value={by}
        onChange={(e) => onBy(e.target.value)}
        maxLength={80}
        placeholder="e.g. Rabindranath Tagore (leave empty if it's yours)"
        className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm"
      />

      {rating && (
        <div className={`rounded-xl border p-3 flex flex-col gap-1.5 ${tone}`} aria-live="polite">
          <div className="text-sm font-medium">
            {rating.score}/100 · {rating.verdict}
            <span className="text-muted font-normal"> · instant check against your rules</span>
          </div>
          {rating.points.map((p) => (
            <div key={p.label + p.detail} className="flex items-start gap-2 text-[13px]">
              {p.ok ? <CircleCheck size={15} className="text-good mt-0.5 shrink-0" aria-hidden="true" /> : <TriangleAlert size={15} className="text-warn mt-0.5 shrink-0" aria-hidden="true" />}
              <div className="flex-1">
                <span className="font-medium">{p.label}: </span>
                <span className="text-ink-soft">{p.detail}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {rating && !review && (
        <Button onClick={ask} disabled={busy}>
          <Sparkles size={15} aria-hidden="true" />
          {busy ? 'Claude is reading it…' : 'Ask Claude to rate it'}
        </Button>
      )}
      {error && <p className="m-0 text-sm text-bad">{error}</p>}

      {review && (
        <div className="rounded-xl border border-line bg-raised p-3 flex flex-col gap-1.5">
          <div className="text-sm font-medium">
            Claude: {review.score}/10{review.theme && review.theme !== 'none' ? ` · fits "${review.theme}"` : ''}
          </div>
          <p className="m-0 text-[13px] text-ink-soft">{review.verdict}</p>
          {review.good.map((g) => (
            <div key={g} className="flex items-start gap-2 text-[13px]">
              <CircleCheck size={15} className="text-good mt-0.5 shrink-0" aria-hidden="true" />
              <span className="text-ink-soft">{g}</span>
            </div>
          ))}
          {review.watch.map((w) => (
            <div key={w} className="flex items-start gap-2 text-[13px]">
              <TriangleAlert size={15} className="text-warn mt-0.5 shrink-0" aria-hidden="true" />
              <span className="text-ink-soft">{w}</span>
            </div>
          ))}
          {review.tweaks.length > 0 && <div className="text-xs text-muted mt-1">Or try a tweak (your words stay unless you tap Use):</div>}
          {review.tweaks.map((t) => (
            <div key={t.line} className="flex items-start gap-2 rounded-lg border border-line bg-ground p-2">
              <div className="flex-1 text-[13px]">
                <div className="font-medium">{t.line}</div>
                <div className="text-muted">{t.why}</div>
              </div>
              <Button variant="quiet" className="px-2" onClick={() => onQuote(t.line)}>
                Use
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
