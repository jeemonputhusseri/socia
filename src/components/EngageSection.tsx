import { useState } from 'react';
import { Copy, ExternalLink, Sparkles } from 'lucide-react';
import type { Settings } from '../settings';
import { Button, Card, CardHeader } from '../ui';
import { daysBetween, todayIST } from '../dates';
import { draftEngageComment } from '../comments';

const DONE_KEY = 'socia.engageDone';

/** Today's 5 pages, rotating through the list so each gets a turn. Pure. */
export function pagesForToday(pages: string[], today: string, n = 5): string[] {
  const clean = pages.map((p) => p.replace(/^@/, '').trim()).filter(Boolean);
  if (clean.length <= n) return clean;
  const start = (Math.abs(daysBetween('2026-01-01', today)) * n) % clean.length;
  return Array.from({ length: n }, (_, i) => clean[(start + i) % clean.length]);
}

function doneToday(today: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) ?? 'null') as { day: string; pages: string[] } | null;
    return v?.day === today ? v.pages : [];
  } catch {
    return [];
  }
}

/**
 * Comment on bigger pages in your niche, 5 a day: a warm, specific comment puts your page in front
 * of their audience. Instagram doesn't let Socia read other accounts' posts, so you can paste their
 * caption for a specific comment; you post it yourself.
 */
export function EngageSection({ settings }: { settings: Settings }) {
  const today = todayIST();
  const pages = pagesForToday(settings.engagePages ?? [], today);
  const [done, setDone] = useState<string[]>(() => doneToday(today));
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState<string | null>(null);

  const mark = (page: string, on: boolean) => {
    const next = on ? [...new Set([...done, page])] : done.filter((p) => p !== page);
    setDone(next);
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify({ day: today, pages: next }));
    } catch {
      /* only this device's tick is lost */
    }
  };

  async function draft(page: string) {
    setBusy(page);
    setErrors((e) => ({ ...e, [page]: '' }));
    try {
      const c = await draftEngageComment(page, captions[page] ?? '', settings.voice);
      setDrafts((d) => ({ ...d, [page]: c }));
    } catch (e) {
      setErrors((x) => ({ ...x, [page]: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  }

  async function copy(page: string) {
    const text = (drafts[page] ?? '').trim();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* the text is still visible to copy by hand */
    }
    setCopied(page);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <>
      <div className="mt-2 px-1">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Grow · comment on bigger pages</div>
        <p className="m-0 text-xs text-muted">
          5 a day, around their posting time. A warm, specific comment puts your page in front of their audience. Never promote your page.
        </p>
      </div>
      <Card>
        {!pages.length ? (
          <p className="m-0 text-sm text-ink-soft">
            Add 10 to 20 bigger pages in your niche (good-morning, quote and gentle wellness pages) under Settings → Plan and posts. Socia picks 5 of them each day.
          </p>
        ) : (
          <>
            <CardHeader title={`Today's pages · ${done.filter((p) => pages.includes(p)).length} of ${pages.length} done`} />
            {pages.map((page) => (
              <div key={page} className={`rounded-xl border border-line p-3 flex flex-col gap-2 ${done.includes(page) ? 'opacity-60' : ''}`}>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 flex-1 min-w-0 text-sm font-medium">
                    <input type="checkbox" checked={done.includes(page)} onChange={(e) => mark(page, e.target.checked)} />
                    <span className="truncate">@{page}</span>
                  </label>
                  <a
                    href={`https://www.instagram.com/${page}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl text-xs font-medium border border-line-strong text-ink"
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    Open
                  </a>
                </div>
                <label className="sr-only" htmlFor={`cap-${page}`}>
                  Their latest caption
                </label>
                <textarea
                  id={`cap-${page}`}
                  rows={2}
                  placeholder="Optional: paste their latest caption for a specific comment"
                  value={captions[page] ?? ''}
                  onChange={(e) => setCaptions({ ...captions, [page]: e.target.value })}
                  className="w-full rounded-xl border border-line bg-ground p-2.5 text-[13px]"
                />
                {drafts[page] && (
                  <textarea
                    aria-label={`Comment for @${page}`}
                    rows={2}
                    value={drafts[page]}
                    onChange={(e) => setDrafts({ ...drafts, [page]: e.target.value })}
                    className="w-full rounded-xl border border-accent-line bg-accent-ground p-2.5 text-[13px]"
                  />
                )}
                {errors[page] && <p className="m-0 text-xs text-bad">{errors[page]}</p>}
                <div className="flex gap-2">
                  <Button className="flex-1 min-h-9 text-xs" disabled={busy !== null} onClick={() => void draft(page)}>
                    <Sparkles size={14} aria-hidden="true" />
                    {busy === page ? 'Drafting…' : drafts[page] ? 'Draft again' : 'Draft comment'}
                  </Button>
                  {drafts[page] && (
                    <Button variant="primary" className="flex-1 min-h-9 text-xs" onClick={() => void copy(page)}>
                      <Copy size={14} aria-hidden="true" />
                      {copied === page ? 'Copied' : 'Copy'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
      </Card>
    </>
  );
}
