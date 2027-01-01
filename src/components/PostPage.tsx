import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Download, Send, TriangleAlert, WandSparkles } from 'lucide-react';
import type { CreateResponse, ReviewFix, ReviewResult } from '../contracts';
import { db, upsertPost, type Post } from '../db';
import type { Settings } from '../settings';
import { shortLabel, todayIST, WEEKDAYS, weekdayOf, yearOf } from '../dates';
import { checkPost, fixEasy, summarise } from '../check';
import { hashtagsFor } from '../brief';
import { captionOpenOf, swapQuoteLine } from '../creative';
import { coverFollows, coverLine, newerLine, tiedAt, typeCaption, typeCover, withCover } from '../cover';
import { greetingOptions, splitCover } from '../greetings';
import { keepFiles, keptFiles, type MadeFiles } from '../madeFiles';
import { madeKey, markMade } from '../made';
import { useKept } from '../kept';
import { keptPhoto } from '../startPhoto';
import { clockOf } from '../next';
import { isOver } from '../postJob';
import { useJobs } from '../posting';
import { applyFix } from '../reviewApply';
import { reviewWords, writeAgain, type Words } from '../write';
import { toast } from '../toast';
import { Button, Card, CopyButton } from '../ui';
import { CheckCard, CheckRows } from './CheckCard';
import { CoverWords } from './CoverWords';
import { CheckLine } from './NextCard';
import { BeforePosting, PackageView } from './PackageView';
import { PostPreview } from './PostPreview';
import { draftOfPost } from '../postDraft';
import { ReadyReel } from './ReadyReel';
import { Track } from './Track';

const ReelMaker = lazy(() => import('./ReelMaker'));
const PhotoPoster = lazy(() => import('./PhotoPoster'));
const PostIt = lazy(() => import('./PhotoPoster').then((m) => ({ default: m.PostIt })));

type Pkg = Exclude<CreateResponse, { kind: 'story' }>;

/** Saves the words on the newest version of the post. One that went out, or was removed, stays as it is. */
async function saveWords(id: string, words: Words, patch: Partial<Post> = {}): Promise<void> {
  const now = await db.posts.get(id);
  if (!now || now.deleted_at || now.status === 'posted') return;
  const hooks = 'hooks' in words.pkg ? words.pkg.hooks.map((h) => h.line) : [];
  await upsertPost({
    ...now,
    ...patch,
    ...words,
    firstLine: words.caption.split('\n').find((l) => l.trim())?.trim(),
    captionOpen: captionOpenOf(now.date, now.format, words.caption, hooks),
  });
}

interface Props {
  post: Post;
  posts: Post[];
  settings: Settings;
  /** Opens a reel in the editor for drafts. */
  onDraft: (id: string) => void;
  /** Opens Create on this day, to change what the post is about. */
  onChangeIdea: () => void;
}

/**
 * One post, in three short steps: read the words, make the video or pictures, post it. Every change is saved as
 * you make it, and what you make stays on this phone.
 */
export function PostPage({ post, posts, settings, onDraft, onChangeIdea }: Props) {
  const today = todayIST();
  const handle = (settings.pageName ?? '').replace(/^@/, '');
  const [words, setWords] = useState<Words>(() => ({ pkg: splitCover(post.pkg!), caption: post.caption ?? '' }));
  const { caption } = words;
  const pkg = words.pkg as Pkg;
  const reel = pkg.kind === 'reel';
  const thing = reel ? 'video' : pkg.kind === 'image' ? 'picture' : 'pictures';
  const job = useJobs().find((j) => j.id === post.id && j.state !== 'cancelled');

  /* ---------- the finished files ---------- */

  const [files, setFiles] = useState<MadeFiles | null | undefined>(undefined); // undefined until looked at
  const [stays, setStays] = useState(true);
  const [photo, setPhoto] = useState<File | null>(null); // the one you added in Create
  useEffect(() => {
    if (post.format !== 'reel') void keptPhoto(post.id).then(setPhoto);
  }, [post.id, post.format]);
  const wordsNow = madeKey({ id: post.id, pkg })[1];
  const [madeOf, setMadeOf] = useState(post.made); // the words it was last made with
  useEffect(() => {
    void keptFiles({ id: post.id, pkg }).then((f) => setFiles((had) => had ?? f));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);
  const [madeHere, setMadeHere] = useState(false); // since the page opened: the maker still shows it
  const fits = files?.words === wordsNow;
  const made = fits || madeOf === wordsNow;

  const [step, setStep] = useState(() => (post.status !== 'ready' ? 0 : job || madeOf === wordsNow ? 2 : 1));
  // Only the look on this phone tells that a video is here: then posting is next.
  const looked = useRef(false);
  useEffect(() => {
    if (files === undefined || looked.current) return;
    looked.current = true;
    if (fits && post.status === 'ready') setStep(2);
  }, [files, fits, post.status]);
  const go = (to: number) => {
    setStep(to);
    window.scrollTo(0, 0);
  };

  function keep(list: File[], facts: string, bare: boolean) {
    setFiles({ files: list, facts, bare, words: wordsNow });
    setMadeHere(true);
    setMadeOf(wordsNow);
    markMade({ id: post.id, pkg });
    void saveWords(post.id, words, { made: wordsNow });
    void keepFiles({ id: post.id, pkg }, list, facts, bare).then(setStays);
  }

  /* ---------- changing the words ---------- */

  const unsaved = useRef<Words | null>(null);
  const latest = useRef(words); // two changes in one go build on each other
  const change = (next: Partial<Words>) => {
    latest.current = { ...latest.current, ...next };
    unsaved.current = latest.current;
    setWords(latest.current);
  };
  const save = () => {
    const next = unsaved.current;
    unsaved.current = null;
    if (next) void saveWords(post.id, next).catch(() => toast('The change could not be saved on this phone.', 'warn'));
  };
  useEffect(() => {
    if (!unsaved.current) return;
    const timer = setTimeout(save, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the words change
  }, [words]);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    const hide = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', hide);
    return () => {
      here.current = false;
      document.removeEventListener('visibilitychange', hide);
      save();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);

  const [editing, setEditing] = useState(false);
  const [editRest, setEditRest] = useState(false); // the prompts and the other first lines
  const hooks = pkg.hooks.map((h) => h.line);
  const morning = post.time < '12:00';
  const results = useMemo(
    () => (caption ? checkPost(caption, { morning, hashtagSet: hashtagsFor(post.date, settings, post.format), hardDay: /hard|heal/i.test(post.theme), year: yearOf(post.date), lead: captionOpenOf(post.date, post.format, caption, hooks) === 'lead' }, settings, pkg) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `words` holds caption, pkg and hooks
    [words, settings, post.date, post.theme, post.format, morning],
  );
  const { fails } = summarise(results);
  const easy = caption ? fixEasy(caption, settings, pkg) : null;
  const canFix = !!easy && (easy.text !== caption || JSON.stringify(easy.pkg) !== JSON.stringify(pkg));
  const fix = canFix ? () => change({ pkg: easy!.pkg ?? pkg, caption: easy!.text }) : undefined;
  const newer = newerLine(pkg, caption);

  const [review, setReview] = useState<ReviewResult | null>(null);
  const [applied, setApplied] = useState<Set<number>>(new Set());
  function apply(f: ReviewFix, i: number) {
    const out = applyFix(pkg, caption, f);
    if (!out.applied) return toast('That text has changed since. Edit it by hand, or ask Claude again.', 'warn');
    change({ pkg: out.pkg, caption: out.caption });
    setApplied(new Set(applied).add(i));
  }

  /* ---------- writing it again ---------- */

  const [before, setBefore] = useKept<{ id: string; words: Words } | null>('words-before', null);
  const [secs, setSecs] = useState<number | null>(null); // null when not writing
  const [error, setError] = useState('');
  async function again() {
    save();
    setError('');
    setSecs(0);
    setEditing(false);
    const start = Date.now();
    const tick = setInterval(() => here.current && setSecs(Math.round((Date.now() - start) / 1000)), 1000);
    try {
      const next = await writeAgain({ ...post, ...words }, posts, settings, today);
      setBefore({ id: post.id, words });
      // New words are a draft until you say they are good.
      await saveWords(post.id, next, { status: 'idea' });
      if (!here.current) return toast(`Your post for ${shortLabel(post.date)} is written again.`, 'good', 5000);
      latest.current = next;
      setWords(next);
      setReview(null);
      setApplied(new Set());
      window.scrollTo(0, 0);
    } catch (e) {
      if (here.current) setError((e as Error).message);
      else toast('The post could not be written again. Your words are as they were.', 'warn');
    } finally {
      clearInterval(tick);
      if (here.current) setSecs(null);
    }
  }
  const old = before?.id === post.id && before.words.pkg.kind === pkg.kind ? before.words : null;

  async function good() {
    unsaved.current = null;
    setEditing(false);
    await saveWords(post.id, words, { status: 'ready' });
    go(made ? 2 : 1);
  }

  const second = reel ? 'Video' : pkg.kind === 'image' ? 'Picture' : 'Pictures';
  const doneOf = [post.status === 'ready', made, !!job && !isOver(job)];
  const track = <Track steps={['Words', second, 'Post'].map((label, i) => ({ label, state: i === step ? 'now' : doneOf[i] ? 'done' : 'later' }))} onPick={go} />;

  const toFix = fails > 0 && (
      <details className="rounded-2xl border border-warn-line bg-warn-ground px-4 py-1 text-sm">
        <summary className="cursor-pointer min-h-11 flex items-center gap-2">
          <TriangleAlert size={16} className="shrink-0 text-warn" aria-hidden="true" />
          <span className="flex-1">{fails === 1 ? '1 thing to look at' : `${fails} things to look at`}</span>
          <span className="font-semibold quiet-link">See</span>
        </summary>
        <div className="flex flex-col gap-2 pb-3">
          <CheckRows results={results.filter((r) => r.status === 'fail')} />
          {fix && (
            <Button onClick={fix}>
              <WandSparkles size={16} aria-hidden="true" />
              Fix the easy ones
            </Button>
          )}
        </div>
      </details>
  );

  return (
    <div className="flex flex-col gap-4">
      {track}

      {step === 0 && (
        <>
          <CoverWords pkg={pkg} />
          {editing ? (
            <WordsEditor words={{ pkg, caption }} onChange={change} onDone={() => setEditing(false)} />
          ) : (
            <section className="rounded-2xl border border-line bg-card pl-4 pr-1 py-2 flex items-start gap-2">
              <CaptionText text={caption} />
              <button type="button" className="shrink-0 min-h-11 px-3 text-[15px] font-semibold quiet-link cursor-pointer" onClick={() => setEditing(true)}>
                Change
              </button>
            </section>
          )}
          {newer && !editing && (
            <Card tone="warn">
              <p className="m-0 text-sm">
                Your caption now says “{newer}”, but the {reel ? 'video' : pkg.kind === 'image' ? 'picture' : 'first picture'} still says “{coverLine(pkg)}”.
              </p>
              <Button onClick={() => change({ pkg: withCover(pkg, newer, true) })}>Use the caption’s line</Button>
            </Card>
          )}
          {!editing && toFix}
          <Button variant="primary" className="min-h-13 text-base font-semibold" disabled={secs !== null} onClick={() => void good()}>
            {made ? 'Good, go to posting' : `Good, make the ${thing}`}
          </Button>
          <button type="button" disabled={secs !== null} onClick={() => void again()} className="min-h-11 text-[15px] font-semibold quiet-link cursor-pointer disabled:opacity-60">
            {secs !== null ? `Writing it again… ${secs}s` : 'Write it again'}
          </button>
          {error && <p role="alert" className="m-0 text-sm went-wrong">{error}</p>}
          {old && secs === null && (
            <button
              type="button"
              onClick={() => {
                change(old);
                setBefore(null);
              }}
              className="min-h-11 -mt-2 text-sm text-muted underline cursor-pointer"
            >
              Bring back the words from before
            </button>
          )}
          <details className="group rounded-2xl border border-line bg-card">
            <summary className="cursor-pointer min-h-13 px-4 flex items-center gap-2 text-[15px]">
              <span className="flex-1">More: other first lines, prompts, checks</span>
              <ChevronRight size={18} className="shrink-0 text-muted transition-transform group-open:rotate-90" aria-hidden="true" />
            </summary>
            <div className="px-3 pb-3 flex flex-col gap-3">
              <Button onClick={onChangeIdea}>Change the idea, the day or the kind</Button>
              <CheckCard
                results={results}
                onFix={fix}
                ask={{
                  result: review,
                  applied,
                  run: async () => {
                    setReview(await reviewWords(post, { pkg, caption }, posts, settings, today));
                    setApplied(new Set());
                  },
                  onApply: apply,
                }}
              />
              <PostPreview pkg={pkg} caption={caption} handle={handle} />
              <Button aria-pressed={editRest} onClick={() => setEditRest(!editRest)}>
                {editRest ? 'Done' : 'Change the texts below'}
              </Button>
              <PackageView
                rest
                pkg={pkg}
                caption={caption}
                onPickHook={(line) => {
                  change({ pkg: coverFollows(pkg, caption, line), caption: swapQuoteLine(caption, hooks, line) });
                  toast('That is your first line now');
                }}
                editing={editRest}
                onEdit={(next) => change({ pkg: next })}
                onCaptionChange={(next) => change({ caption: next })}
                greetings={reel ? greetingOptions(post.date, morning, posts) : undefined}
              />
            </div>
          </details>
        </>
      )}

      {/* It stays open behind the other steps, so the clips you picked are still there when you come back. */}
      <div className={step === 1 ? 'flex flex-col gap-4' : 'hidden'}>
        {fits && !madeHere && (
          <Card tone="good">
            <p className="m-0 text-sm">Your {thing} {thing === 'pictures' ? 'are' : 'is'} made already. You can make {thing === 'pictures' ? 'them' : 'it'} again below.</p>
            <Button variant="primary" onClick={() => go(2)}>
              Go to posting
            </Button>
          </Card>
        )}
        <Suspense fallback={null}>
          {pkg.kind === 'reel' ? (
            <ReelMaker pkg={pkg} handle={handle} editor={<VideoWords words={{ pkg, caption }} onChange={change} />} onFull={async (clips) => { save(); onDraft(await draftOfPost(post, pkg, caption, clips)); }} onMade={(file, facts, bare) => keep([file], facts, bare)} onNext={() => go(2)} />
          ) : (
            <PhotoPoster
              pkg={pkg}
              handle={handle}
              day={post.date}
              first={photo}
              onMade={(list) => {
                keep(list, '', false);
                go(2);
              }}
            />
          )}
        </Suspense>
      </div>

      {step === 2 && (
        <>
          {toFix}
          {files && !fits && (
            <Card tone="warn">
              <p className="m-0 text-sm">You changed the words after making {thing === 'pictures' ? 'these pictures' : `this ${thing}`}.</p>
              <Button onClick={() => go(1)}>Make {thing === 'pictures' ? 'them' : 'it'} again</Button>
            </Card>
          )}
          {files === null && (
            <Card>
              <p className="m-0 text-[15px]">{madeOf === wordsNow ? `You made the ${thing} on another phone, or some time ago. ${thing === 'pictures' ? 'They are' : 'It is'} not here any more.` : `The ${thing} ${thing === 'pictures' ? 'are' : 'is'} not made yet.`}</p>
              <Button variant="primary" onClick={() => go(1)}>
                Make the {thing}
              </Button>
              <p className="m-0 text-sm text-muted">Have your own? Copy the caption and post it in Instagram.</p>
              <CopyButton text={caption} label="Copy caption" />
            </Card>
          )}
          {files && reel && <KeptReel files={files} pkg={pkg} caption={caption} stays={stays} />}
          {files && !reel && <KeptPictures files={files.files} caption={caption} />}
          {!reel && (fits || job) && (
            <Card>
              <Suspense fallback={null}>
                <PostIt kind={pkg.kind as 'image' | 'carousel'} post={{ ...post, pkg, caption }} handle={handle} pictures={files && fits ? () => Promise.resolve(files.files) : null} left={files && fits ? 0 : 1} />
              </Suspense>
            </Card>
          )}
          <p className="m-0 px-1 text-sm text-ink-soft">
            {post.date > today
              ? `It is for ${WEEKDAYS[weekdayOf(post.date)]}, ${clockOf(post.time)}.${reel ? ' You can also set it for that time in Instagram now: Advanced settings, then Schedule.' : ''}`
              : 'When it is out, share it to your story too.'}
            {pkg.kind === 'reel' && pkg.storyNote ? ` Story: ${pkg.storyNote}` : ''}
          </p>
          {post.date <= today && (
            <div className="px-1 text-sm">
              <CheckLine text="Posted it already?" />
            </div>
          )}
          <BeforePosting kind={pkg.kind} audio={pkg.kind === 'reel' ? pkg.shotPlan.audio : undefined} remake={!!post.remakeOf} />
        </>
      )}
    </div>
  );
}

/** The caption: its first lines, or all of it on a tap. */
function CaptionText({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  return (
    <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="flex-1 min-w-0 py-2 text-left cursor-pointer">
      <span className="sr-only">Caption: </span>
      <span className={`text-[15px] leading-relaxed break-words ${all ? 'whitespace-pre-line' : 'line-clamp-3'}`}>{text || 'No caption yet'}</span>
    </button>
  );
}

const box = 'w-full rounded-xl border border-line bg-ground p-3 text-[15px] leading-relaxed';

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-muted">
      {label}
      <textarea value={value} rows={value.length > 60 ? 3 : 2} onChange={(e) => onChange(e.target.value)} className={`${box} text-ink`} />
    </label>
  );
}

/** The boxes for the words on a video, also on the screen where it is made. */
function VideoWords({ words: { pkg: all, caption }, onChange }: { words: Words; onChange: (w: Words) => void }) {
  const pkg = all as Extract<Pkg, { kind: 'reel' }>;
  const [at] = useState(() => tiedAt(pkg, caption));
  const edit = (fn: (p: typeof pkg) => void) => {
    const next = structuredClone(pkg);
    fn(next);
    onChange({ pkg: next, caption });
  };
  return (
    <>
      {pkg.cards.map((c, i) => (
        <Field key={i} label={pkg.cards.length > 1 ? `On the video, ${c.from} to ${c.to} seconds` : 'On the video'} value={i ? c.text : coverLine(pkg)} onChange={(v) => (i ? edit((p) => (p.cards[i].text = v)) : onChange(typeCover(pkg, caption, at, v)))} />
      ))}
      <Field label="Greeting under it" value={pkg.greeting ?? ''} onChange={(v) => edit((p) => (p.greeting = v))} />
      <p className="m-0 text-xs text-muted">Saved as you type. Where the caption has the same line, it changes too.</p>
    </>
  );
}

/** The words on the video or pictures, and the caption. A line that stands in both changes in both. */
function WordsEditor({ words, onChange, onDone }: { words: Words; onChange: (w: Words) => void; onDone: () => void }) {
  const { caption } = words;
  const pkg = words.pkg as Pkg;
  const [at, setAt] = useState(() => tiedAt(pkg, caption));
  const edit = (fn: (p: any) => void) => {
    const next = structuredClone(pkg);
    fn(next);
    onChange({ pkg: next, caption });
  };
  const cover = (v: string) => onChange(typeCover(pkg, caption, at, v));
  const field = (label: string, value: string, set: (v: string) => void) => (
    <label key={label} className="flex flex-col gap-1 text-sm text-muted">
      {label}
      <textarea value={value} rows={value.length > 60 ? 3 : 2} onChange={(e) => set(e.target.value)} className={`${box} text-ink`} />
    </label>
  );
  return (
    <Card>
      {pkg.kind === 'image' && field('On the picture', coverLine(pkg), cover)}
      {pkg.kind === 'carousel' && pkg.slides.map((s, i) => field(`Picture ${s.n}`, i ? s.text : coverLine(pkg), i ? (v) => edit((p) => (p.slides[i].text = v)) : cover))}
      {pkg.kind === 'reel' && (
        <>
          {pkg.cards.map((c, i) => field(pkg.cards.length > 1 ? `On the video, ${c.from} to ${c.to} seconds` : 'On the video', i ? c.text : coverLine(pkg), i ? (v) => edit((p) => (p.cards[i].text = v)) : cover))}
          {field('Greeting under it', pkg.greeting ?? '', (v) => edit((p) => (p.greeting = v)))}
        </>
      )}
      <label className="flex flex-col gap-1 text-sm text-muted">
        Caption
        <textarea
          value={caption}
          rows={12}
          onChange={(e) => {
            const next = typeCaption(pkg, caption, at, e.target.value);
            // A line added or taken out moves the others: find the tied one again.
            if (e.target.value.split('\n').length !== caption.split('\n').length) setAt(tiedAt(next.pkg, next.caption));
            onChange(next);
          }}
          className={`${box} text-ink`}
        />
      </label>
      <Button onClick={onDone}>Done</Button>
      <p className="m-0 text-center text-xs text-muted">Every change is saved as you type.</p>
    </Card>
  );
}

function useUrls(files: File[]): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const made = files.map((f) => URL.createObjectURL(f));
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  return urls;
}

function KeptReel({ files, pkg, caption, stays }: { files: MadeFiles; pkg: Extract<CreateResponse, { kind: 'reel' }>; caption: string; stays: boolean }) {
  const [url] = useUrls(files.files);
  const [problem, setProblem] = useState('');
  if (!url) return null;
  return (
    <>
      <ReadyReel url={url} file={files.files[0]} bare={files.bare} words={[...pkg.cards.map((c) => c.text.trim()), pkg.greeting?.trim()].filter(Boolean).join('\n\n')} caption={caption} kept={stays} onProblem={setProblem}>
        It has no sound yet: add {pkg.shotPlan.audio.split('·')[0].trim()} in {files.bare ? 'Edits' : 'Instagram'}.
      </ReadyReel>
      {problem && <p role="alert" className="m-0 text-sm went-wrong">{problem}</p>}
    </>
  );
}

function KeptPictures({ files, caption }: { files: File[]; caption: string }) {
  const urls = useUrls(files);
  const [problem, setProblem] = useState('');
  const many = files.length > 1;
  async function share() {
    try {
      await navigator.share({ files });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setProblem('Sharing did not work here. Save them instead.');
    }
  }
  async function save() {
    for (const [i, url] of urls.entries()) {
      Object.assign(document.createElement('a'), { href: url, download: files[i].name }).click();
      await new Promise((r) => setTimeout(r, 250)); // one at a time, or a browser drops some
    }
  }
  return (
    <Card>
      <div className={`flex gap-3 ${many ? 'overflow-x-auto snap-x -mx-4 px-4 pb-1' : 'justify-center'}`}>
        {urls.map((u, i) => (
          <img key={u} src={u} alt={many ? `Picture ${i + 1}` : 'Your picture'} className="w-[220px] shrink-0 snap-center aspect-[4/5] object-cover rounded-xl bg-raised" />
        ))}
      </div>
      <div className="flex gap-2">
        {navigator.canShare?.({ files }) && (
          <Button className="flex-1" onClick={() => void share()}>
            <Send size={16} aria-hidden="true" />
            Share
          </Button>
        )}
        <Button className="flex-1" onClick={() => void save()}>
          <Download size={16} aria-hidden="true" />
          Save
        </Button>
      </div>
      <CopyButton text={caption} label="Copy caption" />
      {problem && <p role="alert" className="m-0 text-sm went-wrong">{problem}</p>}
    </Card>
  );
}
