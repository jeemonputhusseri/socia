import { lazy, Suspense, useEffect, useState } from 'react';
import { canCallServer } from './api';
import { syncStats } from './stats';
import { startSync } from './sync';
import { watchSystemTheme } from './theme';
import { onSession, supabase, useAuth } from './supabase';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CalendarDays, ChartColumn, ListOrdered, MessageCircle, PenLine, Settings as Gear, Sparkles } from 'lucide-react';
import { db, getSettings } from './db';
import { PlanTab } from './tabs/PlanTab';
import { CreateTab } from './tabs/CreateTab';
import { NumbersTab } from './tabs/NumbersTab';
import { LogTab } from './tabs/LogTab';
import { CommentsTab } from './tabs/CommentsTab';
import { loadComments, REFRESH_MS, useComments } from './comments';
import { AccountCard, SettingsSheet } from './SettingsSheet';
import { takeShared, wasShared } from './share';
import { loadThumbs } from './thumbs';
import { toast, Toasts } from './toast';
import { Welcome } from './components/Welcome';
import { Logo } from './components/Logo';
import { AskSheet } from './components/AskSheet';
import { SETTINGS_VERSION, updateOldSettings } from './oldSettings';
import { allDrafts, loadDrafts, takeDraft } from './draftStore';
import { draftFromLink, LINK } from './reelDraft';
import { useBack } from './back';
import { postToOpen, readWorks } from './createWork';
import { shortLabel, todayIST } from './dates';

const DraftEditor = lazy(() => import('./components/DraftEditor'));

type Tab = 'plan' | 'create' | 'comments' | 'numbers' | 'log';

const TABS: { id: Tab; label: string; Icon: typeof CalendarDays }[] = [
  { id: 'plan', label: 'Plan', Icon: CalendarDays },
  { id: 'create', label: 'Create', Icon: PenLine },
  { id: 'comments', label: 'Comments', Icon: MessageCircle },
  { id: 'numbers', label: 'Numbers', Icon: ChartColumn },
  { id: 'log', label: 'Log', Icon: ListOrdered },
];

/** A tapped notification opens "/?tab=create&day=2027-01-03" etc.; read it once, then tidy the address bar. */
function fromUrl(): { tab: Tab; day?: string; format?: 'photo' } {
  try {
    const url = new URL(window.location.href);
    const t = url.searchParams.get('tab');
    const day = url.searchParams.get('day') ?? '';
    const format = url.searchParams.get('post') === 'photo' ? ('photo' as const) : undefined;
    if (t || day) {
      url.searchParams.delete('tab');
      url.searchParams.delete('day');
      url.searchParams.delete('post');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    if (t === 'check') return { tab: 'create' }; // Check now lives at the bottom of Create
    if (t === 'create' && /^\d{4}-\d{2}-\d{2}$/.test(day)) return { tab: 'create', day, format };
    return { tab: TABS.some((x) => x.id === t) ? (t as Tab) : 'plan' };
  } catch {
    return { tab: 'plan' };
  }
}
const startAt = fromUrl();

/** A link from Claude carries a reel draft after "#" (reelDraft.ts). Read once, then the address bar is tidied. */
function draftInUrl(): string | null {
  const { hash, pathname, search } = window.location;
  if (!hash.startsWith(LINK)) return null;
  window.history.replaceState(null, '', pathname + search);
  return hash;
}
const openedWith = draftInUrl();

export default function App() {
  const [tab, setTab] = useState<Tab>(startAt.tab);
  const [target, setTarget] = useState<{ date?: string; remakeOf?: string; format?: 'story' | 'photo' } | null>(startAt.day ? { date: startAt.day, format: startAt.format } : null);
  const [day, setDay] = useState(startAt.day); // from a tapped reminder: looked up once the posts are read
  const [firstPost, setFirstPost] = useState<string | undefined>();
  const [head, setHead] = useState<{ title: string; back: () => void } | null>(null);
  const [cameFrom, setCameFrom] = useState<Tab | null>(null); // Remake this opens Create from Numbers or Log
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const settings = useLiveQuery(getSettings, []);
  // Whether settings were ever saved on this device (or synced to it): a brand-new setup has none.
  const storedSettings = useLiveQuery(async () => !!(await db.settings.get('main')), [], undefined);
  const waiting = useComments().data?.totals.waiting ?? 0;
  const posts = useLiveQuery(() => db.posts.toArray(), []);
  const drafts = useLiveQuery(allDrafts, []);

  // Background sync between devices once signed in (does nothing until login is set up).
  useEffect(() => startSync(), []);
  useEffect(() => watchSystemTheme(), []);

  // Opened by Share → Socia: turn what was shared into an idea, and say so.
  const [shareNote, setShareNote] = useState<string | null>(null);
  useEffect(() => {
    if (!wasShared()) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('shared');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {
      /* the address bar keeps ?shared=1; harmless */
    }
    void takeShared().then((msg) => msg && setShareNote(msg));
  }, []);

  // Settings saved before 27 Dec 2026 were a full copy: keep only what you changed, once (oldSettings.ts).
  useEffect(() => {
    if (settings && (settings.settingsVersion ?? 1) < SETTINGS_VERSION) void updateOldSettings(settings);
  }, [settings]);

  // Bring in the morning pull's numbers once per launch, and again on sign-in (quietly; Settings shows errors).
  useEffect(() => {
    if (canCallServer()) {
      syncStats().catch(() => {});
      void loadComments();
      void loadThumbs();
      void loadDrafts();
    }
    // Comments refresh by themselves every 30 minutes while the app is open, and when it comes back
    // to the screen after that long; never on every open or tab tap (the list is kept on the device).
    const tick = window.setInterval(() => void loadComments(), REFRESH_MS);
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      void loadComments();
      void loadDrafts();
    };
    document.addEventListener('visibilitychange', back);
    const off = onSession((s) => {
      if (s) {
        syncStats().catch(() => {});
        void loadComments();
        void loadThumbs();
        void loadDrafts();
      }
    });
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', back);
      off();
    };
  }, []);

  const auth = useAuth();

  // A reel draft: opened from Plan, or from a link. The link waits until you are signed in.
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftDay, setDraftDay] = useState<string | null>(null);
  const closeDraft = () => {
    setDraftId(null);
    setDraftDay(null);
  };
  const [link, setLink] = useState(openedWith);
  useEffect(() => {
    const look = () => setLink((l) => draftInUrl() ?? l);
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, []);
  const signedIn = !supabase || !!auth.session;

  /** Every way to another tab: Create starts clean unless something opens a day or a remake in it. */
  function goTo(next: Tab, open: typeof target = null, from: Tab | null = null) {
    setTarget(open);
    setCameFrom(from);
    setFirstPost(undefined);
    setTab(next);
  }
  // The phone's Back button: what is on top closes first, then the tab, and only on Plan it leaves Socia.
  useBack(signedIn && tab !== 'plan', () => goTo('plan'));
  useBack(!!cameFrom, () => goTo(cameFrom!));
  useBack(!!draftId, closeDraft);
  useBack(settingsOpen, () => setSettingsOpen(false));
  useBack(askOpen, () => setAskOpen(false));
  useEffect(() => {
    if (!link || !signedIn) return;
    setLink(null);
    void (async () => {
      const draft = await draftFromLink(link);
      if (!draft) return toast('That draft link is not complete. Ask Claude for a new one.', 'warn', 5000);
      const how = await takeDraft(draft);
      setSettingsOpen(false);
      setDraftId(draft.id);
      toast(how === 'new' ? 'Draft added to Socia' : 'You have this draft already, with your changes');
    })();
  }, [link, signedIn]);

  // A reminder about a day whose post is written opens that post, on Plan.
  if (day && posts && settings && signedIn) {
    setDay(undefined);
    const post = postToOpen(posts, readWorks(todayIST()), settings, day, startAt.format === 'photo' ? 'image' : 'reel');
    if (post) {
      setFirstPost(post.id);
      setTab('plan');
    }
  }

  // Signed out: only the sign-in screen. Your plan, voice notes and numbers stay hidden.
  if (supabase && !auth.session) {
    if (!auth.ready) return <div className="p-6 text-muted">Loading…</div>;
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <Logo size={40} />
            <div>
              <h1 className="m-0 font-display text-2xl font-semibold">Socia</h1>
              <p className="m-0 text-xs text-muted">Instagram manager · JP Labs</p>
            </div>
          </div>
          <AccountCard />
        </div>
      </div>
    );
  }

  if (!settings || !posts || storedSettings === undefined) return <div className="p-6 text-muted">Loading…</div>;

  // First run (nothing saved yet), or "Run setup again" from Settings.
  if (settings.onboarded === false || (!storedSettings && settings.onboarded !== true)) {
    return (
      <>
        <Welcome settings={settings} onDone={() => setTab('plan')} />
        <Toasts />
      </>
    );
  }

  const back = settingsOpen ? null : draftId ? { title: draftDay ? shortLabel(draftDay) : 'Reel draft', back: closeDraft } : tab === 'plan' ? head : null;
  const title = back ? back.title : settingsOpen ? 'Settings' : TABS.find((t) => t.id === tab)!.label;

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-10 bg-ground/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-xl flex items-center gap-3 px-4 py-3">
          {back ? (
            <button type="button" aria-label="Back" onClick={back.back} className="w-11 h-11 -ml-2 -my-1.5 rounded-xl flex items-center justify-center text-ink cursor-pointer">
              <ArrowLeft size={22} aria-hidden="true" />
            </button>
          ) : (
            <Logo size={32} />
          )}
          <h1 className="m-0 flex-1 min-w-0 truncate font-display text-xl font-semibold leading-tight">{title}</h1>
          <button
            type="button"
            aria-label="Ask Jamzy"
            onClick={() => setAskOpen(true)}
            className="w-11 h-11 rounded-xl flex items-center justify-center text-accent hover:bg-accent-ground"
          >
            <Sparkles size={20} aria-hidden="true" />
          </button>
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
        {shareNote && (
          <div role="status" className="mb-3 rounded-xl border border-good-line bg-good-ground p-3 text-sm flex items-start gap-2">
            <span className="flex-1">{shareNote}</span>
            <button type="button" className="text-xs text-muted min-h-6" onClick={() => setShareNote(null)}>
              Close
            </button>
          </div>
        )}
        {settingsOpen ? (
          <SettingsSheet settings={settings} onClose={() => setSettingsOpen(false)} />
        ) : draftId ? (
          <Suspense fallback={<p className="m-0 text-sm text-muted">Opening the draft…</p>}>
            <DraftEditor key={draftId} id={draftId} handle={(settings.pageName ?? '').replace(/^@/, '')} posts={posts} settings={settings} onDay={setDraftDay} onClose={closeDraft} />
          </Suspense>
        ) : tab === 'plan' ? (
          <PlanTab
            onDraft={setDraftId}
            onHead={(h) => {
              setHead(h);
              if (h) setFirstPost(undefined); // open now: it does not open a second time
            }}
            first={firstPost}
            settings={settings}
            posts={posts}
            onCreate={(date, format) => goTo('create', { date, format })}
            onComments={() => goTo('comments')}
            onNumbers={() => goTo('numbers')}
          />
        ) : tab === 'create' ? (
          drafts && <CreateTab settings={settings} posts={posts} drafts={drafts} target={target} onSaved={(id) => {
              goTo('plan');
              setFirstPost(id);
            }} />
        ) : tab === 'comments' ? (
          <CommentsTab settings={settings} />
        ) : tab === 'numbers' ? (
          <NumbersTab
            posts={posts}
            settings={settings}
            onRemake={(remakeOf) => goTo('create', { remakeOf }, 'numbers')}
          />
        ) : (
          <LogTab
            settings={settings}
            posts={posts}
            onRemake={(remakeOf) => goTo('create', { remakeOf }, 'log')}
          />
        )}
      </main>

      <Toasts />
      {askOpen && <AskSheet posts={posts} settings={settings} onClose={() => setAskOpen(false)} />}
      <nav aria-label="Socia" className="fixed bottom-0 inset-x-0 border-t border-line bg-nav">
        <div className="mx-auto max-w-xl grid grid-cols-5 px-1.5 pt-1.5 pb-[max(14px,env(safe-area-inset-bottom))]">
          {TABS.map(({ id, label, Icon }) => {
            const active = !settingsOpen && !draftId && tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setSettingsOpen(false);
                  if (draftId) closeDraft();
                  if (id !== tab) goTo(id);
                  else back?.back(); // the tab you are on: back to its start
                }}
                className={`flex flex-col items-center justify-center gap-1 min-h-13 text-[11px] ${active ? 'text-socia font-semibold' : 'text-muted'}`}
              >
                <span className="relative">
                  <Icon size={22} aria-hidden="true" />
                  {id === 'comments' && waiting > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-accent text-ground text-[10px] font-bold leading-4 text-center">
                      {waiting > 99 ? '99+' : waiting}
                    </span>
                  )}
                </span>
                {label}
                {id === 'comments' && waiting > 0 && <span className="sr-only">, {waiting} waiting</span>}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
