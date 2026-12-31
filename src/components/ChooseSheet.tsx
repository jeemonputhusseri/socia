import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '../ui';
import { cardTones } from '../ui/Card';
import type { Post } from '../db';
import type { ReelDraft } from '../reelDraft';
import type { Settings } from '../settings';
import { shortLabel } from '../dates';
import { clockOf, detailOf, kindOf, timeOf, type PlanDay } from '../next';
import { isSet } from '../postJob';
import { useJobs } from '../posting';
import { idOf, movesFor, moveTo, nameOf, rivalsOn, type Move } from '../reelDays';
import { toast } from '../toast';
import { Sheet } from './Sheet';

interface Props {
  day: PlanDay;
  drafts: ReelDraft[];
  posts: Post[];
  settings: Settings;
  onClose: () => void;
  /** Moves one of them another way. True: done. (An open draft is saved by its own screen.) */
  onMove?: (move: Move) => boolean;
}

/** Two posts wait for one day: pick the one that goes out, the other moves to its next open day. */
export function ChooseSheet({ day, drafts, posts, settings, onClose, onMove }: Props) {
  const [busy, setBusy] = useState(false);
  const jobs = useJobs();
  const rivals = rivalsOn(day);

  async function choose(moves: Move[]) {
    setBusy(true);
    try {
      for (const m of moves) if (!onMove?.(m)) await moveTo(m, settings);
      const [m] = moves;
      toast(moves.length > 1 ? 'The others moved to their next open days' : m.to ? `“${nameOf(m.what)}” moved to ${shortLabel(m.to)}` : `“${nameOf(m.what)}” has no day now`, 'good', 5000);
      onClose();
    } catch {
      toast('That could not be saved. Please try again.', 'warn');
      setBusy(false);
    }
  }

  return (
    <Sheet label={`Choose for ${shortLabel(day.date)}`} onClose={onClose}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 font-display text-lg font-semibold">Which one goes out on {shortLabel(day.date)}?</h2>
        <Button variant="quiet" aria-label="Close" className="px-2" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </Button>
      </div>
      <p className="m-0 text-[15px] text-ink-soft">Only one goes out at {clockOf(timeOf(day))}. {rivals.length > 2 ? 'The others keep' : 'The other keeps'} everything and {rivals.length > 2 ? 'move' : 'moves'} to another day.</p>
      <ul className="m-0 p-0 list-none flex flex-col gap-3">
        {rivals.map((r) => {
          const moves = movesFor(idOf(r), rivals, day.date, settings, posts, drafts);
          // One that goes out by itself is stopped on its own page first; a post always needs a day.
          const set = moves.some((m) => m.what.post && jobs.some((j) => j.id === m.what.post!.id && isSet(j)));
          const stuck = set ? 'The other one is set to go out by itself. Stop that on its page first.' : moves.some((m) => m.what.post && !m.to) ? 'There is no open day for the other one.' : '';
          const only = { ...day, draft: r.draft, post: r.post };
          return (
            <li key={idOf(r)} className={`rounded-2xl border p-4 flex flex-col gap-2 ${cardTones.default}`}>
              <div>
                <div className="text-[15px] font-semibold break-words">{nameOf(r)}</div>
                <div className="text-[13px] text-muted">{r.draft ? `${detailOf(only, 'make')} · draft from Claude` : `${kindOf(only)} · ${r.post.status === 'ready' ? 'ready' : 'words to read'}`}</div>
              </div>
              <Button variant="primary" disabled={busy || !!stuck} onClick={() => void choose(moves)}>
                This one goes out
              </Button>
              <p className="m-0 text-[13px] text-muted">{stuck || moves.map((m) => `“${nameOf(m.what)}” ${m.to ? `moves to ${shortLabel(m.to)}` : 'waits without a day'}.`).join(' ')}</p>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
