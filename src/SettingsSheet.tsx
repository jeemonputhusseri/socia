import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from './ui';
import { getPasscode, setPasscode } from './api';
import { db, saveSettings } from './db';
import type { DayKey, Settings } from './settings';
import { WEEKDAYS } from './dates';
import { compact, pullNow, syncStats, type StatsResponse } from './stats';

const when = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '–';

function InstagramCard() {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = () =>
    syncStats()
      .then((s) => {
        setStats(s);
        setError('');
      })
      .catch((e) => setError((e as Error).message));

  useEffect(() => {
    if (getPasscode()) load();
    else setError('Set the server passcode above first.');
  }, []);

  async function pull() {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const r = await pullNow();
      if (!r.ok) setError(r.error ?? 'The pull failed.');
      else
        setMessage(
          `Pulled @${r.username ?? '?'}: ${r.withInsights} post${r.withInsights === 1 ? '' : 's'} updated` +
            (r.remaining ? `, ${r.remaining} still to fetch: tap again or wait for 6:00am.` : '.') +
            (r.tokenRefreshed ? ' Token renewed.' : ''),
        );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const run = stats?.lastRun;
  const followers = stats?.account.find((a) => a.followers != null)?.followers;
  const withNumbers = stats?.media.filter((m) => m.insights_at).length ?? 0;
  return (
    <Card>
      <CardHeader title="Instagram" right={run ? <Badge tone={run.ok ? 'good' : 'bad'}>{run.ok ? 'Connected' : 'Last pull failed'}</Badge> : undefined} />
      {stats && (
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
          <dt className="text-muted">Followers</dt>
          <dd className="m-0">{compact(followers)}</dd>
          <dt className="text-muted">Last pull</dt>
          <dd className="m-0">{run ? when(run.finished_at ?? run.started_at) : 'Not yet: the first runs at 6:00am, or tap Pull now'}</dd>
          <dt className="text-muted">Posts stored</dt>
          <dd className="m-0">
            {stats.media.length} ({withNumbers} with numbers)
          </dd>
          <dt className="text-muted">Token</dt>
          <dd className="m-0">
            {stats.token ? `renewed ${when(stats.token.renewedAt)}${stats.token.expiresAt ? `, expires ${when(stats.token.expiresAt)}` : ''}` : 'not stored yet'}
          </dd>
        </dl>
      )}
      {run?.error && <p className="m-0 text-xs text-bad">{run.error}</p>}
      {message && <p className="m-0 text-xs text-good">{message}</p>}
      {error && <p className="m-0 text-xs text-bad">{error}</p>}
      <Button onClick={pull} disabled={busy || !getPasscode()}>
        <RefreshCw size={16} aria-hidden="true" className={busy ? 'animate-spin' : ''} />
        {busy ? 'Pulling…' : 'Pull now'}
      </Button>
      <p className="m-0 text-xs text-muted">Runs by itself every day at 6:00am. The token stays on the server and renews itself every 20 days.</p>
    </Card>
  );
}

const SETS: (DayKey | 'hard')[] = ['mon', 'wed', 'fri', 'sat', 'sun', 'hard'];

export function SettingsSheet({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [pass, setPass] = useState(getPasscode());
  const [saved, setSaved] = useState(false);

  async function save() {
    setPasscode(pass);
    await saveSettings(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  async function exportAll() {
    const data = { exportedAt: new Date().toISOString(), settings: await db.settings.toArray(), posts: await db.posts.toArray() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `socia-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="m-0 font-display text-lg">Settings</h2>
        <Button variant="quiet" aria-label="Close settings" className="px-2" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </Button>
      </div>

      <Card>
        <CardHeader title="Server passcode" />
        <label htmlFor="passcode" className="text-xs text-muted">
          Must match APP_PASSCODE on the server. Stored only on this device.
        </label>
        <input id="passcode" type="password" value={pass} onChange={(e) => setPass(e.target.value)} className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm" />
      </Card>

      <InstagramCard />

      <Card>
        <CardHeader title="Voice" />
        <label htmlFor="voice" className="text-xs text-muted">
          Sent to the AI with every Create request.
        </label>
        <textarea id="voice" rows={10} value={draft.voice} onChange={(e) => setDraft({ ...draft, voice: e.target.value })} className="w-full rounded-xl border border-line bg-ground p-3 text-[13px]" />
      </Card>

      <Card>
        <CardHeader title="Hashtag sets" />
        {SETS.map((k) => (
          <div key={k} className="flex flex-col gap-1">
            <label htmlFor={`set-${k}`} className="text-xs text-muted capitalize">
              {k === 'hard' ? 'Hard day' : k}
            </label>
            <input
              id={`set-${k}`}
              value={draft.hashtagSets[k].join(' ')}
              onChange={(e) => setDraft({ ...draft, hashtagSets: { ...draft.hashtagSets, [k]: e.target.value.split(/\s+/).filter(Boolean) } })}
              className="min-h-11 rounded-xl border border-line bg-ground px-3 text-[13px]"
            />
          </div>
        ))}
      </Card>

      <Card>
        <CardHeader title="Slots" />
        {draft.slots.map((s, i) => (
          <div key={s.weekday} className="flex items-center gap-2">
            <span className="w-24 text-sm">{WEEKDAYS[s.weekday].slice(0, 3)} {s.time}</span>
            <label className="sr-only" htmlFor={`theme-${i}`}>
              Theme for {WEEKDAYS[s.weekday]}
            </label>
            <input
              id={`theme-${i}`}
              value={s.theme}
              onChange={(e) => setDraft({ ...draft, slots: draft.slots.map((x, j) => (j === i ? { ...x, theme: e.target.value } : x)) })}
              className="flex-1 min-h-11 rounded-xl border border-line bg-ground px-3 text-[13px]"
            />
          </div>
        ))}
      </Card>

      <div className="flex gap-2">
        <Button variant="primary" className="flex-1" onClick={save}>
          {saved ? 'Saved' : 'Save settings'}
        </Button>
        <Button className="flex-1" onClick={exportAll}>
          Export backup
        </Button>
      </div>
    </div>
  );
}
