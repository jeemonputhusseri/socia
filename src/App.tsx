import { useEffect, useState } from 'react';
import { canCallServer } from './api';
import { syncStats } from './stats';
import { startSync } from './sync';
import { watchSystemTheme } from './theme';
import { onSession, supabase, useAuth } from './supabase';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarDays, ChartColumn, ListOrdered, MessageCircle, PenLine, Settings as Gear, Sparkles } from 'lucide-react';
import { db, getSettings, saveSettings } from './db';
import { PlanTab } from './tabs/PlanTab';
import { CreateTab } from './tabs/CreateTab';
import { NumbersTab } from './tabs/NumbersTab';
import { LogTab } from './tabs/LogTab';
import { CommentsTab } from './tabs/CommentsTab';
import { loadComments, REFRESH_MS, useComments } from './comments';
import { AccountCard, SettingsSheet } from './SettingsSheet';
import { takeShared, wasShared } from './share';
import { loadThumbs } from './thumbs';
import { Toasts } from './toast';
import { Welcome } from './components/Welcome';
import { Logo } from './components/Logo';
import { AskSheet } from './components/AskSheet';
import { famousQuoteIdeas, RETIRED_QUOTES, SEARCH_WORDS, TOP_ENGAGE_PAGES } from './quoteBank';
import { mergeIdeas } from './ideas';
import { viralThemeIdeas } from './viralBank';
import { myIdeas } from './myIdeas';
import { CAPTION_BODY, FOLLOW_LINE, OLD_FOLLOW_LINES, MORE_REMAKES, OLD_CAPTION_BODY, OLD_PROMPT_COLOUR, OLD_PROMPT_LIGHT, OLD_PROMPT_TEXT_SPACE, PROMPT_COLOUR, PROMPT_LIGHT, PROMPT_TEXT_SPACE } from './settings';
import { OLD_SCENE_KEYS, SCENE_BANK } from './scenes';
import { absorbLists } from './itemStore';

type Tab = 'plan' | 'create' | 'comments' | 'numbers' | 'log';

const TABS: { id: Tab; label: string; Icon: typeof CalendarDays }[] = [
  { id: 'plan', label: 'Plan', Icon: CalendarDays },
  { id: 'create', label: 'Create', Icon: PenLine },
  { id: 'comments', label: 'Comments', Icon: MessageCircle },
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
    if (t === 'check') return 'create'; // Check now lives at the bottom of Create
    return TABS.some((x) => x.id === t) ? (t as Tab) : 'plan';
  } catch {
    return 'plan';
  }
}

export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromUrl);
  const [target, setTarget] = useState<{ date?: string; remakeOf?: string; format?: 'story' } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const settings = useLiveQuery(getSettings, []);
  // Whether settings were ever saved on this device (or synced to it): a brand-new setup has none.
  const storedSettings = useLiveQuery(async () => !!(await db.settings.get('main')), [], undefined);
  const waiting = useComments().data?.totals.waiting ?? 0;
  const posts = useLiveQuery(() => db.posts.toArray(), []);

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

  // One-time updates for older saved settings. 2: Send becomes the default ask.
  // 3: the three-line sign-off becomes one line (only if it was never edited).
  // 4: the video template stops saying "golden sunlight", so the light can rotate.
  // 5: the Thursday image goes from every other week to every week (15 Dec 2026).
  // 6: more search words to rotate, the 5 pages to comment on daily, and the famous-quotes pack.
  // 7: famous quotes with hard or old words leave the idea bank (simple English), unless used.
  // 8: 200 ideas on themes that keep going viral, each with a video idea and hashtags to try.
  // 9: two happy Friday lines picked in chat (17 Dec).
  // 10: 17 more happy, fun lines for every posting day (17 Dec).
  // 11: the caption's second paragraph carries on the quote's thought (19 Dec).
  // 12: the deep study (19 Dec): richer colour in the video prompt, and the new scene bank (fewer
  //     cups and windows, more sky) unless the bank was edited.
  // 13: a To do list on Plan, with the study's profile jobs and the open housekeeping (19 Dec).
  // 14: Claude writes now: the Anthropic key job in place of Google billing (19 Dec).
  // 15: the profile name job copies "Life is Beautiful | Good Morning & Life Quotes ☀️" (19 Dec).
  // 16: the bio job's first line has no time in it (19 Dec).
  // 17: good morning AND life quotes: the bio job and the follow line say both (19 Dec).
  // 18: the Facebook-login token job, so Engage can read other pages' posts (20 Dec).
  // 19: a reminder to renew that token before it runs out in February (20 Dec).
  useEffect(() => {
    const v = settings?.settingsVersion ?? 1;
    if (!settings || v >= 19) return;
    const next = { ...settings, settingsVersion: 19 };
    // Ideas have their own rows: collect the packs here and add only what this device doesn't have.
    let ideas = next.ideas ?? [];
    if (next.followLine && OLD_FOLLOW_LINES.includes(next.followLine.trim())) next.followLine = FOLLOW_LINE;
    next.promptTemplate = next.promptTemplate
      .replace('Soft golden sunlight {light detail}.', OLD_PROMPT_LIGHT)
      .replace(OLD_PROMPT_LIGHT, PROMPT_LIGHT)
      .replace(OLD_PROMPT_COLOUR, PROMPT_COLOUR)
      .replace(OLD_PROMPT_TEXT_SPACE, PROMPT_TEXT_SPACE);
    if (v < 12 && (next.sceneBank ?? []).every((s) => OLD_SCENE_KEYS.includes(s.key))) next.sceneBank = SCENE_BANK;
    if (v < 12) {
      const have = new Set((next.remakeBank ?? []).map((r) => r.line.trim().toLowerCase()));
      next.remakeBank = [...(next.remakeBank ?? []), ...MORE_REMAKES.filter((r) => !have.has(r.line.toLowerCase()))];
    }
    if (v < 2 && next.askMode === 'alternate') next.askMode = 'send';
    if (v < 6) {
      next.searchWords = [...new Set([...next.searchWords, ...SEARCH_WORDS])];
      next.engagePages = [...new Set([...TOP_ENGAGE_PAGES, ...(next.engagePages ?? [])])];
      ideas = mergeIdeas(ideas, famousQuoteIdeas());
    }
    if (v < 7) {
      const at = new Date().toISOString();
      // Dated just after the pack, not now, so a new device never overrules what another did with one since.
      const after = (iso: string) => new Date(Date.parse(iso) + 1).toISOString();
      ideas = ideas.map((i) => (RETIRED_QUOTES.includes(i.id) && !i.usedAt && !i.deletedAt ? { ...i, deletedAt: at, updatedAt: after(i.updatedAt) } : i));
    }
    if (v < 8) ideas = mergeIdeas(ideas, viralThemeIdeas());
    if (v < 10) ideas = mergeIdeas(ideas, myIdeas());
    next.captionTemplate = next.captionTemplate.replace(OLD_CAPTION_BODY, CAPTION_BODY);
    if (v < 5 && next.imageThursday.everyWeeks === 2) next.imageThursday = { ...next.imageThursday, everyWeeks: 1 };
    if (next.signOff.length === 3 && next.signOff[2].startsWith('©') && next.signOff[1] === '@life.is.beautiful_._') next.signOff = [next.signOff[0]];
    void absorbLists({ ideas }).then(() => saveSettings(next, true));
  }, [settings]);

  // Bring in the morning pull's numbers once per launch, and again on sign-in (quietly; Settings shows errors).
  useEffect(() => {
    if (canCallServer()) {
      syncStats().catch(() => {});
      void loadComments();
      void loadThumbs();
    }
    // Comments refresh by themselves every 30 minutes while the app is open, and when it comes back
    // to the screen after that long; never on every open or tab tap (the list is kept on the device).
    const tick = window.setInterval(() => void loadComments(), REFRESH_MS);
    const back = () => document.visibilityState === 'visible' && void loadComments();
    document.addEventListener('visibilitychange', back);
    const off = onSession((s) => {
      if (s) {
        syncStats().catch(() => {});
        void loadComments();
        void loadThumbs();
      }
    });
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', back);
      off();
    };
  }, []);

  const auth = useAuth();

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

  const title = settingsOpen ? 'Settings' : TABS.find((t) => t.id === tab)!.label;

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-10 bg-ground/95 backdrop-blur border-b border-line">
        <div className="mx-auto max-w-xl flex items-center gap-3 px-4 py-3">
          <Logo size={32} />
          {/* Which page this is, then where you are in it. */}
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-accent truncate">
              {settings.pageName ? `@${settings.pageName.replace(/^@/, '')}` : 'Socia · Instagram manager'}
            </div>
            {/* On a phone just "Socia"; the tab name always shows in full. */}
            <h1 className="m-0 flex items-baseline gap-1.5 min-w-0 leading-tight">
              <span className="min-w-0 truncate font-display text-base text-muted font-medium">
                Socia<span className="hidden sm:inline"> Instagram manager</span> ·
              </span>
              <span className="shrink-0 font-display text-base font-semibold">{title}</span>
            </h1>
          </div>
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
            settings={settings}
            posts={posts}
            onRemake={(remakeOf) => {
              setTarget({ remakeOf });
              setTab('create');
            }}
          />
        )}
      </main>

      <Toasts />
      {askOpen && <AskSheet posts={posts} settings={settings} onClose={() => setAskOpen(false)} />}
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
