import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { FoundPhoto } from '../contracts';
import { searchPhotos, usedPhotos } from '../photos';
import { Button } from '../ui';

const PAGE = 12;

/** Free photos for one slide: search words to tap or type, and a tap on a photo puts it on the slide. */
export function FindPhotos({ title, terms, start, onPick, onClose }: { title: string; terms: string[]; start: string; onPick: (photo: FoundPhoto) => Promise<void>; onClose: () => void }) {
  const [words, setWords] = useState(start);
  const [asked, setAsked] = useState('');
  const [found, setFound] = useState<FoundPhoto[] | null>(null);
  const [many, setMany] = useState(PAGE);
  const [getting, setGetting] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [used] = useState(() => new Set(usedPhotos()));
  const latest = useRef(''); // the newest search: a slower, older one is left out
  const box = useRef<HTMLDivElement>(null);
  const busy = getting !== null;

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
      const photos = await searchPhotos(wanted);
      if (latest.current === wanted) setFound(photos);
    } catch (e) {
      if (latest.current !== wanted) return;
      setAsked('');
      setMessage((e as Error).message);
    }
  }

  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    void search(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  return (
    <div ref={box} className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold">{title}</span>
        <Button variant="quiet" className="px-2" aria-label="Close the photo search" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </Button>
      </div>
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
          aria-label="What the photo should show"
          placeholder="What should the photo show?"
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
      {found && !found.length && <p className="m-0 text-sm text-muted">No sharp photos for these words. Try fewer or simpler words.</p>}
      {found && found.length > 0 && (
        <>
          <p className="m-0 text-xs text-muted">
            Free photos from{' '}
            <a href="https://pixabay.com/" target="_blank" rel="noreferrer" className="quiet-link">
              Pixabay
            </a>
            . Tap one to put it on the slide. Best without a face or a brand name in it.
          </p>
          <div role="group" aria-label="Photos" className="grid grid-cols-3 gap-2">
            {found.slice(0, many).map((p) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Photo by ${p.by || 'someone'}${p.ai ? ', made with AI' : ''}${used.has(p.id) ? ', used before' : ''}`}
                disabled={busy}
                onClick={() => {
                  setMessage('');
                  setGetting(p.id);
                  void onPick(p)
                    .catch((e: Error) => setMessage(e.message))
                    .finally(() => setGetting(null));
                }}
                className="relative aspect-[4/5] overflow-hidden rounded-lg border border-line bg-raised p-0 disabled:opacity-50"
              >
                <img src={p.picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover" />
                {(getting === p.id || p.ai || used.has(p.id)) && (
                  <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 py-0.5 text-[11px] leading-tight text-white">{getting === p.id ? 'Getting it…' : [p.ai && 'AI', used.has(p.id) && 'used before'].filter(Boolean).join(' · ')}</span>
                )}
              </button>
            ))}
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
    </div>
  );
}
