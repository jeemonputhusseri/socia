import { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, X } from 'lucide-react';
import type { Post } from '../db';
import type { Settings } from '../settings';
import { Button } from '../ui';
import { apiFetch, canCallServer, serverError } from '../api';
import { useComments } from '../comments';
import { syncStats } from '../stats';
import { todayIST } from '../dates';
import { askContext } from '../askContext';
import { useKept } from '../kept';

interface Turn {
  q: string;
  a: string;
  followUps?: string[];
}

const KEY = 'socia.ask';
const STARTERS = ['How did this week go?', 'Why did my best reel do well?', 'What should I post next?', 'Am I on track for my targets?', 'Which comments need me?'];

function saved(): Turn[] {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Turn[]).slice(-10);
  } catch {
    return [];
  }
}

/**
 * Ask Jamzy: questions about your page, answered from your own posts, numbers and plan. The
 * conversation is kept on this device; Jamzy answers only and never changes anything.
 */
export function AskSheet({ posts, settings, onClose }: { posts: Post[]; settings: Settings; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>(saved);
  const [q, setQ] = useKept('ask', '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const comments = useComments().data;
  const [account, setAccount] = useState<{ day: string; followers: number | null }[]>([]);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (canCallServer()) syncStats().then((s) => setAccount(s.account ?? [])).catch(() => {});
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    try {
      localStorage.setItem(KEY, JSON.stringify(turns.slice(-10)));
    } catch {
      /* not kept */
    }
  }, [turns, busy]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    setQ('');
    setError('');
    setBusy(true);
    try {
      const context = askContext(posts, settings, todayIST(), { comments, account });
      const res = await apiFetch('/api/ask', {
        method: 'POST',
        body: JSON.stringify({ question: text, context, history: turns.slice(-3).map(({ q: qq, a }) => ({ q: qq.slice(0, 600), a: a.slice(0, 2000) })) }),
      });
      const body = await res.json().catch(() => ({ error: serverError(res.status) }));
      if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
      setTurns((t) => [...t, { q: text, a: body.answer, followUps: body.followUps }]);
    } catch (e) {
      setError((e as Error).message);
      setQ(text);
    } finally {
      setBusy(false);
    }
  }

  const last = turns[turns.length - 1];
  const chips = last?.followUps?.length ? last.followUps : STARTERS;

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Ask Jamzy">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40 sheet-fade" onClick={onClose} />
      <div className="relative w-full max-w-xl h-[85dvh] rounded-t-3xl bg-ground border-t border-line flex flex-col sheet-up">
        <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-line">
          <span className="w-8 h-8 rounded-lg bg-accent-ground text-accent flex items-center justify-center" aria-hidden="true">
            <Sparkles size={18} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="font-display font-semibold leading-tight">Ask Jamzy</div>
            <div className="text-[11px] text-muted">Answers from your own posts, numbers and plan</div>
          </div>
          {turns.length > 0 && (
            <Button variant="quiet" className="text-xs px-2" onClick={() => setTurns([])}>
              Clear
            </Button>
          )}
          <Button variant="quiet" aria-label="Close" className="px-2" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3" aria-live="polite">
          {!turns.length && !busy && (
            <p className="m-0 text-sm text-ink-soft">
              Ask anything about your page: what worked, what to post, how the week went, where you stand on your targets.
            </p>
          )}
          {turns.map((t, i) => (
            <div key={i} className="flex flex-col gap-2">
              <div className="self-end max-w-[85%] rounded-2xl rounded-br-md bg-accent text-ground px-3 py-2 text-sm">{t.q}</div>
              <div className="self-start max-w-[92%] rounded-2xl rounded-bl-md bg-card border border-line px-3 py-2 text-sm whitespace-pre-line leading-relaxed">{t.a}</div>
            </div>
          ))}
          {busy && <div className="self-start rounded-2xl bg-card border border-line px-3 py-2 text-sm text-muted">Jamzy is thinking…</div>}
          {error && <p className="m-0 text-xs went-wrong">{error}</p>}
          <div ref={end} />
        </div>

        <div className="border-t border-line px-4 pt-2 pb-[max(14px,env(safe-area-inset-bottom))] flex flex-col gap-2">
          <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Suggested questions">
            {chips.map((c) => (
              <button
                key={c}
                type="button"
                disabled={busy}
                onClick={() => void ask(c)}
                className="shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-xs text-ink-soft disabled:opacity-50"
              >
                {c}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(q);
            }}
          >
            <label className="sr-only" htmlFor="ask-q">
              Your question
            </label>
            <input
              id="ask-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ask about your page…"
              maxLength={600}
              className="flex-1 min-w-0 min-h-11 rounded-xl border border-line bg-card px-3 text-sm"
            />
            <Button variant="primary" type="submit" aria-label="Ask" className="px-3" disabled={busy || q.trim().length < 2}>
              <Send size={16} aria-hidden="true" />
            </Button>
          </form>
          {!canCallServer() && <p className="m-0 text-[11px] text-warn">Sign in to ask Jamzy.</p>}
        </div>
      </div>
    </div>
  );
}
