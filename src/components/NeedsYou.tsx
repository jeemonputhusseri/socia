import { useEffect, useState } from 'react';
import { ChartColumn, ChevronRight, ListChecks, PartyPopper, Plus, ShieldCheck, TriangleAlert, UserRound, X } from 'lucide-react';
import type { Post } from '../db';
import type { Settings } from '../settings';
import { shortLabel } from '../dates';
import { nextFestival } from '../festivals';
import { planSlot } from '../brief';
import { recapDue, reviewDue } from '../review';
import { needsYou, type Need, type NeedId } from '../needs';
import { Badge, Button, Card, CardHeader } from '../ui';
import { AccountCheckCard } from './AccountCheckCard';
import { ProfileSetupCard } from './ProfileSetupCard';
import { RecapCard } from './RecapCard';
import { ReviewCard } from './ReviewCard';
import { Sheet } from './Sheet';
import { TodoCard } from './TodoCard';

const ICON: Record<NeedId, typeof ListChecks> = { warning: TriangleAlert, review: ChartColumn, todo: ListChecks, festival: PartyPopper, account: ShieldCheck, profile: UserRound, recap: ChartColumn };
const SHOWN = 3;

interface Props {
  settings: Settings;
  posts: Post[];
  today: string;
  thisWeek: boolean;
  warnings: string[];
  onCreate: (date: string) => void;
}

/** One short list for everything on Plan that isn't today or the week. A tap opens the whole card. */
export function NeedsYou({ settings, posts, today, thisWeek, warnings, onCreate }: Props) {
  const list = needsYou({ today, thisWeek, settings, posts, warnings });
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // The to-do list also opens with nothing on it, to add a job. Anything else closes once it is dealt with.
  const need: Need | undefined = list.find((n) => n.key === open) ?? (open === 'todo' ? { id: 'todo', key: 'todo', title: 'To do' } : undefined);
  const gone = !!open && !need;
  useEffect(() => {
    if (gone) setOpen(null);
  }, [gone]);
  const close = () => setOpen(null);

  if (!list.length && !thisWeek) return null;
  const shown = all ? list : list.slice(0, SHOWN);
  return (
    <Card>
      <CardHeader
        title={list.length ? 'Needs you' : 'Nothing else needs you'}
        right={
          thisWeek && (
            <Button variant="quiet" className="min-h-8 px-2 -my-1 text-xs" onClick={() => setOpen('todo')}>
              <Plus size={14} aria-hidden="true" />
              Add a job
            </Button>
          )
        }
      />
      {shown.length > 0 && (
        <ul className="m-0 p-0 list-none flex flex-col divide-y divide-line -my-1">
          {shown.map((n) => {
            const Icon = ICON[n.id];
            return (
              <li key={n.key}>
                <button type="button" onClick={() => setOpen(n.key)} className="w-full min-h-11 py-2 flex items-center gap-3 text-left cursor-pointer">
                  <Icon size={18} className={`shrink-0 ${n.urgent ? 'text-warn' : 'text-muted'}`} aria-hidden="true" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm leading-snug">{n.title}</span>
                    {n.detail && <span className="block text-xs text-muted truncate">{n.detail}</span>}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > SHOWN && (
        <button type="button" className="self-start min-h-8 text-xs text-muted" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show ${list.length - SHOWN} more`}
        </button>
      )}
      {need && (
        <Sheet label={need.title} onClose={close}>
          <Button variant="quiet" aria-label="Close" className="self-end px-2 -my-2" onClick={close}>
            <X size={18} aria-hidden="true" />
          </Button>
          {need.id === 'warning' && (
            <Card tone="warn">
              <CardHeader title={need.title} />
              {need.detail && <p className="m-0 text-sm text-ink-soft">{need.detail}</p>}
            </Card>
          )}
          {need.id === 'review' && <ReviewCard posts={posts} settings={settings} end={reviewDue(today, settings)!} scheduled onClose={close} />}
          {need.id === 'todo' && <TodoCard settings={settings} today={today} />}
          {need.id === 'festival' && <FestivalCard today={today} settings={settings} onCreate={onCreate} />}
          {need.id === 'account' && <AccountCheckCard settings={settings} today={today} />}
          {need.id === 'profile' && <ProfileSetupCard posts={posts} settings={settings} />}
          {need.id === 'recap' && <RecapCard posts={posts} settings={settings} end={recapDue(today)!} />}
        </Sheet>
      )}
    </Card>
  );
}

/** The next festival within 3 weeks, from the playbook: festival greetings get forwarded. */
function FestivalCard({ today, settings, onCreate }: { today: string; settings: Settings; onCreate: (date: string) => void }) {
  const fest = nextFestival(today, 21);
  if (!fest) return null;
  const when = fest.inDays === 0 ? 'today' : fest.inDays === 1 ? 'tomorrow' : `in ${fest.inDays} days`;
  return (
    <Card tone="info">
      <CardHeader eyebrow="Festival" title={`${fest.name} · ${shortLabel(fest.date)}`} right={<Badge tone="info">{when}</Badge>} />
      <p className="m-0 text-sm text-ink-soft">
        Festival greetings get forwarded to family and friends.
        {planSlot(fest.date, settings) ? ' That day\'s post becomes the greeting.' : ' It falls on a rest day: post one anyway.'}
        {fest.approx ? ' The date can move by a day; check it closer to the time.' : ''}
      </p>
      <Button className="self-start" onClick={() => onCreate(fest.date)}>
        Write the {fest.name} post
      </Button>
    </Card>
  );
}
