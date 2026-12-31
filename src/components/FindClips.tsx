import { useEffect, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';
import type { FoundClip } from '../contracts';
import { Button } from '../ui';
import { fetchClip, megabytes, MOST_CLIPS, searchClips, usedClips } from '../clips';

const PAGE = 12;

/**
 * Finds free clips for the reel: the package's own search words to tap, small pictures to pick from, and the
 * picked ones are fetched to this phone. `room` is how many more clips the reel can take.
 */
export function FindClips({ terms, room, onAdd }: { terms: string[]; room: number; onAdd: (clips: { file: File; from: FoundClip }[]) => Promise<void> }) {
  const [words, setWords] = useState(terms[0] ?? '');
  const [asked, setAsked] = useState('');
  const [found, setFound] = useState<FoundClip[] | null>(null);
  const [many, setMany] = useState(PAGE);
  const [picked, setPicked] = useState<FoundClip[]>([]); // kept across searches
  const [got, setGot] = useState<number | null>(null); // bytes fetched; null when not fetching
  const [message, setMessage] = useState('');
  const [used] = useState(() => new Set(usedClips()));
  const stop = useRef(new AbortController());
  const latest = useRef(''); // the newest search: a slower, older one is left out
  const busy = got !== null;
  const weight = picked.reduce((n, c) => n + c.bytes, 0);

  async function search(q: string) {
    const wanted = q.trim();
    if (!wanted) return;
    setWords(wanted);
    setAsked(wanted);
    setFound(null);
    setMany(PAGE);
    setMessage('');
    latest.current = wanted;
    try {
      const clips = await searchClips(wanted);
      if (latest.current === wanted) setFound(clips);
    } catch (e) {
      if (latest.current !== wanted) return;
      setAsked('');
      setMessage((e as Error).message);
    }
  }

  // Opens on the package's best search words. Leaving the screen stops a download.
  useEffect(() => {
    stop.current = new AbortController();
    if (terms[0]) void search(terms[0]);
    return () => stop.current.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  const toggle = (clip: FoundClip) => setPicked((list) => (list.some((c) => c.id === clip.id) ? list.filter((c) => c.id !== clip.id) : list.length < room ? [...list, clip] : list));

  async function add() {
    const { signal } = stop.current;
    setMessage('');
    setGot(0);
    try {
      const files: { file: File; from: FoundClip }[] = [];
      let before = 0;
      for (const from of picked) {
        const file = await fetchClip(from, (n) => setGot(before + n), signal);
        before += file.size;
        files.push({ file, from });
      }
      await onAdd(files);
    } catch (e) {
      if (signal.aborted) return;
      setMessage(e instanceof TypeError ? 'The connection dropped. Try again.' : (e as Error).message);
    }
    setGot(null);
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void search(words);
        }}
      >
        <input
          type="search"
          value={words}
          maxLength={100}
          disabled={busy}
          onChange={(e) => setWords(e.target.value)}
          aria-label="What the clip should show"
          placeholder="What should the clip show?"
          className="flex-1 min-w-0 min-h-11 rounded-xl border border-line-strong bg-ground px-3 text-base text-ink"
        />
        <Button type="submit" disabled={busy || !words.trim()} aria-label="Search">
          <Search size={16} aria-hidden="true" />
        </Button>
      </form>
      {terms.length > 1 && (
        <div role="group" aria-label="Searches that fit your words" className="flex flex-wrap gap-1.5">
          {terms.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={asked === t}
              disabled={busy}
              onClick={() => void search(t)}
              className={`min-h-9 rounded-full border px-3 text-[13px] bg-transparent ${asked === t ? 'border-accent text-ink font-semibold' : 'border-line text-muted'}`}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {asked && !found && <p className="m-0 text-sm text-muted">Looking on Pixabay…</p>}
      {found && !found.length && <p className="m-0 text-sm text-muted">No sharp clips for these words. Try fewer or simpler words.</p>}
      {found && found.length > 0 && (
        <>
          <p className="m-0 text-xs text-muted">
            Free clips from{' '}
            <a href="https://pixabay.com/" target="_blank" rel="noreferrer" className="quiet-link">
              Pixabay
            </a>
            . Tap up to {room} in the order you want them. The first ones are on many other pages, so look further down too.
          </p>
          <div role="group" aria-label="Clips" className="grid grid-cols-3 gap-2">
            {found.slice(0, many).map((c) => {
              const place = picked.findIndex((p) => p.id === c.id);
              const on = place >= 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  aria-label={`Clip by ${c.by}, ${c.seconds} seconds${c.upright ? '' : ', wide'}${c.ai ? ', made with AI' : ''}${used.has(c.id) ? ', used before' : ''}`}
                  disabled={busy || (!on && picked.length >= room)}
                  onClick={() => toggle(c)}
                  className={`relative aspect-[9/16] overflow-hidden rounded-lg border bg-black p-0 disabled:opacity-50 ${on ? 'border-accent outline-2 outline-accent' : 'border-line'}`}
                >
                  {on ? (
                    <video src={c.preview} poster={c.picture} autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover" />
                  ) : (
                    <img src={c.picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover" />
                  )}
                  {on && <span className="absolute top-1 right-1 grid place-items-center w-6 h-6 rounded-full bg-accent text-ground text-xs font-semibold">{place + 1}</span>}
                  <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 py-0.5 text-[11px] leading-tight text-white">
                    {c.seconds}s{c.upright ? '' : ' · sides cut'}
                    {c.ai && ' · AI'}
                    {used.has(c.id) && ' · used before'}
                  </span>
                </button>
              );
            })}
          </div>
          {found.length > many && (
            <Button disabled={busy} onClick={() => setMany((n) => n + PAGE)}>
              Show more
            </Button>
          )}
        </>
      )}

      <p role="status" className={`m-0 text-sm went-wrong ${message ? '' : 'hidden'}`}>
        {message}
      </p>
      {picked.length > 0 && (
        <>
          <ul className="m-0 p-0 list-none flex flex-col text-[13px]">
            {picked.map((c, i) => (
              <li key={c.id}>
                {i + 1}. By {c.by || 'someone'} ·{' '}
                <a href={c.page} target="_blank" rel="noreferrer" className="inline-flex items-center min-h-9 quiet-link">
                  see it on Pixabay
                </a>
              </li>
            ))}
          </ul>
          <p className="m-0 text-xs text-muted">Some clips on Pixabay are made with AI, and Socia cannot always tell. Check the clip's page. If one is, turn on Instagram's AI label.</p>
          <Button variant="primary" disabled={busy} onClick={() => void add()}>
            <Check size={16} aria-hidden="true" />
            {busy ? `Getting them… ${Math.min(99, Math.round((got / weight) * 100))}%` : `Use ${picked.length === 1 ? 'this clip' : `these ${picked.length} clips`} · ${megabytes(weight)}`}
          </Button>
        </>
      )}
    </div>
  );
}
