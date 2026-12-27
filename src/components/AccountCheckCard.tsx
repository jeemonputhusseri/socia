import { ShieldCheck } from 'lucide-react';
import { saveSettings } from '../db';
import type { Settings } from '../settings';
import { Button, Card, CardHeader } from '../ui';
import { toast } from '../toast';
import { accountCheckDue } from '../needs';

/**
 * Once a month (in its first week): check Instagram's Account status, which says whether anything
 * stops your posts from being recommended to people who don't follow you.
 */
export function AccountCheckCard({ settings, today }: { settings: Settings; today: string }) {
  const month = today.slice(0, 7);
  if (!accountCheckDue(today, settings)) return null;
  return (
    <Card tone="info">
      <CardHeader eyebrow="Monthly check" title="Is your page still recommended?" />
      <p className="m-0 text-sm text-ink-soft">
        In Instagram: your profile, then ☰, then Settings, then <strong>Account status</strong>. Look at "What can't be recommended". If anything is
        listed, fix or appeal it there: it decides whether non-followers see your reels.
      </p>
      <Button
        className="self-start"
        onClick={() => void saveSettings({ ...settings, accountCheck: month }).then(() => toast('Checked for this month'))}
      >
        <ShieldCheck size={16} aria-hidden="true" />
        All clear this month
      </Button>
    </Card>
  );
}
