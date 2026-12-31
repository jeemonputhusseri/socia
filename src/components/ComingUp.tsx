import { useState } from 'react';
import { cardTones } from '../ui/Card';
import { shortLabel } from '../dates';
import { clockOf, crowded, detailOf, stageOf, timeOf, titleOf, type Known, type PlanDay, type Stage } from '../next';

const SHOWN = 3;
const ACTION: Record<Stage, string> = { write: 'Write', read: 'Read it', make: 'Open', post: 'Open', set: 'Open', trouble: 'Open', done: 'See it' };
const STATE: Partial<Record<Stage, string>> = { make: 'words are done', post: 'ready to post', set: 'goes out by itself', trouble: 'needs a look', done: 'on Instagram' };

/** The days after the one on the card, each with the one thing to do for it. A tap on the day opens all of it. */
export function ComingUp({ days, known, onDo, onDetails }: { days: PlanDay[]; known: Known; onDo: (day: PlanDay, stage: Stage) => void; onDetails: (key: string) => void }) {
  const [all, setAll] = useState(false);
  const rows = days.flatMap((day) => {
    const stage = stageOf(day, known);
    return stage ? [{ day, stage }] : [];
  });
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="m-0 px-1 font-display text-base font-semibold">Coming up</h2>
      <ul className={`m-0 p-0 list-none rounded-2xl border divide-y divide-line ${cardTones.default}`}>
        {(all ? rows : rows.slice(0, SHOWN)).map(({ day, stage }) => (
          <li key={day.key} className="flex items-center pr-2">
            <button type="button" onClick={() => onDetails(day.key)} aria-label={`${shortLabel(day.date)}: details`} className="flex-1 min-w-0 flex items-center gap-3 py-3 pl-3 text-left cursor-pointer">
              <span className="w-11 shrink-0 text-center leading-tight">
                <span className="block text-[15px] font-semibold">{shortLabel(day.date).slice(0, 3)}</span>
                <span className="block text-sm text-muted">{Number(day.date.slice(8))}</span>
              </span>
              <span className="flex-1 min-w-0">
                <span className="text-[15px] leading-snug line-clamp-2 break-words">{stage === 'write' ? (day.post?.idea ?? 'Nothing written yet') : titleOf(day)}</span>
                <span className="block text-[13px] text-muted">
                  {stage === 'write' ? detailOf(day, null) : detailOf(day, stage)}
                  {day.second ? ` · ${clockOf(timeOf(day))}` : ''}
                  {crowded(day) ? ' · two for this day' : STATE[stage] ? ` · ${STATE[stage]}` : ''}
                </span>
              </span>
            </button>
            <button type="button" onClick={() => onDo(day, stage)} aria-label={`${ACTION[stage]}: ${shortLabel(day.date)}`} className="shrink-0 min-h-12 px-3 text-[15px] font-semibold text-accent cursor-pointer">
              {ACTION[stage]}
            </button>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="self-start min-h-11 px-1 text-sm text-muted cursor-pointer">
          {all ? 'Show fewer' : `Show ${rows.length - SHOWN} more`}
        </button>
      )}
    </section>
  );
}
