import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { saveSettings } from '../db';
import type { Settings } from '../settings';
import { Card, CardHeader } from '../ui';
import { CopyButton } from '../ui/CopyButton';
import { dueLabel, openTodos, type Todo } from '../todos';

/** Your own jobs outside Socia, soonest first. Tick one off and it moves to "Done". */
export function TodoCard({ settings, today }: { settings: Settings; today: string }) {
  const [adding, setAdding] = useState('');
  const [showDone, setShowDone] = useState(false);
  const list = settings.todos ?? [];
  const open = openTodos(list);
  const done = list.filter((t) => t.doneAt && !t.deletedAt).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  if (!open.length && !done.length) return null;

  const save = (todos: Todo[], extra: Partial<Settings> = {}) => void saveSettings({ ...settings, ...extra, todos });
  const change = (id: string, patch: Partial<Todo>) => list.map((t) => (t.id === id ? { ...t, ...patch } : t));
  const tick = (t: Todo, on: boolean) =>
    // Pinning is also the profile card's first job: tick it there too.
    save(change(t.id, { doneAt: on ? new Date().toISOString() : null }), t.id === 'study-pin' && on ? { profileSetup: { highlight: false, ...settings.profileSetup, pinned: true } } : {});
  const add = () => {
    const text = adding.trim();
    if (!text) return;
    save([...list, { id: `own-${Date.now().toString(36)}`, text }]);
    setAdding('');
  };

  return (
    <Card>
      <CardHeader title="To do" right={<span className="text-xs text-muted">{open.length ? `${open.length} open` : 'All done'}</span>} />
      {open.length > 0 && (
        <ul className="m-0 p-0 list-none flex flex-col gap-2.5">
          {open.map((t) => {
            const due = dueLabel(t.due, today);
            return (
              <li key={t.id} className="flex items-start gap-2 min-w-0">
                <input type="checkbox" className="mt-1 shrink-0" aria-label={`Done: ${t.text}`} checked={false} onChange={() => tick(t, true)} />
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <span className="text-sm break-words">
                    {t.text}
                    {due && <span className={`ml-1.5 text-xs ${due.late ? 'text-warn font-semibold' : 'text-muted'}`}>· {due.text}</span>}
                  </span>
                  {t.detail && <span className="text-xs text-muted break-words">{t.detail}</span>}
                  {t.copy && (
                    <div className="flex items-start gap-2 rounded-lg border border-line bg-raised px-2.5 py-2">
                      <span className="flex-1 min-w-0 whitespace-pre-line break-words text-[13px]">{t.copy}</span>
                      <CopyButton text={t.copy} />
                    </div>
                  )}
                </div>
                {t.id.startsWith('own-') && (
                  <button type="button" aria-label={`Remove: ${t.text}`} className="shrink-0 p-1 text-muted" onClick={() => save(change(t.id, { deletedAt: new Date().toISOString() }))}>
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label htmlFor="todo-add" className="sr-only">
          Add a job
        </label>
        <input
          id="todo-add"
          value={adding}
          placeholder="Add a job"
          onChange={(e) => setAdding(e.target.value)}
          className="flex-1 min-w-0 min-h-10 rounded-xl border border-line bg-ground px-3 text-sm"
        />
        <button type="submit" aria-label="Add" disabled={!adding.trim()} className="shrink-0 min-h-10 min-w-10 rounded-xl border border-line flex items-center justify-center disabled:opacity-40">
          <Plus size={16} aria-hidden="true" />
        </button>
      </form>
      {done.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <button type="button" className="self-start min-h-8 text-xs text-muted" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {showDone ? 'Hide done' : `Done (${done.length})`}
          </button>
          {showDone &&
            done.map((t) => (
              <label key={t.id} className="flex items-start gap-2 text-sm text-muted">
                <input type="checkbox" className="mt-1 shrink-0" checked onChange={() => tick(t, false)} />
                <span className="min-w-0 flex-1 break-words line-through">{t.text}</span>
              </label>
            ))}
        </div>
      )}
    </Card>
  );
}
