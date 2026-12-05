import { useRef, useState } from 'react';
import { ExternalLink, ImagePlus, Lightbulb, Pencil, Trash2 } from 'lucide-react';
import type { Settings } from '../settings';
import { Button, Card, CardHeader } from '../ui';
import { authHeaders } from '../api';
import { serverError } from '../api';
import { toast } from '../toast';
import { addIdea, deleteIdea, keepThumb, liveIdeas, shrinkImage, thumbFor, unusedIdeas, updateIdea, type Idea } from '../ideas';

/** Gemini reads an image into words; the image itself isn't kept anywhere. */
async function readImage(dataUrl: string, note: string): Promise<{ quote: string; idea: string; visual: string }> {
  const res = await fetch('/api/idea', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ image: dataUrl, note: note || undefined }) });
  const body = await res.json().catch(() => ({ error: serverError(res.status) }));
  if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
  return body;
}

/** An image becomes an idea: what Gemini read, plus a small thumbnail kept on this phone. */
/**
 * A link becomes an idea: for a public post, Socia reads its preview (the caption and picture)
 * and Gemini turns it into words; otherwise it keeps the link for you to open and note.
 */
export const isInstagramLink = (link: string) => /^https?:\/\/([a-z0-9-]+\.)*(instagram\.com|instagr\.am|facebook\.com|fb\.com|threads\.net)\//i.test(link);

export async function addLinkIdea(link: string, note = ''): Promise<{ idea: Idea; read: boolean }> {
  // Instagram doesn't allow apps to read its posts: keep the link; a screenshot captures the words.
  if (isInstagramLink(link)) {
    const idea = await addIdea({ text: note || 'An Instagram post you saved: add a screenshot to capture its words, or tap Add note', link, source: 'share' });
    return { idea, read: false };
  }
  try {
    const res = await fetch('/api/idea', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ link, note: note || undefined }) });
    const body = (await res.json().catch(() => ({}))) as { readable?: boolean; quote?: string; idea?: string; visual?: string; thumb?: string };
    if (res.ok && body.readable && body.idea) {
      const text = body.quote ? `"${body.quote}": ${body.idea}` : body.idea;
      const idea = await addIdea({ text, note: [note, body.visual && `Visual: ${body.visual}`].filter(Boolean).join(' · ') || undefined, link, source: 'share', hasImage: !!body.thumb });
      if (body.thumb) {
        try {
          keepThumb(idea.id, await shrinkImage(await (await fetch(body.thumb)).blob(), 240, 0.7));
        } catch {
          /* no thumbnail */
        }
      }
      return { idea, read: true };
    }
  } catch {
    /* fall through: keep the link */
  }
  const idea = await addIdea({ text: note || 'A link you saved: open it, then tap Add note with what you liked', link, source: 'share' });
  return { idea, read: false };
}

export async function addImageIdea(file: Blob, note = '', link?: string): Promise<Idea> {
  const [forGemini, thumb] = await Promise.all([shrinkImage(file, 1024, 0.8), shrinkImage(file, 240, 0.7)]);
  let text = 'An image idea (not read yet: tap Use to write from your note)';
  let visual = '';
  let failed = '';
  try {
    const r = await readImage(forGemini, note);
    text = r.quote ? `"${r.quote}": ${r.idea}` : r.idea;
    visual = r.visual;
  } catch (e) {
    failed = (e as Error).message;
  }
  const idea = await addIdea({ text, note: [note, visual && `Visual: ${visual}`].filter(Boolean).join(' · ') || undefined, link, source: 'image', hasImage: true });
  keepThumb(idea.id, thumb);
  if (failed) throw new Error(`Saved the image, but Gemini couldn't read it yet: ${failed}`);
  return idea;
}

/**
 * The idea bank on Create: add a line, a few words, a link or an image any time; tap Use to write
 * a post from it. Ideas are marked used once a post from them is saved.
 */
export function IdeaBank({ settings, onUse }: { settings: Settings; onUse: (idea: Idea) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const all = liveIdeas(settings.ideas);
  const unused = unusedIdeas(settings.ideas);
  const used = all.length - unused.length;

  async function addText() {
    const t = text.trim();
    if (!t) return;
    const link = /^https?:\/\/\S+$/i.test(t) ? t : undefined;
    setText('');
    setOpen(true);
    if (!link) {
      await addIdea({ text: t, source: 'text' });
      toast('Saved to your idea bank');
      return;
    }
    setBusy(true);
    setError('');
    const { read } = await addLinkIdea(link);
    setBusy(false);
    if (read) toast('Read the post and saved it');
    if (!read)
      setError(
        isInstagramLink(link)
          ? 'Saved the link. Instagram doesn’t let apps read its posts, so add a screenshot (picture button) to capture the words, or tap Add note.'
          : 'This link has no public preview Socia can read. Open it, then tap Add note with what you liked.',
      );
  }

  async function addImage(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setError('');
    try {
      await addImageIdea(f, text.trim());
      toast('Image read and saved');
      setText('');
      setOpen(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }

  return (
    <Card>
      <CardHeader
        title={`Idea bank · ${unused.length} unused`}
        right={
          all.length > 0 && (
            <Button variant="quiet" className="px-2 text-xs" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? 'Hide' : 'Show'}
            </Button>
          )
        }
      />
      <div className="flex gap-2">
        <label className="sr-only" htmlFor="idea-add">
          Add an idea
        </label>
        <input
          id="idea-add"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void addText()}
          placeholder="A line, a few words, or a link"
          className="flex-1 min-w-0 min-h-11 rounded-xl border border-line bg-ground px-3 text-sm"
        />
        <Button className="px-3" onClick={() => void addText()} disabled={!text.trim()}>
          <Lightbulb size={16} aria-hidden="true" />
          Add
        </Button>
        <Button className="px-3" aria-label="Add an image idea" disabled={busy} onClick={() => file.current?.click()}>
          <ImagePlus size={16} aria-hidden="true" />
        </Button>
        <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void addImage(e.target.files?.[0])} />
      </div>
      {busy && <p className="m-0 text-xs text-muted">Socia is reading it…</p>}
      {error && <p className="m-0 text-xs text-warn">{error}</p>}
      <p className="m-0 text-[11px] text-muted">
        Images: a screenshot works best (Gemini reads the quote and the mood). From other apps, use Share → Socia.
      </p>

      {open && (
        <ul className="m-0 p-0 list-none flex flex-col gap-2">
          {unused.map((i) => (
            <IdeaRow key={i.id} idea={i} onUse={onUse} />
          ))}
          {!unused.length && <li className="text-xs text-muted">🌸 Your idea bank is empty. Save a line, a link or a screenshot whenever something moves you.</li>}
          {used > 0 && <li className="text-[11px] text-muted">{used} used already</li>}
        </ul>
      )}
    </Card>
  );
}

function IdeaRow({ idea, onUse }: { idea: Idea; onUse: (i: Idea) => void }) {
  const thumb = idea.hasImage ? thumbFor(idea.id) : null;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(idea.text);
  const [note, setNote] = useState(idea.note ?? '');
  const field = 'w-full rounded-lg border border-line bg-ground p-2 text-[13px]';

  async function save() {
    await updateIdea(idea.id, { text: text.trim() || idea.text, note: note.trim() || undefined });
    setEditing(false);
  }

  return (
    <li className="rounded-xl border border-line p-2.5 flex gap-2.5 min-w-0">
      {thumb && <img src={thumb} alt="" className="w-14 h-14 rounded-lg object-cover shrink-0" />}
      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        {editing ? (
          <>
            <label className="sr-only" htmlFor={`idea-text-${idea.id}`}>
              Idea
            </label>
            <textarea id={`idea-text-${idea.id}`} rows={2} className={field} value={text} onChange={(e) => setText(e.target.value)} />
            <label className="sr-only" htmlFor={`idea-note-${idea.id}`}>
              Your note
            </label>
            <textarea
              id={`idea-note-${idea.id}`}
              rows={2}
              className={field}
              placeholder="Your note: what you liked, the feeling, who it's for"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex gap-2">
              <Button variant="primary" className="min-h-8 px-3 text-xs" onClick={() => void save()}>
                Save
              </Button>
              <Button className="min-h-8 px-3 text-xs" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="text-[13px] leading-snug break-words">{idea.text}</div>
            {idea.note && <div className="text-[11px] text-muted break-words">{idea.note}</div>}
            <div className="flex items-center gap-1.5 flex-wrap">
              <Button variant="primary" className="min-h-8 px-3 text-xs" onClick={() => onUse(idea)}>
                Use
              </Button>
              <Button className="min-h-8 px-3 text-xs" onClick={() => setEditing(true)}>
                <Pencil size={13} aria-hidden="true" />
                {idea.note ? 'Edit' : 'Add note'}
              </Button>
              {idea.link?.startsWith('https://') && (
                <a href={idea.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 min-h-8 px-2 text-xs text-muted">
                  <ExternalLink size={13} aria-hidden="true" />
                  Open link
                </a>
              )}
              <Button variant="quiet" className="ml-auto min-h-8 px-2" aria-label="Delete idea" onClick={() => void deleteIdea(idea.id)}>
                <Trash2 size={15} aria-hidden="true" />
              </Button>
            </div>
          </>
        )}
      </div>
    </li>
  );
}
