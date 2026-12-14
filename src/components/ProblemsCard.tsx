import { useState } from 'react';
import { Button, Card } from '../ui';
import { recentProblems } from '../problems';
import { toast } from '../toast';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });

/** The last two weeks of failures, from the server's log and this device, with a Copy for sending. */
export function ProblemsCard() {
  const [list] = useState(recentProblems);
  if (!list.length) {
    return (
      <Card>
        <p className="m-0 text-sm text-muted">Nothing has failed in the last 14 days on this device or the server.</p>
      </Card>
    );
  }
  const text = list.map((p) => `${when(p.at)} · ${p.where}: ${p.message}`).join('\n');
  return (
    <Card className="flex flex-col gap-2">
      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {list.slice(0, 20).map((p) => (
          <li key={`${p.at}-${p.message}`} className="text-[13px] leading-snug">
            <span className="text-muted">{when(p.at)} · </span>
            <span className="font-semibold">{p.where}</span>
            <span className="block text-ink-soft">{p.message}</span>
          </li>
        ))}
      </ul>
      <Button onClick={() => void navigator.clipboard.writeText(text).then(() => toast('Copied. Paste it to Claude.'))}>Copy all ({list.length})</Button>
    </Card>
  );
}
