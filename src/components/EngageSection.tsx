import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Copy, ExternalLink, ImagePlus, Sparkles, X } from 'lucide-react';
import type { Settings } from '../settings';
import { Button } from '../ui';
import { cardTones } from '../ui/Card';
import { daysBetween, todayIST } from '../dates';
import { draftEngageComment, type OtherPost } from '../comments';
import { shrinkImage } from '../ideas';
import { useKept } from '../kept';
import { replyIsForeign, replyKey, useEnglish, useSettled } from '../english';
import { learn } from '../learned';
import { InEnglish } from './InEnglish';

const DONE_KEY = 'socia.engageDone';
const DRAFTS_KEY = 'socia.engageDrafts';
/** "1" once Socia has read another page's post itself, so later days draft without a tap. */
const READS_KEY = 'socia.engageReads';
const AUTO_KEY = 'socia.engageAuto';

interface Today {
  drafts: Record<string, string[]>;
  posts: Record<string, OtherPost>;
  notes: Record<string, string>;
  /** The suggestions before you changed any words, and what they say in English. */
  asked: Record<string, { options: string[]; english?: Record<string, string>; captionEnglish?: string }>;
}

/** Today's drafted options and the posts they're for, kept on this device for the day. */
function savedToday(today: string): Today {
  try {
    const v = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? 'null') as ({ day: string } & Partial<Today>) | null;
    if (v?.day === today) return { drafts: v.drafts ?? {}, posts: v.posts ?? {}, notes: v.notes ?? {}, asked: v.asked ?? {} };
  } catch {
    /* start fresh */
  }
  return { drafts: {}, posts: {}, notes: {}, asked: {} };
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
export function EngageSection({ settings, quiet = false }: { settings: Settings; /** Something above it matters more now. */ quiet?: boolean }) {
  const today = todayIST();
  const pages = pagesForToday(settings.engagePages ?? [], today);
  const [done, setDone] = useState<string[]>(() => doneToday(today));
  const [typed, setTyped] = useKept<{ day?: string; captions?: Record<string, string> }>('pages', {});
  const captions = (typed.day === today && typed.captions) || {};
  const setCaptions = (next: Record<string, string>) => setTyped({ day: today, captions: next });
  const [saved, setSaved] = useState<Today>(() => savedToday(today));
  const { drafts, posts, notes, asked } = saved;
  const settled = useSettled(drafts);
  // Comments you changed: what they say now.
  const english = useEnglish(
    pages.flatMap((p) =>
      (settled[p] ?? []).flatMap((o, i) =>
        o !== asked[p]?.options[i] && replyIsForeign(o, !!asked[p]?.captionEnglish || !!asked[p]?.english) ? [{ key: replyKey(p, o), text: o, post: asked[p]?.captionEnglish }] : [],
      ),
    ),
  );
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
  const [picked, setPicked] = useState<string | null>(null); // the page that is open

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
          asked: { ...t.asked, [page]: { options: r.options, english: r.english, captionEnglish: r.captionEnglish } },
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

  const started = useRef(false);
  /** Options for every page not done yet, one after another. */
  async function draftAll(onlyNew = false) {
    started.current = true; // the first post it can read must not start a second round
    for (const page of pages.filter((p) => !done.includes(p) && !(onlyNew && drafts[p]?.length))) {
      setBusy(page);
      await draftOne(page);
    }
    setBusy(null);
  }

  // Once reading works, today's pages are drafted when the section opens, once a day.
  useEffect(() => {
    if (started.current || !reads || !pages.length || stored(AUTO_KEY) === today) return;
    if (pages.every((p) => done.includes(p) || drafts[p]?.length)) return;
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

  const change = (page: string, i: number, text: string) =>
    keep((t) => ({ ...t, drafts: { ...t.drafts, [page]: t.drafts[page].map((o, n) => (n === i ? text : o)) } }));

  async function copy(page: string, i: number, text: string) {
    const key = `${page}-${i}`;
    void learn(`${page}-${today}-${i}`, posts[page]?.caption || captions[page] || '', asked[page]?.options[i], text);
    try {
      await navigator.clipboard.writeText(text.trim());
    } catch {
      /* the text is still visible to copy by hand */
    }
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  }

  const count = done.filter((p) => pages.includes(p)).length;
  const left = pages.filter((p) => !done.includes(p));
  const toWrite = left.filter((p) => !drafts[p]?.length).length;

  if (!pages.length)
    return (
      <section className="flex flex-col gap-1 px-1">
        <h2 className="m-0 font-display text-xl font-semibold">Comment on bigger pages</h2>
        <p className="m-0 text-sm text-ink-soft">
          Add 10 to 20 bigger pages like yours (good morning, quotes, gentle wellness) under Settings → Captions and ideas. Socia picks 5 of them each day.
        </p>
      </section>
    );
  return (
    <section className="flex flex-col gap-3">
      <div className="px-1">
        <h2 className="m-0 font-display text-xl font-semibold">{left.length ? 'Comment on bigger pages' : 'Today’s pages are done'}</h2>
        <p className="m-0 text-[13px] text-muted">
          {count} of {pages.length} done today. {left.length > 0 && 'Be warm, and never promote your page.'}
        </p>
      </div>
      {toWrite > 1 && (
        <Button variant={quiet ? 'ghost' : 'primary'} className="min-h-13 text-base" disabled={busy !== null} onClick={() => void draftAll(true)}>
          <Sparkles size={18} aria-hidden="true" />
          {busy ? `Writing for @${busy}…` : `Write comments for ${toWrite} pages`}
        </Button>
      )}
      <ul className={`m-0 p-0 list-none rounded-2xl border divide-y divide-line ${cardTones.default}`}>
        {pages.map((page) => {
          const open = picked === page;
          const ready = drafts[page]?.length ?? 0;
          const isDone = done.includes(page);
          return (
            <li key={page}>
              <div className="flex items-center">
                <label className="grid place-items-center w-12 min-h-14 shrink-0 cursor-pointer">
                  <input type="checkbox" className="w-5 h-5 accent-accent" aria-label={`Done with @${page}`} checked={isDone} onChange={(e) => { mark(page, e.target.checked); if (e.target.checked && open) setPicked(null); }} />
                </label>
                <button type="button" aria-expanded={open} onClick={() => setPicked(open ? null : page)} className="flex-1 min-w-0 min-h-14 py-2 pr-4 flex items-center gap-2 text-left cursor-pointer">
                  <span className="flex-1 min-w-0">
                    <span className={`block truncate text-[15px] ${isDone ? 'text-muted line-through' : ''}`}>@{page}</span>
                    {!isDone && (
                      <span className={`block text-[13px] ${errors[page] ? 'went-wrong' : 'text-muted'}`}>
                        {busy === page ? 'Writing…' : errors[page] ? 'That did not work' : ready ? `${ready} comments to choose from` : 'Nothing written yet'}
                      </span>
                    )}
                  </span>
                  <ChevronRight size={18} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
                </button>
              </div>
              {open && (
                <div className="px-4 pb-4 flex flex-col gap-3">
                  {posts[page] && (
                    <div className="text-[13px] text-ink-soft">
                      <span className="text-muted">Their latest post, {postAge(posts[page].timestamp)}</span>
                      {posts[page].caption && <p className="m-0 mt-0.5 line-clamp-2">{posts[page].caption}</p>}
                      <InEnglish text={asked[page]?.captionEnglish} />
                    </div>
                  )}
                  {(drafts[page] ?? []).map((option, i) => (
                    <div key={i} className="flex flex-col gap-1">
                      <div className="flex items-start gap-2 rounded-xl border border-accent-line bg-accent-ground py-1 pl-3">
                        <textarea
                          aria-label={`Comment ${i + 1} for @${page}`}
                          rows={Math.min(7, Math.ceil(option.length / 26) || 1)}
                          value={option}
                          onChange={(e) => change(page, i, e.target.value)}
                          className="flex-1 min-w-0 py-2 border-0 bg-transparent resize-none field-sizing-content text-base leading-snug break-words"
                        />
                        <button type="button" className="shrink-0 min-h-11 px-3 inline-flex items-center gap-1.5 text-sm font-semibold quiet-link cursor-pointer" disabled={!option.trim()} onClick={() => void copy(page, i, option)}>
                          <Copy size={14} aria-hidden="true" />
                          {copied === `${page}-${i}` ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <InEnglish text={asked[page]?.english?.[option] ?? english[replyKey(page, option)]} />
                    </div>
                  ))}
                  {ready > 0 && <p className="m-0 text-[13px] text-muted">Change the words here before you copy. Socia learns from it.</p>}
                  <a href={posts[page]?.permalink ?? `https://www.instagram.com/${page}/`} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-xl text-sm font-medium border border-line-strong text-ink no-underline">
                    <ExternalLink size={16} aria-hidden="true" />
                    {posts[page]?.permalink ? 'Open their post' : 'Open their page'}
                  </a>
                  {notes[page] && <p className="m-0 text-[13px] text-muted">{notes[page]}</p>}
                  {errors[page] && <p className="m-0 text-[13px] went-wrong">{errors[page]}</p>}
                  {!posts[page] && (
                    <>
                      {!reads && <p className="m-0 text-[13px] text-muted">If Socia cannot read their post, paste its caption or add a screenshot here.</p>}
                      <label className="sr-only" htmlFor={`cap-${page}`}>
                        Their latest caption
                      </label>
                      <textarea
                        id={`cap-${page}`}
                        rows={2}
                        placeholder="Their latest caption"
                        value={captions[page] ?? ''}
                        onChange={(e) => setCaptions({ ...captions, [page]: e.target.value })}
                        className="w-full rounded-xl border border-line bg-ground p-2.5 text-[15px]"
                      />
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-2 min-h-11 text-sm text-ink-soft cursor-pointer focus-within:outline-2 focus-within:outline-accent">
                          <ImagePlus size={16} aria-hidden="true" />
                          {shots[page] ? 'Screenshot added' : 'Add a screenshot'}
                          <input type="file" accept="image/*" className="sr-only" onChange={(e) => void addShot(page, e.target.files?.[0])} />
                        </label>
                        {shots[page] && (
                          <Button variant="quiet" className="px-3" aria-label="Remove screenshot" onClick={() => setShots((x) => { const { [page]: _, ...rest } = x; return rest; })}>
                            <X size={16} aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </>
                  )}
                  <Button variant={ready ? 'quiet' : 'ghost'} disabled={busy !== null} onClick={() => void draft(page)}>
                    <Sparkles size={16} aria-hidden="true" />
                    {busy === page ? 'Writing…' : ready ? 'Write 3 others' : 'Write 3 comments'}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
