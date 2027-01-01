import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, ImagePlus, LoaderCircle, Search, WandSparkles } from 'lucide-react';
import type { CarouselPackage, FoundPhoto, ImagePackage } from '../contracts';
import type { Post } from '../db';
import { shortLabel, todayIST } from '../dates';
import { pickInk, veilFor, type Ink, type Need, type Shadow } from '../ink';
import { boxFor, NAME_SIZE, widthOf, type NameSpot } from '../nameSpot';
import { useKept } from '../kept';
import { fetchPhoto, keepUsedPhotos, photoTerms, pickPhotos, searchPhotos, usedPhotos } from '../photos';
import { drawPhoto, PHOTO, PHOTO_SCALE, toJpeg, type PhotoText, type Place } from '../photoWords';
import { canWait, captionProblem, isSet, jobClock, planKey, postTimeFor, type PostJob } from '../postJob';
import { cancelPost, finishPost, loadPosting, sendPhoto, setPost, useJobs, type Posting } from '../posting';
import { keepLook, loadReelFonts, LOOKS, savedLook, type Look } from '../reelVideo';
import { toast } from '../toast';
import { Button, Card, CardHeader, CopyButton } from '../ui';
import { FindPhotos } from './FindPhotos';
import { InkChoice, ShadowChoice } from './InkChoice';
import { NameChoice, NameHandle, NameSpotControls } from './NameSpot';
import { SafeRange } from './SafeRange';

/** Where the page's name goes on a picture. `spot` is kept while it is at the foot or off. */
interface NameAt {
  at: 'foot' | 'free' | 'off';
  spot: NameSpot;
}
const AT_FOOT: NameAt = { at: 'foot', spot: { x: 0.5, y: 0.94, turn: 0 } };

interface Photo {
  url: string;
  img: HTMLImageElement;
  move: number;
  /** Where it comes from, when Socia found it. */
  from?: FoundPhoto;
}

/** Opens a picked photo, the right way up. */
async function openPhoto(file: File, from?: FoundPhoto): Promise<Photo> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('This phone cannot open that photo.');
  }
  return { url, img, move: 0.5, from };
}
/** How much of a photo is cut to fit 4:5; a sliver is not worth a slider. */
const cut = ({ img }: Photo) => Math.abs(img.naturalWidth / img.naturalHeight / (PHOTO.width / PHOTO.height) - 1) > 0.03;

const PLACES: Record<Place, string> = { top: 'Top', middle: 'Middle', bottom: 'Bottom' };

function Choice<K extends string>({ label, options, value, disabled, onPick }: { label: string; options: Record<K, string>; value: K | null; disabled?: boolean; onPick: (k: K) => void }) {
  const keys = Object.keys(options) as K[];
  return (
    <div role="group" aria-label={label} className="grid gap-1 rounded-xl border border-line bg-ground p-1" style={{ gridTemplateColumns: `repeat(${keys.length}, 1fr)` }}>
      {keys.map((k) => (
        <button key={k} type="button" aria-pressed={value === k} disabled={disabled} onClick={() => onPick(k)} className={`min-h-9 rounded-lg text-[13px] ${value === k ? 'bg-raised text-ink font-semibold' : 'text-muted'}`}>
          {options[k]}
        </button>
      ))}
    </div>
  );
}

/** One picture with its words, drawn again whenever something about it changes. */
function Picture({ photo, text, label, onNeed }: { photo: Photo; text: PhotoText; label: string; onNeed: (need: Need | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let old = false;
    void loadReelFonts().then(() => {
      if (!old && canvas.current) onNeed(drawPhoto(canvas.current, photo.img, { width: photo.img.naturalWidth, height: photo.img.naturalHeight }, photo.move, text));
    });
    return () => {
      old = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onNeed only reports back
  }, [photo, text]);
  return <canvas ref={canvas} width={PHOTO.width} height={PHOTO.height} role="img" aria-label={label} className="w-full aspect-[4/5] rounded-xl bg-raised" />;
}

interface Props {
  pkg: ImagePackage | CarouselPackage;
  handle: string;
  /** Its day, for the names of the files. */
  day: string;
  /** The photo you added in Create goes on the first picture. */
  first: File | null;
  /** The post's page keeps them, and posting is its next step. */
  onMade: (files: File[]) => void;
}

/** The finished photo or slides, made on the phone: pick the photos and the package's words go on them. */
export default function PhotoPoster({ pkg, handle, day, first, onMade }: Props) {
  const words = useMemo(() => (pkg.kind === 'image' ? [pkg.textOnImage] : pkg.slides.map((s) => s.text)), [pkg]);
  const [photos, setPhotos] = useState<Record<number, Photo>>({});
  const [look, setLook] = useState<Look>(savedLook);
  const [place, setPlace] = useState<Place>('top');
  const [ink, setInk] = useState<Ink | null>(null); // null: Socia picks it from the photos
  const [shadow, setShadow] = useKept<Shadow>('shadow', 'strong'); // also next time, and for reels
  const [needs, setNeeds] = useState<Record<number, Need>>({});
  const [plain, setPlain] = useState(false); // the photos already have their words
  const [name, setName] = useKept<NameAt>('name-photo', AT_FOOT); // the same on every picture, also next time
  const [ownNames, setOwnNames] = useState<Record<number, NameAt> | null>(null); // or each slide its own
  const [slide, setSlide] = useState(0); // the slide whose name is being set
  const [message, setMessage] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const [making, setMaking] = useState(false);
  const [finding, setFinding] = useState(''); // what it is doing, while Socia finds photos
  const [search, setSearch] = useState<number | null>(null); // the slide you pick another photo for
  const terms = useMemo(() => photoTerms(pkg.pexels), [pkg]);
  const urls = useRef(new Set<string>());
  const many = words.length > 1;
  const missing = words.map((_, i) => i).filter((i) => !photos[i]);
  // Each photo gets the colour that suits it; one you choose goes on all of them.
  const picked = words.map((_, i) => pickInk(photos[i] && needs[i] ? [needs[i]] : []));
  const inks = picked.map((p) => ink ?? p).join(' ');
  const texts = useMemo(() => {
    const each = inks.split(' ') as Ink[];
    return words.map((w, i): PhotoText => {
      const { at, spot } = ownNames?.[i] ?? name;
      return { words: plain ? '' : w, handle: handle && at !== 'off' ? `@${handle}` : '', spot: at === 'free' ? spot : null, look, place, ink: each[i], shadow };
    });
  }, [words, plain, handle, look, place, inks, name, ownNames, shadow]);
  const hard = words.some((_, i) => photos[i] && needs[i] && veilFor(needs[i], texts[i].ink) > 0.04);
  const shownName = ownNames?.[slide] ?? name;
  /** Changes the name on one slide, or on all of them. */
  function changeName(patch: Partial<NameAt>, i = slide) {
    const next = { ...(ownNames?.[i] ?? name), ...patch };
    if (ownNames) setOwnNames({ ...ownNames, [i]: next });
    else setName(next);
  }

  useEffect(
    () => () => {
      urls.current.forEach((u) => URL.revokeObjectURL(u));
      urls.current.clear();
    },
    [],
  );

  /** The first photo goes on slide `at`; more picked together fill the empty ones after it. */
  async function add(at: number, files: File[]) {
    setMessage('');
    const spots = [at, ...missing.filter((i) => i !== at).sort((a, b) => Number(a < at) - Number(b < at) || a - b)];
    for (const [n, file] of files.slice(0, spots.length).entries()) {
      try {
        const photo = await openPhoto(file);
        urls.current.add(photo.url);
        setPhotos((all) => ({ ...all, [spots[n]]: photo }));
      } catch (e) {
        setMessage((e as Error).message);
      }
    }
    if (files.length > spots.length) setMessage(`Only ${spots.length} of the ${files.length} photos fit.`);
  }

  /** Puts a photo from Pixabay on a slide. One you put there yourself meanwhile stays, unless you asked for this one. */
  async function putOn(i: number, from: FoundPhoto, asked: boolean) {
    const photo = await openPhoto(await fetchPhoto(from), from);
    urls.current.add(photo.url);
    setPhotos((all) => (all[i] && !asked ? all : { ...all, [i]: photo }));
  }

  /** Finds a photo for every slide that has none. */
  async function findAll() {
    setMessage('');
    setSearch(null);
    setFinding('Looking on Pixabay…');
    try {
      const tried = await Promise.allSettled(terms.map((t) => searchPhotos(t)));
      const searches = tried.flatMap((t) => (t.status === 'fulfilled' ? [t.value] : []));
      if (!searches.length) throw (tried[0] as PromiseRejectedResult).reason;
      const here = Object.values(photos).flatMap((p) => (p.from ? [p.from.id] : []));
      const found = pickPhotos(missing, searches, new Set([...usedPhotos(), ...here]));
      setFinding(`Getting ${found.size === 1 ? 'the photo' : `${found.size} photos`}…`);
      const done = await Promise.allSettled([...found].map(([i, p]) => putOn(i, p, false)));
      const short = missing.length - done.filter((d) => d.status === 'fulfilled').length;
      if (short) setMessage(`${!many ? 'No photo came through.' : short === 1 ? 'One slide did not get a photo.' : `${short} slides did not get a photo.`} Tap the button again, or pick one yourself.`);
    } catch (e) {
      setMessage((e as Error).message);
    }
    setFinding('');
  }

  useEffect(() => {
    if (first && !photos[0]) void add(0, [first]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once it is there
  }, [first]);

  /** The pictures as they will be posted. */
  async function finished(): Promise<Blob[]> {
    await loadReelFonts();
    const out: Blob[] = [];
    for (const [i, text] of texts.entries()) {
      const { img, move } = photos[i];
      const canvas = document.createElement('canvas');
      drawPhoto(canvas, img, { width: img.naturalWidth, height: img.naturalHeight }, move, text, PHOTO_SCALE);
      out.push(await toJpeg(canvas));
    }
    return out;
  }

  const asFiles = async () => (await finished()).map((b, i) => new File([b], `${many ? `slide-${i + 1}` : 'photo'}-${day}.jpg`, { type: 'image/jpeg' }));
  const picker = (i: number) => (
    <label className="relative inline-flex items-center justify-center gap-2 min-h-11 rounded-xl px-4 text-sm font-medium cursor-pointer border border-line-strong focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
      <ImagePlus size={16} aria-hidden="true" />
      {photos[i] ? 'Use my own' : many && missing.length > 1 ? 'Use my photos' : 'Use my own'}
      <input
        type="file"
        accept="image/*"
        multiple={many && !photos[i]}
        aria-label={many ? `Photo for slide ${i + 1}` : 'Photo'}
        className="absolute opacity-0 w-px h-px"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ''; // the same photo can be picked again
          void add(i, files);
        }}
      />
    </label>
  );

  return (
    <Card>
      <CardHeader title={many ? 'Make the slides' : 'Make the photo'} right={many ? <span className="text-xs text-muted">{words.length - missing.length} of {words.length}</span> : undefined} />
      <p className="m-0 text-xs text-muted">
        Socia finds free {many ? 'photos on Pixabay and puts the words on them' : 'photos on Pixabay and puts the words on one'}, or you use your own.{many ? ' Swipe sideways to see every slide.' : ''}
      </p>
      {missing.length > 0 && (
        <Button variant="primary" disabled={!!finding} onClick={() => void findAll()}>
          <WandSparkles size={16} aria-hidden="true" />
          {finding || (!many ? 'Find a photo for me' : missing.length === words.length ? 'Find the photos for me' : missing.length === 1 ? 'Find the last photo for me' : `Find the other ${missing.length} photos for me`)}
        </Button>
      )}

      <ol ref={list} className={`m-0 p-0 list-none flex gap-3 ${many ? 'overflow-x-auto snap-x -mx-4 px-4 pb-2' : 'justify-center'}`}>
        {words.map((w, i) => {
          const photo = photos[i];
          return (
            <li key={i} className="w-[240px] shrink-0 snap-center flex flex-col gap-2">
              {photo ? (
                <div className="relative">
                  <Picture photo={photo} text={texts[i]} onNeed={(n) => n && setNeeds((all) => ({ ...all, [i]: n }))} label={`${many ? `Slide ${i + 1}` : 'Your photo'}: ${w}`} />
                  {texts[i].spot && texts[i].words && texts[i].handle && (
                    <NameHandle
                      box={boxFor(texts[i].spot!, widthOf(texts[i].handle, NAME_SIZE), NAME_SIZE, PHOTO)}
                      turn={texts[i].spot!.turn}
                      of={PHOTO}
                      onMove={(spot) => {
                        setSlide(i);
                        changeName({ spot }, i);
                      }}
                    />
                  )}
                </div>
              ) : (
                <div className="aspect-[4/5] rounded-xl border border-dashed border-line-strong bg-raised p-4 flex flex-col items-center justify-center gap-1 text-center text-xs text-muted">
                  {many && <span className="font-semibold">Slide {i + 1}</span>}
                  <span>{w}</span>
                </div>
              )}
              {photo && cut(photo) && (
                <label className="flex items-center gap-2 text-xs text-muted">
                  Move
                  <SafeRange min={0} max={1} step={0.02} value={photo.move} onChange={(move) => setPhotos((all) => ({ ...all, [i]: { ...photo, move } }))} />
                </label>
              )}
              <Button disabled={!!finding} aria-pressed={search === i} aria-label={many ? `Search a photo for slide ${i + 1}` : 'Search a photo'} onClick={() => setSearch(search === i ? null : i)}>
                <Search size={16} aria-hidden="true" />
                {photo ? 'Another photo' : 'Search a photo'}
              </Button>
              {picker(i)}
              {photo?.from && (
                <p className="m-0 text-xs text-muted">
                  By {photo.from.by || 'someone'} on{' '}
                  <a href={photo.from.page} target="_blank" rel="noreferrer" className="quiet-link">
                    Pixabay
                  </a>
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {search !== null && (
        <FindPhotos
          key={search}
          title={many ? `A photo for slide ${search + 1}` : 'A photo for your post'}
          terms={terms}
          start={terms[search % terms.length]}
          onPick={async (p) => {
            await putOn(search, p, true);
            setSearch(null);
          }}
          onClose={() => setSearch(null)}
        />
      )}
      {Object.values(photos).some((p) => p.from) && (
        <p className="m-0 text-xs text-muted">Look at each photo before you go on. Some on Pixabay are made with AI, and Socia cannot always tell: the photo's page on Pixabay says so. If one is, choose AI when you post.</p>
      )}

      {missing.length < words.length && (
        <>
          {!plain && (
            <>
              <Choice
                label="Letters"
                options={{ classic: LOOKS.classic.label, modern: LOOKS.modern.label, soft: LOOKS.soft.label }}
                value={look}
                onPick={(l) => {
                  setLook(l);
                  keepLook(l);
                }}
              />
              <Choice label="Where the words go" options={PLACES} value={place} onPick={setPlace} />
              <InkChoice picked={picked.filter((_, i) => photos[i])} own={ink} what={many ? 'photos' : 'photo'} onPick={setInk} />
              <ShadowChoice value={shadow} hard={hard} onPick={setShadow} />
              {handle && (
                <>
                  <div className="text-[13px] font-semibold">Page name{ownNames ? ` on slide ${slide + 1}` : ''}</div>
                  {many && <NameChoice label="Set the page name for" value={ownNames ? 'each' : 'all'} options={[['all', 'All slides'], ['each', 'Each slide']]} onPick={(k) => setOwnNames(k === 'each' ? (ownNames ?? {}) : null)} />}
                  {ownNames && (
                    <div role="group" aria-label="Slide to set the page name for" className="flex flex-wrap gap-1">
                      {words.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          aria-label={`Slide ${i + 1}`}
                          aria-pressed={i === slide}
                          onClick={() => {
                            setSlide(i);
                            list.current?.children[i]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
                          }}
                          className={`min-h-10 min-w-10 flex-1 rounded-lg border bg-transparent text-[13px] ${i === slide ? 'border-accent text-ink font-semibold' : 'border-line text-muted'}`}
                        >
                          {i + 1}
                        </button>
                      ))}
                    </div>
                  )}
                  <NameChoice label="Page name" value={shownName.at} options={[['foot', 'At the foot'], ['free', 'Any place'], ['off', 'Off']]} onPick={(at) => changeName({ at })} />
                  {shownName.at === 'free' && (
                    <>
                      <p className="m-0 text-xs text-muted">Drag the name on the picture, or tap a place.</p>
                      <NameSpotControls spot={shownName.spot} wide={widthOf(`@${handle}`, NAME_SIZE)} size={NAME_SIZE} of={PHOTO} onSpot={(spot) => changeName({ spot })} />
                    </>
                  )}
                </>
              )}
            </>
          )}
          <label className="flex items-center gap-2 text-[13px] min-h-8">
            <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
            {many ? 'My photos already have the words' : 'My photo already has the words'}
          </label>
        </>
      )}
      <p role="status" className={`m-0 text-sm went-wrong ${message ? '' : 'hidden'}`}>
        {message}
      </p>

      {!missing.length && (
        <Button
          variant="primary"
          disabled={making}
          onClick={() => {
            setMessage('');
            setMaking(true);
            void asFiles()
              .then(
                (files) => {
                  keepUsedPhotos(Object.values(photos).flatMap((p) => (p.from ? [p.from.id] : [])));
                  onMade(files);
                },
                (e: Error) => setMessage(e.message),
              )
              .finally(() => setMaking(false));
          }}
        >
          {making ? `Making the ${many ? 'pictures' : 'picture'}…` : 'Good, go to posting'}
        </Button>
      )}
    </Card>
  );
}

const STEP: Partial<Record<PostJob['state'], string>> = { waiting: 'Handing it to Instagram…', preparing: 'Instagram is reading the pictures…', prepared: 'Posting…', publishing: 'Making sure it went out…' };

/** The last step: to Instagram, now or at 7:00 on its day (in the evening for an evening post). */
export function PostIt({ kind, post, handle, pictures, left }: { kind: 'image' | 'carousel'; post: Post; handle: string; pictures: (() => Promise<Blob[]>) | null; left: number }) {
  const [info, setInfo] = useState<Posting | null>(null);
  const [problem, setProblem] = useState('');
  const [ai, setAi] = useState<'ai' | 'real' | null>(null);
  const [busy, setBusy] = useState('');
  const [sure, setSure] = useState(false); // "Post now" asks once more: it cannot be taken back
  const job = useJobs().find((j) => j.id === post.id);
  const what = kind === 'image' ? 'photo' : 'carousel';
  const day = shortLabel(post.date);
  const time = postTimeFor(post.time);
  const at = time === '19:00' ? '7:00 pm' : '7:00 am';
  const alive = useRef(true);

  const load = () => {
    setProblem('');
    loadPosting().then(setInfo, (e: Error) => setProblem(e.message));
  };
  useEffect(() => {
    alive.current = true;
    load();
    return () => {
      alive.current = false;
    };
  }, []);

  async function run(step: string, act: () => Promise<unknown>) {
    setProblem('');
    setSure(false);
    setBusy(step);
    try {
      await act();
    } catch (e) {
      if (alive.current) setProblem((e as Error).message);
    } finally {
      if (alive.current) setBusy('');
    }
  }
  const finish = async () => {
    const end = await finishPost(post.id);
    if (end.state === 'done') toast('It is on Instagram');
  };
  /** Pictures already at the server (`kept`) are used again as they are. */
  const start = (seven: boolean, kept?: PostJob) =>
    run(kept ? 'Handing it to Instagram…' : 'Sending the pictures…', async () => {
      let photos = kept?.photos;
      if (!photos) {
        photos = [];
        for (const b of await pictures!()) photos.push(await sendPhoto(b));
      }
      await setPost({ id: post.id, kind, date: post.date, caption: kept?.caption ?? post.caption!, ai: kept ? kept.ai : ai === 'ai', photos, key: kept?.key ?? planKey(post), seven, time });
      if (seven) toast(`Set for ${day}, ${at}`);
      else {
        setBusy('Handing it to Instagram…');
        await finish();
      }
    });

  const changed = job && job.state !== 'done' && planKey(post) !== job.key;
  const wrong = captionProblem(post.caption ?? '');
  const box = (tone: string, children: React.ReactNode) => <div className={`flex flex-col gap-2 rounded-xl border p-3 text-sm ${tone}`}>{children}</div>;
  const note = problem && (
    <p role="alert" className="m-0 text-sm went-wrong">
      {problem}
    </p>
  );
  const nowButtons = (go: () => void, disabled = false) =>
    sure ? (
      <div className="flex flex-col gap-2 rounded-xl border border-warn-line bg-warn-ground p-3">
        <p className="m-0 text-sm">This puts the {what} on {handle ? `@${handle}` : 'your page'} at once.{post.date !== todayIST() ? ` It is planned for ${day}.` : ''}</p>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setSure(false)}>
            Not yet
          </Button>
          <Button variant="primary" className="flex-1" onClick={go}>
            Yes, post it
          </Button>
        </div>
      </div>
    ) : (
      <Button disabled={disabled} onClick={() => setSure(true)}>
        Post now
      </Button>
    );

  if (busy)
    return box(
      'border-info-line bg-info-ground',
      <div role="status" className="flex items-center gap-2">
        <LoaderCircle size={16} className="animate-spin shrink-0" aria-hidden="true" />
        {(job && !isSet(job) && STEP[job.state]) || busy}
      </div>,
    );

  if (job?.state === 'done')
    return box(
      'border-good-line bg-good-ground',
      <>
        <strong>It is on Instagram</strong>
        {job.permalink && (
          <a href={job.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 min-h-9 font-medium quiet-link">
            See the post <ExternalLink size={13} aria-hidden="true" />
          </a>
        )}
        <span className="text-xs text-muted">Now reshare it to your story.</span>
      </>,
    );

  if (job && isSet(job))
    return box(
      changed ? 'border-warn-line bg-warn-ground' : 'border-good-line bg-good-ground',
      <>
        <strong>Set for {day}, {jobClock(job)}</strong>
        <span className="text-xs text-ink-soft">
          {changed
            ? 'You changed the words after setting it, so it will not go out like this. Stop it, then set it again.'
            : `Socia posts it at ${jobClock(job)}, and tells you if you have notifications on. Your phone can be off.`}
        </span>
        {note}
        <Button onClick={() => void run('Stopping it…', () => cancelPost(post.id))}>Stop it</Button>
        {!changed && nowButtons(() => void start(false, job))}
      </>,
    );

  // Left part of the way: the screen was closed, or the connection went.
  if (job && ['waiting', 'preparing', 'prepared', 'publishing'].includes(job.state))
    return box(
      'border-warn-line bg-warn-ground',
      <>
        <strong>This {what} is only part of the way</strong>
        {note}
        <Button variant="primary" onClick={() => void run('Carrying on…', finish)}>
          Finish posting it
        </Button>
        {job.state !== 'publishing' && <Button onClick={() => void run('Stopping it…', () => cancelPost(post.id))}>Stop it</Button>}
      </>,
    );

  if (!info) return problem ? box('border-line', <>{note}<Button onClick={load}>Try again</Button></>) : <p className="m-0 text-xs text-muted">Checking if Socia may post…</p>;

  if (!info.allowed)
    return box(
      'border-info-line bg-info-ground',
      info.problem === 'needs-permission' ? (
        <>
          <strong>To post from here, Socia needs one more permission</strong>
          <ol className="m-0 pl-5 flex flex-col gap-1 text-[13px]">
            <li>
              In your Meta developer app, open Instagram, then API setup with Instagram login, and add <strong>instagram_business_content_publish</strong>.
            </li>
            <li>Tap Generate token next to your page, with every permission ticked.</li>
            <li>Paste it in Netlify over IG_TOKEN and redeploy. Then come back here.</li>
          </ol>
          <span className="text-xs text-muted">Until then, save or share the {what === 'photo' ? 'photo' : 'slides'} and post by hand.</span>
          {post.caption && <CopyButton text={post.caption} label="Copy caption" />}
          <Button onClick={load}>Check again</Button>
        </>
      ) : (
        <>
          <span>{info.problem}</span>
          <Button onClick={load}>Try again</Button>
        </>
      ),
    );

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <h3 className="m-0 text-sm font-semibold">Post it from Socia</h3>
      {(job?.state === 'failed' || job?.state === 'unsure') &&
        box(
          'border-warn-line bg-warn-ground',
          <>
            <strong>{job.state === 'failed' ? 'It did not go out' : 'It may be on Instagram already'}</strong>
            <span className="text-xs">{job.error}{job.state === 'unsure' ? ' Look on Instagram before you post it again.' : ''}</span>
            {job.state === 'failed' && !changed && !pictures && nowButtons(() => void start(false, job))}
          </>,
        )}
      {left > 0 ? (
        <p className="m-0 text-xs text-muted">{kind === 'image' ? 'Pick the photo first.' : `${left} ${left > 1 ? 'slides need' : 'slide needs'} a photo first.`}</p>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px]">How was the {kind === 'image' ? 'photo' : 'set of photos'} made?</span>
            <Choice label="How it was made" options={{ ai: 'With AI', real: 'Real photo' }} value={ai} onPick={setAi} />
            <span className="text-xs text-muted">{ai === 'ai' ? 'Instagram’s AI label goes on it.' : ai === 'real' ? 'No AI label.' : 'Pick one to go on. With AI, Socia adds Instagram’s label.'}</span>
          </div>
          {wrong && <p className="m-0 text-sm went-wrong">{wrong}</p>}
          {canWait(post.date, Date.now(), time) && (
            <Button variant="primary" disabled={!ai || !!wrong} onClick={() => void start(true)}>
              Post at {at} · {day}
            </Button>
          )}
          {nowButtons(() => void start(false), !ai || !!wrong)}
          <p className="m-0 text-xs text-muted">Goes out with the caption above and no music. Socia only posts when you tap here.</p>
        </>
      )}
      {note}
    </div>
  );
}
