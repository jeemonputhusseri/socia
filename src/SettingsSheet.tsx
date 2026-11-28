import { useState } from 'react';
import { X } from 'lucide-react';
import { Button, Card, CardHeader } from './ui';
import { getPasscode, setPasscode } from './api';
import { db, saveSettings } from './db';
import type { DayKey, Settings } from './settings';
import { WEEKDAYS } from './dates';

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
