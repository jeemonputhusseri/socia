import { useEffect, useState } from 'react';
import { Bell, BellOff, ChevronDown, LogOut, RefreshCw, X } from 'lucide-react';
import { disablePush, enablePush, pushState, sendTest, type PushState } from './push';
import { changedNames, defaultSettings, filmDayOf, FOLLOW_LINE } from './settings';
import { getTheme, setTheme, type ThemeChoice } from './theme';
import { Badge, Button, Card, CardHeader } from './ui';
import { canCallServer } from './api';
import { sendCode, signInWithGoogle, signOut, supabase, useSession, verifyCode } from './supabase';
import { syncNow, useSync } from './sync';
import { db, getSettings, saveSettings } from './db';
import { toast } from './toast';
import type { DayKey, Settings } from './settings';
import { WEEKDAYS } from './dates';
import { compact, pullNow, syncStats, type StatsResponse } from './stats';
import { ProblemsCard } from './components/ProblemsCard';
import { useKept } from './kept';

const when = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '–';

/** Google sign-in shows only once it is set up in Supabase and VITE_GOOGLE_SIGNIN=1 is set in Netlify. */
const GOOGLE_ON = import.meta.env.VITE_GOOGLE_SIGNIN === '1';

export function AccountCard() {
  const session = useSession();
  const sync = useSync();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!supabase) {
    return (
      <Card>
        <CardHeader title="Account" />
        <p className="m-0 text-sm text-muted">Login isn't set up on this site yet, so this device works on its own.</p>
      </Card>
    );
  }

  if (session) {
    const status =
      sync.status === 'syncing'
        ? 'Syncing…'
        : sync.status === 'error'
          ? 'Sync failed'
          : sync.lastSyncAt
            ? `Synced ${when(sync.lastSyncAt)}${sync.pushed || sync.pulled ? ` · ${sync.pushed ?? 0} sent, ${sync.pulled ?? 0} received` : ''}`
            : 'Waiting to sync';
    return (
      <Card>
        <CardHeader title="Account" right={<Badge tone={sync.status === 'error' ? 'bad' : 'good'}>{sync.status === 'error' ? 'Error' : 'Signed in'}</Badge>} />
        <p className="m-0 text-sm">{session.user.email}</p>
        <p className="m-0 text-xs text-muted" aria-live="polite">
          {status}
        </p>
        {sync.error && <p className="m-0 text-xs text-bad">{sync.error}</p>}
        <div className="flex gap-2">
          <Button className="flex-1" disabled={sync.status === 'syncing'} onClick={() => void syncNow()}>
            <RefreshCw size={16} aria-hidden="true" className={sync.status === 'syncing' ? 'animate-spin' : ''} />
            Sync now
          </Button>
          <Button variant="quiet" onClick={() => void signOut()}>
            <LogOut size={16} aria-hidden="true" />
            Sign out
          </Button>
        </div>
        <p className="m-0 text-xs text-muted">Your posts and settings sync with your other devices. Signing out keeps them on this device.</p>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title="Account" />
      <p className="m-0 text-xs text-muted">Sign in to sync your posts and settings between your phone and laptop. Only your own account can sign in.</p>
      {GOOGLE_ON && (
        <>
          <Button onClick={run(signInWithGoogle)} disabled={busy}>
            Continue with Google
          </Button>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="flex-1 h-px bg-line" />
            or by email
            <span className="flex-1 h-px bg-line" />
          </div>
        </>
      )}
      <label htmlFor="login-email" className="sr-only">
        Email
      </label>
      <input
        id="login-email"
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder="Your email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm"
      />
      {sent && (
        <>
          <p className="m-0 text-sm text-ink-soft" aria-live="polite">
            Check your email and tap <strong>Log In</strong>. It opens Socia signed in; come back here if it opened in Chrome. If the email shows a code instead,
            type it below.
          </p>
          <label htmlFor="login-code" className="text-xs text-muted">
            Code (only if your email shows one)
          </label>
          <input
            id="login-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="min-h-11 rounded-xl border border-line bg-ground px-3 text-base tracking-[0.3em]"
          />
        </>
      )}
      <div className="flex gap-2">
        <Button
          className="flex-1"
          variant={sent ? 'ghost' : 'primary'}
          disabled={busy || !email.includes('@')}
          onClick={run(async () => {
            await sendCode(email);
            setSent(true);
          })}
        >
          {sent ? 'Send again' : 'Email me a sign-in link'}
        </Button>
        {sent && (
          <Button className="flex-1" variant="primary" disabled={busy || code.replace(/\s/g, '').length < 6} onClick={run(() => verifyCode(email, code))}>
            Sign in
          </Button>
        )}
      </div>
      {error && <p className="m-0 text-xs text-bad">{error}</p>}
    </Card>
  );
}

function AppearanceCard() {
  const [choice, setChoice] = useState<ThemeChoice>(getTheme());
  const options: { id: ThemeChoice; label: string }[] = [
    { id: 'system', label: 'System' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ];
  return (
    <Card>
      <CardHeader title="Appearance" />
      <div role="group" aria-label="Theme" className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-ground p-1">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={choice === o.id}
            onClick={() => {
              setTheme(o.id);
              setChoice(o.id);
            }}
            className={`min-h-10 rounded-lg text-sm ${choice === o.id ? 'bg-accent text-ground font-semibold' : 'text-muted'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="m-0 text-xs text-muted">System follows your phone's light or dark mode. Saved on this device only.</p>
    </Card>
  );
}

const REMINDERS: { key: keyof Settings['notify']; label: string }[] = [
  { key: 'today', label: "6:15am · today's post: Ready, a draft waiting, or empty; and any 2-day gap" },
  { key: 'tomorrow', label: "9:00pm · tomorrow's slot is still empty" },
  { key: 'sunday', label: 'Sunday 6:00pm · Plan my week' },
  { key: 'story', label: "7:05am · reshare today's post to your story, with the day's sticker" },
  { key: 'comments', label: 'Comments waiting · 7:30, 8:30am, 8 and 9pm, with how many (quiet when there are none)' },
];

function NotificationsCard({ draft, setDraft }: { draft: Settings; setDraft: (s: Settings) => void }) {
  const session = useSession();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const prefs = { ...defaultSettings.notify, ...(draft.notify ?? {}) };

  useEffect(() => {
    pushState().then(setState);
  }, []);

  const act = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setState(await pushState());
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Notifications" right={state === 'on' ? <Badge tone="good">On here</Badge> : undefined} />
      {state === 'unsupported' && <p className="m-0 text-sm text-muted">This browser can't receive notifications from a web app. Install Socia on your phone and open it from the home screen.</p>}
      {state === 'blocked' && <p className="m-0 text-sm text-bad">Notifications are blocked for this site. Allow them in the browser's site settings, then come back.</p>}
      {!session && state !== 'unsupported' && <p className="m-0 text-sm text-muted">Sign in first: reminders follow your synced plan.</p>}
      {session && (state === 'off' || state === 'on') && (
        <div className="flex gap-2">
          {state === 'off' ? (
            <Button
              variant="primary"
              className="flex-1"
              disabled={busy}
              onClick={act(async () => {
                await enablePush();
                setMessage('Notifications are on for this device.');
              })}
            >
              <Bell size={16} aria-hidden="true" />
              Turn on for this device
            </Button>
          ) : (
            <>
              <Button
                className="flex-1"
                disabled={busy}
                onClick={act(async () => {
                  const r = await sendTest();
                  setMessage(r.sent ? `Test sent to ${r.sent} device${r.sent > 1 ? 's' : ''}.` : 'No device received it. Turn notifications off and on again.');
                })}
              >
                Send a test
              </Button>
              <Button variant="quiet" disabled={busy} onClick={act(disablePush)}>
                <BellOff size={16} aria-hidden="true" />
                Turn off here
              </Button>
            </>
          )}
        </div>
      )}
      <fieldset className="m-0 p-0 border-0 flex flex-col gap-1">
        <legend className="text-xs text-muted mb-1">Which reminders (India time). Save settings to apply.</legend>
        {REMINDERS.map((r) => (
          <label key={r.key} className="flex items-center gap-3 min-h-10 text-[13px]">
            <input type="checkbox" checked={prefs[r.key]} onChange={(e) => setDraft({ ...draft, notify: { ...prefs, [r.key]: e.target.checked } })} />
            {r.label}
          </label>
        ))}
      </fieldset>
      {message && <p className="m-0 text-xs text-good">{message}</p>}
      {error && <p className="m-0 text-xs text-bad">{error}</p>}
    </Card>
  );
}

function InstagramCard() {
  const session = useSession();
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
    if (canCallServer()) load();
    else setError('Sign in above first.');
  }, [session]);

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
      <Button onClick={pull} disabled={busy || !canCallServer()}>
        <RefreshCw size={16} aria-hidden="true" className={busy ? 'animate-spin' : ''} />
        {busy ? 'Pulling…' : 'Pull now'}
      </Button>
      <p className="m-0 text-xs text-muted">Runs by itself every day at 6:00am and 2:00pm. The token stays on the server and renews itself every 20 days.</p>
    </Card>
  );
}

const SETS: (DayKey | 'hard')[] = ['mon', 'wed', 'fri', 'sat', 'sun', 'eve', 'hard'];

export function SettingsSheet({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  const session = useSession();
  // Only what you changed here and did not save yet is kept, so it never covers what another device saved.
  const [opened, setOpened] = useState(settings);
  const [typed, setTyped] = useKept<Partial<Settings>>('settings', {});
  const [backAgain, setBackAgain] = useState(Object.keys(typed).length > 0);
  const draft: Settings = { ...opened, ...typed };
  const setDraft = (next: Settings) =>
    setTyped(Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(opened[k as keyof Settings]))) as Partial<Settings>);
  const [saved, setSaved] = useState(false);
  const yours = changedNames(draft);

  async function save() {
    // Keep what other screens changed while Settings was open (the checklist, the monthly check).
    const latest = await getSettings();
    await saveSettings({ ...draft, profileSetup: latest.profileSetup, accountCheck: latest.accountCheck });
    setOpened(draft);
    setTyped({});
    setBackAgain(false);
    toast('Settings saved');
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  async function exportAll() {
    const data = { exportedAt: new Date().toISOString(), settings: await db.settings.toArray(), items: await db.items.toArray(), posts: await db.posts.toArray() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `socia-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div key={String(backAgain)} className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="m-0 text-sm text-muted">
          {yours.length ? `You changed: ${yours.join(', ')}. The rest follows the app.` : 'Everything follows the app. Tap a group to change something.'}
        </p>
        <Button variant="quiet" aria-label="Close settings" className="px-2" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </Button>
      </div>
      {backAgain && (
        <Card tone="info">
          <p className="m-0 text-sm">Your last changes are still here, but not saved yet.</p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => { setTyped({}); setBackAgain(false); }}>
              Undo them
            </Button>
            <Button variant="primary" className="flex-1" onClick={() => void save()}>
              Save them
            </Button>
          </div>
        </Card>
      )}

      <Section title="Your page" hint="Page name, voice, posting days and themes, hashtags">
        <Card>
          <CardHeader title="Page" />
          <label htmlFor="page-name" className="text-xs text-muted">
            Instagram handle, shown at the top of every screen
          </label>
          <input
            id="page-name"
            value={draft.pageName ?? ''}
            placeholder="yourpage"
            onChange={(e) => setDraft({ ...draft, pageName: e.target.value.replace(/^@/, '').trim() })}
            className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm"
          />
        </Card>

        <Card>
          <CardHeader title="Voice" />
          <label htmlFor="voice" className="text-xs text-muted">
            Sent to the AI with every Create request.
          </label>
          <textarea id="voice" rows={10} value={draft.voice} onChange={(e) => setDraft({ ...draft, voice: e.target.value })} className="w-full rounded-xl border border-line bg-ground p-3 text-[13px]" />
        </Card>

        <Card>
          <CardHeader title="Posting days and themes" />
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
                className="flex-1 min-w-0 min-h-11 rounded-xl border border-line bg-ground px-3 text-[13px]"
              />
            </div>
          ))}
          <label className="flex flex-col gap-1 text-xs text-muted">
            Film day: this reel comes with a shot list to film on your phone, instead of an AI video
            <select
              className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm text-ink"
              value={filmDayOf(draft)}
              onChange={(e) => setDraft({ ...draft, filmDay: Number(e.target.value) })}
            >
              <option value={-1}>Off</option>
              {draft.slots.map((s) => (
                <option key={s.weekday} value={s.weekday}>
                  {WEEKDAYS[s.weekday]}
                </option>
              ))}
            </select>
          </label>
        </Card>

        <Card>
          <CardHeader title="Hashtag sets" />
          {SETS.map((k) => (
            <div key={k} className="flex flex-col gap-1">
              <label htmlFor={`set-${k}`} className="text-xs text-muted capitalize">
                {k === 'hard' ? 'Hard day' : k === 'eve' ? 'Evening photo or carousel' : k === 'wed' ? 'Wed, Tue' : k === 'fri' ? 'Fri, Thu' : k}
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
      </Section>

      <Section title="Plan and posts" hint="Asks, photo days, the monthly carousel, sign-off, remakes, scenes, pages to comment on">
        <PlanRulesCard draft={draft} setDraft={setDraft} />
      </Section>

      <Section title="Notifications and look" hint="Reminders, light or dark">
        <NotificationsCard draft={draft} setDraft={setDraft} />
        <AppearanceCard />
      </Section>

      <Section title="Recent problems" hint="What failed lately and why, to copy and send">
        <ProblemsCard />
      </Section>

      <Section title="Account and Instagram" hint="Sign-in, sync, the Instagram connection, backup">
        <AccountCard />
        <InstagramCard />
        <div className="flex gap-2">
          <Button className="flex-1" onClick={exportAll}>
            Export backup
          </Button>
          <Button className="flex-1" onClick={() => void saveSettings({ ...settings, onboarded: false }).then(onClose)}>
            Run setup again
          </Button>
        </div>
      </Section>

      <div className="sticky bottom-24 z-20">
        <Button variant="primary" className="w-full shadow-lg" onClick={save}>
          {saved ? 'Saved' : 'Save settings'}
        </Button>
      </div>
    </div>
  );
}

const lines = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);
const field = 'w-full rounded-xl border border-line bg-ground p-3 text-[13px]';

/**
 * A one-item-per-line box. It shows exactly what you type (empty lines included, so Enter starts
 * a new line) and hands the cleaned-up list to `onLines` on every change.
 */
function LinesArea({ initial, onLines, rows, placeholder }: { initial: string; onLines: (items: string[]) => void; rows: number; placeholder?: string }) {
  const [raw, setRaw] = useState(initial);
  return (
    <textarea
      rows={rows}
      className={field}
      placeholder={placeholder}
      value={raw}
      onChange={(e) => {
        setRaw(e.target.value);
        onLines(lines(e.target.value));
      }}
    />
  );
}
const select = 'min-h-11 rounded-xl border border-line bg-ground px-3 text-sm';

/** The plan's rules that used to live only in code: ask, photo days, monthly carousel, sign-off, remakes, scenes. */
function PlanRulesCard({ draft, setDraft }: { draft: Settings; setDraft: (s: Settings) => void }) {
  const carousel = draft.monthlyCarousel ?? { enabled: true, weekday: 6 };
  return (
    <Card>
      <CardHeader title="Plan and posts" />
      <label className="flex flex-col gap-1 text-xs text-muted">
        Ask on reels and images (carousels always ask for a Save)
        <select className={select} value={draft.askMode} onChange={(e) => setDraft({ ...draft, askMode: e.target.value as Settings['askMode'] })}>
          <option value="send">For someone… on every post (recommended)</option>
          <option value="save">Save this for… on every post</option>
          <option value="alternate">Alternate Send and Save (a test)</option>
        </select>
      </label>
      <div className="flex flex-col gap-1 text-xs text-muted">
        A photo or carousel at 7:00 pm, next to that day's reel (from 4 January)
        <div role="group" aria-label="Photo and carousel days" className="grid grid-cols-7 gap-1.5">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const on = draft.postDays.weekdays.includes(d);
            const next = on ? draft.postDays.weekdays.filter((x) => x !== d) : [...draft.postDays.weekdays, d];
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={WEEKDAYS[d]}
                onClick={() => setDraft({ ...draft, postDays: { ...draft.postDays, weekdays: next.sort((a, b) => a - b) } })}
                className={`min-h-11 rounded-xl text-sm font-medium border ${on ? 'bg-accent text-ground border-transparent' : 'border-line text-muted'}`}
              >
                {WEEKDAYS[d].slice(0, 2)}
              </button>
            );
          })}
        </div>
      </div>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={carousel.enabled} onChange={(e) => setDraft({ ...draft, monthlyCarousel: { ...carousel, enabled: e.target.checked } })} />
          One carousel a month, in place of the first photo
        </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Sign-off (one line each, added under every caption; {'{year}'} becomes the year)
        <LinesArea rows={2} initial={draft.signOff.join('\n')} onLines={(signOff) => setDraft({ ...draft, signOff })} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Follow line, under the sign-off on every caption. It tells a new viewer why to follow. Leave it empty for none.
        <input
          value={draft.followLine ?? FOLLOW_LINE}
          onChange={(e) => setDraft({ ...draft, followLine: e.target.value })}
          className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm text-ink"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Remake bank, in order (one per line: the line | why it won)
        <LinesArea
          rows={6}
          initial={draft.remakeBank.map((r) => `${r.line} | ${r.proof}`).join('\n')}
          onLines={(items) =>
            setDraft({
              ...draft,
              remakeBank: items.map((l) => {
                const [line, ...proof] = l.split('|');
                return { line: line.trim(), proof: proof.join('|').trim() };
              }),
            })
          }
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Bigger pages to comment on, 5 a day in turn (one username per line)
        <LinesArea
          rows={5}
          placeholder={'pagename_one\npagename_two'}
          initial={(draft.engagePages ?? []).join('\n')}
          onLines={(items) =>
            setDraft({ ...draft, engagePages: items.map((l) => l.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/.*$/, '')).filter(Boolean) })
          }
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted">
        Scenes the visuals rotate through (one per line: keyword: scene)
        <LinesArea
          rows={8}
          initial={(draft.sceneBank ?? []).map((s) => `${s.key}: ${s.scene}`).join('\n')}
          onLines={(items) =>
            setDraft({
              ...draft,
              sceneBank: items.map((l) => {
                const i = l.indexOf(':');
                return i > 0 ? { key: l.slice(0, i).trim().toLowerCase(), scene: l.slice(i + 1).trim() } : { key: l.split(' ')[0].toLowerCase(), scene: l };
              }),
            })
          }
        />
      </label>
    </Card>
  );
}

/** A folding group of settings: a title and what is inside, open on tap. */
function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl border border-line bg-card">
      <summary className="cursor-pointer list-none flex items-center gap-3 px-4 py-3 min-h-14">
        <span className="flex-1 min-w-0">
          <span className="block font-display text-[15px] font-semibold">{title}</span>
          <span className="block text-xs text-muted">{hint}</span>
        </span>
        <ChevronDown size={18} className="text-muted shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-3 px-2 pb-3">{children}</div>
    </details>
  );
}
