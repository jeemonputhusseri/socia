import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { lineOf } from '../screenText';
import { Copy, ExternalLink, RefreshCw, Send, Sparkles } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../ui';
import { Fold } from '../components/Fold';
import type { Settings } from '../settings';
import { canCallServer } from '../api';
import { usePullToRefresh } from '../usePullToRefresh';
import { PullIndicator } from '../components/PullIndicator';
import { EngageSection } from '../components/EngageSection';
import { Thumb } from '../components/Thumb';
import { toast } from '../toast';
import { Swipe } from '../components/Swipe';
import { useKept } from '../kept';
import { maybeForeign, replyIsForeign, replyKey, useEnglish, useSettled } from '../english';
import { learn } from '../learned';
import { InEnglish } from '../components/InEnglish';
import { draftReplies, firstOnes, loadComments, sendReply, skipComment, useComments, type PostComments, type Suggested, type WaitingComment } from '../comments';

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

/** How many new comments show at first. */
const FIRST = 5;

/** Posts, each keeping only the comments that pass `keep`; posts left empty are dropped. */
const only = (posts: PostComments[], keep: (c: WaitingComment) => boolean) =>
  posts.map((p) => ({ ...p, waiting: p.waiting.filter(keep) })).filter((p) => p.waiting.length);

/**
 * Comments waiting for a reply: Gemini drafts, you edit, you tap Send. Nothing posts on its own.
 * New comments come first, then today's bigger pages. People who wrote back after your reply are
 * optional: folded away at the end, and drafted only when you ask for one.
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
  // What Socia suggested, next to what you made of it: a change teaches the next suggestions.
  const [suggested, setSuggested] = useKept<Record<string, Suggested>>('suggested', {});
  const letGo = (id: string) => {
    setDrafts(({ [id]: _, ...rest }) => rest);
    setSuggested(({ [id]: _, ...rest }) => rest);
  };
  const learnFrom = (c: WaitingComment) => learn(c.lastId ?? c.id, c.text, suggested[c.id]?.reply, drafts[c.id] ?? '');
  const [drafting, setDrafting] = useState<string | null>(null); // 'all' or a comment id
  const [draftError, setDraftError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [itemError, setItemError] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(0);
  const [all, setAllShown] = useState(false); // more than the first few comments
  const [writing, setWriting] = useState<string | null>(null); // the comment you answer yourself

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

  const settled = useSettled(drafts);
  /** What Socia said its own suggestion means, while that is still what is in the box. */
  const given = (c: WaitingComment) => (drafts[c.id] === suggested[c.id]?.reply ? suggested[c.id]?.english : undefined);
  const english = useEnglish(
    (data?.posts ?? []).flatMap((p) =>
      p.waiting.flatMap((c) => {
        const reply = settled[c.id]?.trim();
        const post = titleOf(p) ?? undefined;
        return [
          { key: c.lastId ?? c.id, text: c.text, post },
          ...(reply && !given(c) && replyIsForeign(reply, maybeForeign(c.text) || !!suggested[c.id]?.english) ? [{ key: replyKey(c.id, reply), text: reply, post }] : []),
        ];
      }),
    ),
  );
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
        setDrafts((d) => ({ ...d, ...Object.fromEntries(Object.entries(out).map(([id, s]) => [id, s.reply])) }));
        setSuggested((d) => Object.fromEntries(Object.entries({ ...d, ...out }).slice(-60)));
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
      await learnFrom(c);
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

  const has = (c: WaitingComment) => !!(drafts[c.id] ?? '').trim();
  /** One comment: who and when, what they said, the reply box, Send and Skip. */
  const item = (c: WaitingComment, p: PostComments) => (
    <Swipe key={c.id} label="Skip" onSwipe={() => skip(c)}>
    <div className="rounded-xl border border-line bg-card p-3 flex flex-col gap-2">
      <div className="text-[13px] text-muted">
        {c.username ? `@${c.username}` : 'Someone'} · {ago(c.timestamp)}
        {c.likeCount ? ` · ${c.likeCount} ♥` : ''}
      </div>
      {isMediaOnly(c) ? (
        <div className="text-[15px] leading-snug text-muted italic">GIF or sticker · you can answer with one of your own in Instagram</div>
      ) : (
        <div className="flex flex-col gap-1">
          <div className="text-[15px] leading-snug break-words">{c.text}</div>
          <InEnglish text={english[c.lastId ?? c.id]} />
        </div>
      )}
      {(has(c) || writing === c.id) && (
        <>
          <label className="sr-only" htmlFor={`reply-${c.id}`}>
            Reply to {c.username ? `@${c.username}` : 'this comment'}
          </label>
          <textarea
            id={`reply-${c.id}`}
            // Opened by a tap on Reply: ready to type.
            autoFocus={writing === c.id && !has(c)}
            rows={has(c) ? Math.min(5, Math.ceil(drafts[c.id].length / 38) + 1) : 2}
            value={drafts[c.id] ?? ''}
            placeholder="Write a reply"
            onFocus={() => setWriting(c.id)}
            onChange={(e) => setDrafts((d) => ({ ...d, [c.id]: e.target.value }))}
            className="w-full rounded-xl border border-line bg-ground p-2.5 text-base leading-normal"
          />
          <InEnglish text={given(c) ?? english[replyKey(c.id, drafts[c.id] ?? '')]} />
        </>
      )}
      {itemError[c.id] && <p className="m-0 text-[13px] went-wrong">{itemError[c.id]}</p>}
      <div className="flex gap-2">
        {has(c) || writing === c.id ? (
          <Button variant="primary" className="flex-1" disabled={busy === c.id || !has(c)} onClick={() => void send(c)}>
            <Send size={16} aria-hidden="true" />
            {busy === c.id ? 'Sending…' : 'Send reply'}
          </Button>
        ) : (
          <>
            <Button className="px-3" onClick={() => setWriting(c.id)}>
              Reply
            </Button>
            <Button className="flex-1 px-2 gap-1.5 whitespace-nowrap" disabled={drafting !== null} onClick={() => void draft([{ ...p, waiting: [c] }], c.id)}>
              <Sparkles size={16} aria-hidden="true" />
              {drafting === c.id ? 'Writing…' : 'Write it for me'}
            </Button>
          </>
        )}
        <Button variant="quiet" className="px-2" disabled={busy === c.id} onClick={() => skip(c)}>
          Skip
        </Button>
      </div>
      {(has(c) || writing === c.id || isMediaOnly(c)) && <ReplyInInstagram text={drafts[c.id] ?? ''} href={commentLink(p.permalink, c.id)} onCopy={() => void learnFrom(c)} />}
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

  const problem = error || draftError || (data && !data.ok ? data.message : '');
  const shownPosts = all ? fresh : firstOnes(fresh, FIRST);
  const toWrite = fresh.reduce((n, p) => n + p.waiting.filter((c) => !has(c)).length, 0);

  return (
    <div className="flex flex-col gap-4">
      <PullIndicator pull={pull} refreshing={refreshing} />
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2 px-1">
          <div className="flex-1 min-w-0">
            <h2 className="m-0 font-display text-xl font-semibold">
              {!data ? (loading ? 'Looking for comments…' : 'Comments') : total ? `${total} new comment${total > 1 ? 's' : ''}` : data.ok ? 'All comments answered' : 'Comments'}
            </h2>
            {(updated != null || sent > 0) && (
              <p className="m-0 text-[13px] text-muted">
                {updated != null && (loading ? 'Checking Instagram…' : `Checked ${updated < 1 ? 'just now' : updated < 120 ? `${updated} min ago` : `${Math.round(updated / 60)} hours ago`}`)}
                {sent ? ` · ${sent} sent` : ''}
              </p>
            )}
          </div>
          <Button variant="quiet" aria-label="Refresh" className="px-3" disabled={loading} onClick={() => void refresh()}>
            <RefreshCw size={18} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
          </Button>
        </div>
        {!loading && !!data?.unchecked && (
          <p className="m-0 px-1 text-[13px] text-warn">
            Instagram was slow: {data.unchecked} older post{data.unchecked > 1 ? 's' : ''} not checked. Refresh to read the rest.
          </p>
        )}
        {!data && !loading && !error && !canCallServer() && <p className="m-0 px-1 text-sm text-warn">Sign in under Settings to read your comments here.</p>}
        {problem && <p className="m-0 px-1 text-sm went-wrong">{problem}</p>}
        {toWrite > 1 && (
          <Button variant="primary" className="min-h-13 text-base" disabled={drafting !== null} onClick={() => void draft(fresh, 'all')}>
            <Sparkles size={18} aria-hidden="true" />
            {drafting === 'all' ? 'Writing…' : toWrite < total ? 'Write the other replies for me' : `Write ${Math.min(total, 30)} replies for me`}
          </Button>
        )}
        {total > 0 && <p className="m-0 px-1 -mt-1 text-[13px] text-muted">Nothing is posted until you tap Send.</p>}

        {shownPosts.map((p) => (
          <Card key={p.mediaId}>
            {postHeader(p)}
            {p.waiting.map((c) => item(c, p))}
          </Card>
        ))}
        {total > FIRST && (
          <button type="button" aria-expanded={all} onClick={() => setAllShown(!all)} className="self-start min-h-11 px-1 text-[15px] font-semibold quiet-link cursor-pointer">
            {all ? 'Show fewer' : `Show ${total - FIRST} more`}
          </button>
        )}
      </section>

      <EngageSection settings={settings} quiet={toWrite > 1} />

      {optional > 0 && (
        <Fold title={`${optional} wrote back after your reply`} hint="You can leave these, or give a heart on Instagram">
            {followUps.map((p) => (
              <div key={p.mediaId} className="flex flex-col gap-2">
                {postHeader(p)}
                {p.waiting.map((c) => item(c, p))}
              </div>
            ))}
        </Fold>
      )}
    </div>
  );
}

/**
 * Reply in Instagram yourself: copy the draft, then open the comment there (paste, or send a GIF).
 * Once you reply there, the next refresh drops the comment from this list.
 */
function ReplyInInstagram({ text, href, onCopy }: { text: string; href: string | null; onCopy: () => void }) {
  const [copied, setCopied] = useState(false);
  const has = !!text.trim();
  async function copy() {
    await copyText(text.trim());
    onCopy();
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  if (!href && !has) return null;
  const link = 'inline-flex items-center gap-1.5 min-h-11 text-[13px] text-muted cursor-pointer';
  return (
    <div className="flex flex-wrap gap-x-5 -my-1">
      {has && (
        <button type="button" className={link} onClick={() => void copy()}>
          <Copy size={14} aria-hidden="true" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      )}
      {href && (
        <a href={href} target="_blank" rel="noreferrer" className={link} onClick={() => { if (has) void copyText(text.trim()).then(onCopy); }}>
          <ExternalLink size={14} aria-hidden="true" />
          {has ? 'Copy it and open Instagram' : 'Answer in Instagram'}
        </a>
      )}
    </div>
  );
}
