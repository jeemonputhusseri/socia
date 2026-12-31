import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { lineOf } from '../screenText';
import { Copy, ExternalLink, RefreshCw, Send, Sparkles } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../ui';
import type { Settings } from '../settings';
import { canCallServer } from '../api';
import { usePullToRefresh } from '../usePullToRefresh';
import { PullIndicator } from '../components/PullIndicator';
import { EngageSection } from '../components/EngageSection';
import { Thumb } from '../components/Thumb';
import { toast } from '../toast';
import { Swipe } from '../components/Swipe';
import { useKept } from '../kept';
import { draftReplies, loadComments, sendReply, skipComment, useComments, type PostComments, type WaitingComment } from '../comments';

const ago = (iso: string) => {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 60) return `${mins}m ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
};

/** Instagram sends GIF and sticker comments with no text. */
const MEDIA_ONLY = '[sent a GIF or sticker, no words]';
const isMediaOnly = (c: WaitingComment) => !c.text.trim();

/** The comment on Instagram (opens the post at the comment where Instagram supports it). */
const commentLink = (permalink: string | null, commentId: string) =>
  permalink?.startsWith('https://') ? `${permalink.replace(/\/?$/, '/')}c/${commentId}/` : null;

/** Copies text, falling back for browsers without the Clipboard API. Returns once copied. */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

/** Posts, each keeping only the comments that pass `keep`; posts left empty are dropped. */
const only = (posts: PostComments[], keep: (c: WaitingComment) => boolean) =>
  posts.map((p) => ({ ...p, waiting: p.waiting.filter(keep) })).filter((p) => p.waiting.length);

/**
 * Comments waiting for a reply: Gemini drafts, you edit, you tap Send. Nothing posts on its own.
 * New comments come first and are drafted together; people who wrote back after your reply are
 * optional, listed below, and drafted only when you ask for one.
 */
export function CommentsTab({ settings }: { settings: Settings }) {
  const { loading, data, error } = useComments();
  // Name each post by the words on its picture when Socia has read them (else the caption's first line).
  const shown = useLiveQuery(async () => new Map((await db.posts.toArray()).filter((p) => p.igId && p.screenText).map((p) => [p.igId!, lineOf(p)!])), [], new Map<string, string>());
  const titleOf = (p: { mediaId: string; firstLine: string | null }) => shown.get(p.mediaId) ?? p.firstLine;
  // Replies not sent yet stay on this device, so leaving the screen never loses one.
  const [drafts, setAll] = useKept<Record<string, string>>('replies', {});
  const setDrafts = (next: (d: Record<string, string>) => Record<string, string>) =>
    setAll((d) => Object.fromEntries(Object.entries(next(d)).filter(([, t]) => t.trim()).slice(-60)));
  const letGo = (id: string) => setDrafts(({ [id]: _, ...rest }) => rest);
  const [drafting, setDrafting] = useState<string | null>(null); // 'all' or a comment id
  const [draftError, setDraftError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [itemError, setItemError] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(0);

  // Uses the list kept on this device unless it is over 30 minutes old; refresh any time below.
  useEffect(() => {
    void loadComments();
  }, []);
  // A refresh only reads Instagram: an old Gemini drafting error shouldn't stay on screen with it.
  const refresh = () => {
    setDraftError('');
    return loadComments(true);
  };
  const { pull, refreshing } = usePullToRefresh(refresh);
  const at = useComments().at;
  const updated = at ? Math.round((Date.now() - at) / 60_000) : null;

  const fresh = only(data?.posts ?? [], (c) => !c.followUp);
  const followUps = only(data?.posts ?? [], (c) => !!c.followUp);
  const total = fresh.reduce((n, p) => n + p.waiting.length, 0);
  const optional = followUps.reduce((n, p) => n + p.waiting.length, 0);

  async function draft(posts: PostComments[], key: string) {
    setDrafting(key);
    setDraftError('');
    setItemError((x) => ({ ...x, [key]: '' }));
    try {
      const items = posts.flatMap((p) => p.waiting.filter((c) => !drafts[c.id]).map((c) => ({ id: c.id, text: isMediaOnly(c) ? MEDIA_ONLY : c.text, username: c.username, post: titleOf(p) ?? undefined })));
      if (items.length) {
        const out = await draftReplies(items.slice(0, 30), settings.voice);
        setDrafts((d) => ({ ...d, ...out }));
      }
    } catch (e) {
      if (key === 'all') setDraftError((e as Error).message);
      else setItemError((x) => ({ ...x, [key]: (e as Error).message }));
    } finally {
      setDrafting(null);
    }
  }

  async function send(c: WaitingComment) {
    const message = (drafts[c.id] ?? '').trim();
    if (!message) return;
    setBusy(c.id);
    setItemError((x) => ({ ...x, [c.id]: '' }));
    try {
      await sendReply(c.id, message);
      letGo(c.id);
      setSent((n) => n + 1);
      toast('Reply posted on Instagram');
    } catch (e) {
      setItemError((x) => ({ ...x, [c.id]: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  }

  const skip = (c: WaitingComment) => void skipComment(c).then(() => (letGo(c.id), toast('Skipped')));

  if (data?.problem === 'needs-permission') {
    return (
      <Card>
        <CardHeader title="Comments" right={<Badge tone="warn">Needs permission</Badge>} />
        <p className="m-0 text-sm text-ink-soft">Your Instagram token can't read comments yet. To turn this on:</p>
        <ol className="m-0 pl-5 text-sm flex flex-col gap-1">
          <li>
            In your Meta developer app (Instagram API with Instagram Login), add <strong>instagram_business_manage_comments</strong>.
          </li>
          <li>Generate a new token and paste it into Netlify as IG_TOKEN, then redeploy.</li>
          <li>Come back here and tap Refresh.</li>
        </ol>
        <Button onClick={() => void refresh()}>
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </Button>
      </Card>
    );
  }

  /** One comment: who and when, what they said, the reply box, Send and Skip. */
  const item = (c: WaitingComment, p: PostComments) => (
    <Swipe key={c.id} label="Skip" onSwipe={() => skip(c)}>
    <div className="rounded-xl border border-line bg-card p-3 flex flex-col gap-2">
      <div className="text-xs text-muted">
        {c.username ? `@${c.username}` : 'Someone'} · {ago(c.timestamp)}
        {c.likeCount ? ` · ${c.likeCount} ♥` : ''}
      </div>
      {isMediaOnly(c) ? (
        <div className="text-sm leading-snug text-muted italic">GIF or sticker · you can answer with one of your own in Instagram</div>
      ) : (
        <div className="text-sm leading-snug">{c.text}</div>
      )}
      <label className="sr-only" htmlFor={`reply-${c.id}`}>
        Reply to {c.username ? `@${c.username}` : 'this comment'}
      </label>
      <textarea
        id={`reply-${c.id}`}
        rows={2}
        value={drafts[c.id] ?? ''}
        placeholder={c.followUp ? 'Optional: write a reply, or tap Draft' : 'Write a reply, or tap Draft above'}
        onChange={(e) => setDrafts((d) => ({ ...d, [c.id]: e.target.value }))}
        className="w-full rounded-xl border border-line bg-ground p-2.5 text-[13px] leading-relaxed"
      />
      {itemError[c.id] && <p className="m-0 text-xs text-bad">{itemError[c.id]}</p>}
      <div className="flex gap-2">
        {c.followUp && !(drafts[c.id] ?? '').trim() ? (
          <Button className="flex-1 min-h-9 text-xs" disabled={drafting !== null} onClick={() => void draft([{ ...p, waiting: [c] }], c.id)}>
            <Sparkles size={14} aria-hidden="true" />
            {drafting === c.id ? 'Drafting…' : 'Draft'}
          </Button>
        ) : (
          <Button variant="primary" className="flex-1 min-h-9 text-xs" disabled={busy === c.id || !(drafts[c.id] ?? '').trim()} onClick={() => void send(c)}>
            <Send size={14} aria-hidden="true" />
            {busy === c.id ? 'Sending…' : 'Send reply'}
          </Button>
        )}
        <Button className="min-h-9 text-xs" disabled={busy === c.id} onClick={() => skip(c)}>
          Skip
        </Button>
      </div>
      <ReplyInInstagram text={drafts[c.id] ?? ''} href={commentLink(p.permalink, c.id)} />
    </div>
    </Swipe>
  );

  const postHeader = (p: PostComments) => (
    <div className="flex items-start gap-2">
      <Thumb igId={p.mediaId} size={40} />
      <span className="flex-1 min-w-0 text-sm font-medium leading-snug">{titleOf(p) ?? 'Post'}</span>
      {p.permalink?.startsWith('https://') && (
        <a href={p.permalink} target="_blank" rel="noreferrer" aria-label="Open the post on Instagram" className="text-muted shrink-0 p-1">
          <ExternalLink size={16} aria-hidden="true" />
        </a>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <PullIndicator pull={pull} refreshing={refreshing} />
      <Card tone={total ? 'hero' : 'default'}>
        <CardHeader
          title={
            !data ? (loading ? 'Checking comments…' : 'Comments') : total ? `${total} comment${total > 1 ? 's' : ''} waiting` : data.ok ? 'All caught up' : 'Comments'
          }
          right={
            <Button variant="quiet" aria-label="Refresh" className="px-2" disabled={loading} onClick={() => void refresh()}>
              <RefreshCw size={18} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </Button>
          }
        />
        <p className="m-0 text-xs text-muted">
          New comments on your posts of the last 30 days. Reply within 2 hours of posting when you can: warm and short. Nothing is posted until you
          tap Send.
          {optional ? ` ${optional} optional follow-up${optional > 1 ? 's' : ''} below.` : ''}
          {sent ? ` ${sent} sent this visit.` : ''}
        </p>
        {updated != null && (
          <p className="m-0 text-[11px] text-muted">
            {loading ? 'Checking Instagram…' : `Updated ${updated < 1 ? 'just now' : `${updated} min ago`}`} · refreshes every 30 min, or pull down
          </p>
        )}
        {!loading && !!data?.unchecked && (
          <p className="m-0 text-[11px] text-warn">
            Instagram was slow: {data.unchecked} older post{data.unchecked > 1 ? 's' : ''} not checked this time. Refresh to read the rest.
          </p>
        )}
        {total > 0 && (
          <Button variant="primary" disabled={drafting !== null} onClick={() => void draft(fresh, 'all')}>
            <Sparkles size={16} aria-hidden="true" />
            {drafting === 'all' ? 'Drafting…' : fresh.some((p) => p.waiting.some((c) => drafts[c.id])) ? 'Draft the rest' : `Draft ${Math.min(total, 30)} repl${total > 1 ? 'ies' : 'y'}`}
          </Button>
        )}
        {!data && !loading && !error && !canCallServer() && <p className="m-0 text-xs text-warn">Sign in under Settings to read your comments here.</p>}
        {(error || draftError || (data && !data.ok && data.message)) && <p className="m-0 text-xs text-bad">{error || draftError || data?.message}</p>}
      </Card>

      {fresh.map((p) => (
        <Card key={p.mediaId}>
          {postHeader(p)}
          {p.waiting.map((c) => item(c, p))}
        </Card>
      ))}

      {optional > 0 && (
        <>
          <div className="mt-2 px-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Optional · wrote back after your reply</div>
            <p className="m-0 text-xs text-muted">The conversation can end here. Reply if it adds something; a heart on Instagram is enough otherwise.</p>
          </div>
          {followUps.map((p) => (
            <Card key={`f-${p.mediaId}`} tone="quiet">
              {postHeader(p)}
              {p.waiting.map((c) => item(c, p))}
            </Card>
          ))}
        </>
      )}
      <EngageSection settings={settings} />
    </div>
  );
}

/**
 * Reply in Instagram yourself: copy the draft, then open the comment there (paste, or send a GIF).
 * Once you reply there, the next refresh drops the comment from this list.
 */
function ReplyInInstagram({ text, href }: { text: string; href: string | null }) {
  const [copied, setCopied] = useState(false);
  const has = !!text.trim();
  async function copy() {
    await copyText(text.trim());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  if (!href && !has) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
      <span className="w-full text-[11px] text-muted">Or reply in Instagram yourself (paste it, or send a GIF):</span>
      {has && (
        <Button className="flex-1 min-h-9 px-3 text-xs" onClick={() => void copy()}>
          <Copy size={14} aria-hidden="true" />
          {copied ? 'Copied' : 'Copy draft'}
        </Button>
      )}
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          onClick={() => {
            if (has) void copyText(text.trim());
          }}
          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-9 px-3 rounded-xl text-xs font-medium border border-line-strong text-ink"
        >
          <ExternalLink size={14} aria-hidden="true" />
          {has ? 'Copy & open' : 'Open in Instagram'}
        </a>
      )}
    </div>
  );
}
