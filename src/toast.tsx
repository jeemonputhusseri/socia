import { useSyncExternalStore } from 'react';
import { CircleCheck, TriangleAlert } from 'lucide-react';

/** Short confirmations ("Reply posted") shown above the tab bar for a couple of seconds. */
interface Toast {
  id: number;
  text: string;
  tone: 'good' | 'warn';
}

let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string, tone: Toast['tone'] = 'good', ms = 2400): void {
  const t = { id: ++seq, text, tone };
  toasts = [...toasts.slice(-2), t];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    emit();
  }, ms);
}

export function Toasts() {
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => toasts,
  );
  return (
    <div className="fixed inset-x-0 bottom-24 z-40 flex flex-col items-center gap-2 px-4 pointer-events-none" role="status" aria-live="polite">
      {list.map((t) => (
        <div
          key={t.id}
          className={`toast-in max-w-sm rounded-full border px-4 py-2 text-sm shadow-lg flex items-center gap-2 ${
            t.tone === 'good' ? 'bg-card border-good-line text-ink' : 'bg-card border-warn-line text-ink'
          }`}
        >
          {t.tone === 'good' ? <CircleCheck size={16} className="text-good shrink-0" aria-hidden="true" /> : <TriangleAlert size={16} className="text-warn shrink-0" aria-hidden="true" />}
          {t.text}
        </div>
      ))}
    </div>
  );
}
