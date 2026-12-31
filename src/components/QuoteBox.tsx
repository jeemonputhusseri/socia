import { useMemo } from 'react';
import { CircleCheck } from 'lucide-react';
import { checkQuote } from '../quoteMode';
import { CheckRows } from './CheckCard';

interface Props {
  quote: string;
  by: string;
  onBy: (b: string) => void;
  /** Recent first lines, so a line too close to one is caught. */
  recentLines: string[];
}

/** Your exact words, on Create: see at once if anything is off. Claude reads them with the whole post, in the check. */
export function QuoteBox({ quote, by, onBy, recentLines }: Props) {
  const results = useMemo(() => (quote.trim() ? checkQuote(quote, recentLines, by) : []), [quote, recentLines, by]);

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm text-muted" htmlFor="quote-by">
        Someone else’s words? Add their name
      </label>
      <input
        id="quote-by"
        value={by}
        onChange={(e) => onBy(e.target.value)}
        maxLength={80}
        placeholder="Leave this empty if the words are yours"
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
