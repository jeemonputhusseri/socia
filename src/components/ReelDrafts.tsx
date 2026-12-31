import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, X } from 'lucide-react';
import { Button, Card, CardHeader } from '../ui';
import { allDrafts, removeDraft } from '../draftStore';
import { lengthOf } from '../reelDraft';
import { shortLabel } from '../dates';

/** The reel drafts from Claude, on Plan. Nothing shows while there are none. */
export function ReelDrafts({ onOpen }: { onOpen: (id: string) => void }) {
  const drafts = useLiveQuery(allDrafts, []);
  const [sure, setSure] = useState<string | null>(null);
  if (!drafts?.length) return null;
  return (
    <Card>
      <CardHeader title="Reel drafts" />
      <ul className="m-0 p-0 list-none flex flex-col divide-y divide-line">
        {drafts.map((d) => (
          <li key={d.id} className="flex items-center gap-1">
            {sure === d.id ? (
              <>
                <span className="flex-1 min-w-0 text-sm">Remove “{d.title}”?</span>
                <Button variant="quiet" className="px-3" onClick={() => setSure(null)}>
                  Keep
                </Button>
                <Button variant="quiet" className="px-3 text-bad" onClick={() => void removeDraft(d).then(() => setSure(null))}>
                  Remove
                </Button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => onOpen(d.id)} className="flex-1 min-w-0 min-h-13 flex items-center gap-2 bg-transparent border-0 p-0 text-left text-ink">
                  <span className="flex-1 min-w-0">
                    <span className="block truncate text-sm font-medium">{d.title}</span>
                    <span className="block text-xs text-muted">
                      {d.parts.length} {d.parts.length === 1 ? 'part' : 'parts'} · {lengthOf(d).toFixed(1)}s · {d.day ? `for ${shortLabel(d.day)}` : 'no day yet'}
                    </span>
                  </span>
                  <ChevronRight size={18} className="text-muted shrink-0" aria-hidden="true" />
                </button>
                <Button variant="quiet" className="px-2" aria-label={`Remove ${d.title}`} onClick={() => setSure(d.id)}>
                  <X size={16} aria-hidden="true" />
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
