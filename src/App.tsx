import { useEffect, useState } from 'react';
import { canCallServer } from './api';
import { syncStats } from './stats';
import { startSync } from './sync';
import { watchSystemTheme } from './theme';
import { onSession, supabase, useAuth } from './supabase';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CalendarDays, ChartColumn, ListOrdered, PenLine, Settings as Gear, ShieldCheck } from 'lucide-react';
import { db, getSettings, saveSettings } from './db';
import { PlanTab } from './tabs/PlanTab';
import { CreateTab } from './tabs/CreateTab';
import { CheckTab } from './tabs/CheckTab';
import { NumbersTab } from './tabs/NumbersTab';
import { LogTab } from './tabs/LogTab';
import { CommentsTab } from './tabs/CommentsTab';
import { loadComments } from './comments';
import { AccountCard, SettingsSheet } from './SettingsSheet';

/** 'comments' is a screen without its own nav button: opened from Plan or a reminder. */
type Tab = 'plan' | 'create' | 'check' | 'numbers' | 'log' | 'comments';

const TABS: { id: Tab; label: string; Icon: typeof CalendarDays }[] = [
  { id: 'plan', label: 'Plan', Icon: CalendarDays },
  { id: 'create', label: 'Create', Icon: PenLine },
  { id: 'check', label: 'Check', Icon: ShieldCheck },
  { id: 'numbers', label: 'Numbers', Icon: ChartColumn },
  { id: 'log', label: 'Log', Icon: ListOrdered },
];

/** A tapped notification opens "/?tab=create" etc.; read it once, then tidy the address bar. */
function tabFromUrl(): Tab {
  try {
    const url = new URL(window.location.href);
    const t = url.searchParams.get('tab');
    if (t) {
      url.searchParams.delete('tab');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    return t === 'comments' || TABS.some((x) => x.id === t) ? (t as Tab) : 'plan';
  } catch {
    return 'plan';
  }
}

export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromUrl);
  const [target, setTarget] = useState<{ date?: string; remakeOf?: string; format?: 'story' } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settings = useLiveQuery(getSettings, []);
  const posts = useLiveQuery(() => db.posts.toArray(), []);

  // Background sync between devices once signed in (does nothing until login is set up).
  useEffect(() => startSync(), []);
  useEffect(() => watchSystemTheme(), []);

  // One-time update for settings saved before version 2: Send becomes the default ask.
  useEffect(() => {
    if (settings && (settings.settingsVersion ?? 1) < 2) {
      void saveSettings({ ...settings, askMode: settings.askMode === 'alternate' ? 'send' : settings.askMode, settingsVersion: 2 });
    }
  }, [settings]);

  // Bring in the morning pull's numbers once per launch, and again on sign-in (quietly; Settings shows errors).
  useEffect(() => {
    if (canCallServer()) {
      syncStats().catch(() => {});
      void loadComments();
    }
    return onSession((s) => {
      if (s) {
        syncStats().catch(() => {});
        void loadComments();
      }
    });
  }, []);

  const auth = useAuth();

  // Signed out: only the sign-in screen. Your plan, voice notes and numbers stay hidden.
  if (supabase && !auth.session) {
    if (!auth.ready) return <div className="p-6 text-muted">Loading…</div>;
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-socia text-ground text-lg font-bold flex items-center justify-center" aria-hidden="true">
              S
            </span>
            <div>
              <h1 className="m-0 font-display text-2xl font-semibold">Socia</h1>
              <p className="m-0 text-xs text-muted">JP Labs · private app</p>
            </div>
          </div>
          <AccountCard />
        </div>
      </div>
    );
  }

  if (!settings || !posts) return <div className="p-6 text-muted">Loading…</div>;

  const title = settingsOpen ? 'Settings' : tab === 'comments' ? 'Comments' : TABS.find((t) => t.id === tab)!.label;

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-10 bg-ground/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-xl flex items-center gap-3 px-4 py-3">
          {tab === 'comments' && !settingsOpen ? (
            <button type="button" aria-label="Back to Plan" onClick={() => setTab('plan')} className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-ink">
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          ) : (
            <span className="w-8 h-8 rounded-lg bg-socia text-ground font-bold flex items-center justify-center" aria-hidden="true">
              S
            </span>
          )}
          <h1 className="m-0 flex-1 font-display text-xl font-semibold">{title}</h1>
          <button
            type="button"
            aria-label="Settings"
            onClick={() => setSettingsOpen(true)}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-muted hover:text-ink"
          >
            <Gear size={20} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-xl px-4 pt-4 pb-28">
        {settingsOpen ? (
          <SettingsSheet settings={settings} onClose={() => setSettingsOpen(false)} />
        ) : tab === 'plan' ? (
          <PlanTab
            settings={settings}
            posts={posts}
            onCreate={(date, format) => {
              setTarget({ date, format });
              setTab('create');
            }}
            onComments={() => setTab('comments')}
          />
        ) : tab === 'create' ? (
          <CreateTab settings={settings} posts={posts} target={target} onSaved={() => setTab('plan')} />
        ) : tab === 'comments' ? (
          <CommentsTab settings={settings} />
        ) : tab === 'check' ? (
          <CheckTab settings={settings} />
        ) : tab === 'numbers' ? (
          <NumbersTab
            posts={posts}
            settings={settings}
            onRemake={(remakeOf) => {
              setTarget({ remakeOf });
              setTab('create');
            }}
          />
        ) : (
          <LogTab
            posts={posts}
            onRemake={(remakeOf) => {
              setTarget({ remakeOf });
              setTab('create');
            }}
          />
        )}
      </main>

      <nav aria-label="Socia" className="fixed bottom-0 inset-x-0 border-t border-line bg-nav">
        <div className="mx-auto max-w-xl grid grid-cols-5 px-1.5 pt-1.5 pb-[max(14px,env(safe-area-inset-bottom))]">
          {TABS.map(({ id, label, Icon }) => {
            const active = !settingsOpen && tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setSettingsOpen(false);
                  if (id !== 'create') setTarget(null);
                  setTab(id);
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-13 text-[11px] ${active ? 'text-socia font-semibold' : 'text-muted'}`}
              >
                <Icon size={22} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
