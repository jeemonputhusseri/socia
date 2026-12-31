import { useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, ImagePlus, Sparkles, X } from 'lucide-react';
import type { Settings } from '../settings';
import { Button, Card, CardHeader } from '../ui';
import { daysBetween, todayIST } from '../dates';
import { draftEngageComment, type OtherPost } from '../comments';
import { shrinkImage } from '../ideas';
import { useKept } from '../kept';

const DONE_KEY = 'socia.engageDone';
const DRAFTS_KEY = 'socia.engageDrafts';
/** "1" once Socia has read another page's post itself, so later days draft without a tap. */
const READS_KEY = 'socia.engageReads';
const AUTO_KEY = 'socia.engageAuto';

interface Today {
  drafts: Record<string, string[]>;
  posts: Record<string, OtherPost>;
  notes: Record<string, string>;
}

/** Today's drafted options and the posts they're for, kept on this device for the day. */
function savedToday(today: string): Today {
  try {
    const v = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? 'null') as ({ day: string } & Partial<Today>) | null;
    if (v?.day === today) return { drafts: v.drafts ?? {}, posts: v.posts ?? {}, notes: v.notes ?? {} };
  } catch {
    /* start fresh */
  }
  return { drafts: {}, posts: {}, notes: {} };
}

const stored = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* this device only */
  }
};

/** Pure: how old their post is, in plain words. */
export function postAge(timestamp: string, now = new Date()): string {
  const hours = (now.getTime() - new Date(timestamp).getTime()) / 3_600_000;
  if (!Number.isFinite(hours)) return '';
  if (hours < 1) return 'just now';
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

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
 * of their audience. With a Facebook-login token Socia reads each page's latest post itself
 * (Instagram's Business Discovery); otherwise you add a screenshot or caption. You post it yourself.
 */
export function EngageSection({ settings }: { settings: Settings }) {
  const today = todayIST();
  const pages = pagesForToday(settings.engagePages ?? [], today);
  const [done, setDone] = useState<string[]>(() => doneToday(today));
  const [typed, setTyped] = useKept<{ day?: string; captions?: Record<string, string> }>('pages', {});
  const captions = (typed.day === today && typed.captions) || {};
  const setCaptions = (next: Record<string, string>) => setTyped({ day: today, captions: next });
  const [saved, setSaved] = useState<Today>(() => savedToday(today));
  const { drafts, posts, notes } = saved;
  const [shots, setShots] = useState<Record<string, string>>({});
  const [reads, setReads] = useState(() => stored(READS_KEY) === '1');
  const keep = (fn: (t: Today) => Today) =>
    setSaved((t) => {
      const next = fn(t);
      store(DRAFTS_KEY, JSON.stringify({ day: today, ...next }));
      return next;
    });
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

  async function draftOne(page: string) {
    setErrors((e) => ({ ...e, [page]: '' }));
    try {
      const r = await draftEngageComment(page, captions[page] ?? '', settings.voice, shots[page]);
      keep((t) => {
        const { [page]: _p, ...otherPosts } = t.posts;
        const { [page]: _n, ...otherNotes } = t.notes;
        return {
          drafts: { ...t.drafts, [page]: r.options },
          posts: r.post ? { ...otherPosts, [page]: r.post } : otherPosts,
          notes: r.note ? { ...otherNotes, [page]: r.note } : otherNotes,
        };
      });
      if (r.post && !reads) {
        setReads(true);
        store(READS_KEY, '1');
      }
    } catch (e) {
      setErrors((x) => ({ ...x, [page]: (e as Error).message }));
    }
  }

  async function draft(page: string) {
    setBusy(page);
    await draftOne(page);
    setBusy(null);
  }

  /** Options for every page not done yet, one after another. */
  async function draftAll(onlyNew = false) {
    for (const page of pages.filter((p) => !done.includes(p) && !(onlyNew && drafts[p]?.length))) {
      setBusy(page);
      await draftOne(page);
    }
    setBusy(null);
  }

  // Once reading works, today's pages are drafted when the section opens, once a day.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !reads || !pages.length || stored(AUTO_KEY) === today) return;
    if (pages.every((p) => done.includes(p) || drafts[p]?.length)) return;
    started.current = true;
    store(AUTO_KEY, today);
    void draftAll(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reads, today]);

  async function addShot(page: string, file: File | undefined) {
    if (!file) return;
    try {
      const url = await shrinkImage(file, 1080, 0.8);
      setShots((x) => ({ ...x, [page]: url }));
    } catch {
      setErrors((x) => ({ ...x, [page]: "That picture couldn't be read. Try a screenshot." }));
    }
  }

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text.trim());
    } catch {
      /* the text is still visible to copy by hand */
    }
    setCopied(key);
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
            Add 10 to 20 bigger pages in your niche (good-morning, quote and gentle wellness pages) under Settings → Captions and ideas. Socia picks 5 of them each day.
          </p>
        ) : (
          <>
            <CardHeader title={`Today's pages · ${done.filter((p) => pages.includes(p)).length} of ${pages.length} done`} />
            <p className="m-0 text-xs text-muted">
              {reads
                ? "Socia reads each page's latest post and drafts 3 comments for it. Open the post, paste the one you like and post it yourself."
                : 'Socia tries to read each page\'s latest post (this needs a Facebook-login token). If it can\'t, screenshot their latest post or copy its caption, add it here, and Socia drafts 3 comments that fit it.'}
            </p>
            <Button variant="primary" disabled={busy !== null} onClick={() => void draftAll()}>
              <Sparkles size={16} aria-hidden="true" />
              {busy ? `Drafting for @${busy}…` : 'Draft comments for all pages'}
            </Button>
            {pages.map((page) => (
              <div key={page} className={`rounded-xl border border-line p-3 flex flex-col gap-2 ${done.includes(page) ? 'opacity-60' : ''}`}>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 flex-1 min-w-0 text-sm font-medium">
                    <input type="checkbox" checked={done.includes(page)} onChange={(e) => mark(page, e.target.checked)} />
                    <span className="truncate">@{page}</span>
                  </label>
                  <a
                    href={posts[page]?.permalink ?? `https://www.instagram.com/${page}/`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-xl text-xs font-medium border border-line-strong text-ink"
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    {posts[page]?.permalink ? 'Open post' : 'Open'}
                  </a>
                </div>
                {posts[page] && (
                  <div className="text-xs text-ink-soft">
                    <span className="text-muted">Their latest post · {postAge(posts[page].timestamp)}</span>
                    {posts[page].caption && <p className="m-0 mt-0.5 line-clamp-2">{posts[page].caption}</p>}
                  </div>
                )}
                {notes[page] && <p className="m-0 text-xs text-muted">{notes[page]}</p>}
                {!posts[page] && (
                <>
                <label className="sr-only" htmlFor={`cap-${page}`}>
                  Their latest caption
                </label>
                <textarea
                  id={`cap-${page}`}
                  rows={2}
                  placeholder="Or paste their latest caption"
                  value={captions[page] ?? ''}
                  onChange={(e) => setCaptions({ ...captions, [page]: e.target.value })}
                  className="w-full rounded-xl border border-line bg-ground p-2.5 text-[13px]"
                />
                <label className="inline-flex items-center gap-2 text-xs text-ink-soft cursor-pointer">
                  <ImagePlus size={14} aria-hidden="true" />
                  {shots[page] ? 'Screenshot added' : 'Add a screenshot of their latest post'}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => void addShot(page, e.target.files?.[0])} />
                  {shots[page] && (
                    <button type="button" aria-label="Remove screenshot" className="text-muted" onClick={(e) => { e.preventDefault(); setShots((x) => { const { [page]: _, ...rest } = x; return rest; }); }}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </label>
                </>
                )}
                {(drafts[page] ?? []).map((option, i) => (
                  <div key={i} className="flex items-start gap-2 rounded-xl border border-accent-line bg-accent-ground p-2.5">
                    <span className="flex-1 text-[13px]">{option}</span>
                    <Button variant="quiet" className="min-h-8 px-2 text-xs shrink-0" onClick={() => void copy(`${page}-${i}`, option)}>
                      <Copy size={14} aria-hidden="true" />
                      {copied === `${page}-${i}` ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                ))}
                {errors[page] && <p className="m-0 text-xs text-bad">{errors[page]}</p>}
                <Button className="min-h-9 text-xs" disabled={busy !== null} onClick={() => void draft(page)}>
                  <Sparkles size={14} aria-hidden="true" />
                  {busy === page ? 'Drafting…' : drafts[page]?.length ? 'Draft 3 more' : 'Draft 3 comments'}
                </Button>
              </div>
            ))}
          </>
        )}
      </Card>
    </>
  );
}
