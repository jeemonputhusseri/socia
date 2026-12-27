import { useMemo } from 'react';
import { CircleCheck } from 'lucide-react';
import { checkQuote } from '../quoteMode';
import { CheckRows } from './CheckCard';

interface Props {
  quote: string;
  onQuote: (q: string) => void;
  by: string;
  onBy: (b: string) => void;
  /** Recent first lines, so a line too close to one is caught. */
  recentLines: string[];
}

/** My quote on Create: type the line and see at once if anything is off. Claude reads it with the whole post, in the check. */
export function QuoteBox({ quote, onQuote, by, onBy, recentLines }: Props) {
  const results = useMemo(() => (quote.trim() ? checkQuote(quote, recentLines, by) : []), [quote, recentLines, by]);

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

      {results.length > 0 && (
        <div className="rounded-xl border border-line bg-raised p-3 flex flex-col gap-2" aria-live="polite">
          <CheckRows results={results} />
          {results.every((r) => r.status === 'pass') && (
            <div className="flex items-center gap-2 text-[13px] text-ink-soft">
              <CircleCheck size={16} className="text-good shrink-0" aria-hidden="true" /> Good length, plain words, and new for your page.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
