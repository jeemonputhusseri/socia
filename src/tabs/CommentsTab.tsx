import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, Send, Sparkles } from 'lucide-react';
import { Badge, Button, Card, CardHeader } from '../ui';
import type { Settings } from '../settings';
import { canCallServer } from '../api';
import { draftReplies, loadComments, sendReply, skipComment, useComments, type WaitingComment } from '../comments';

const ago = (iso: string) => {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 60) return `${mins}m ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
};

/** Comments waiting for a reply: Gemini drafts, you edit, you tap Send. Nothing posts on its own. */
export function CommentsTab({ settings }: { settings: Settings }) {
  const { loading, data, error } = useComments();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [itemError, setItemError] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(0);

  useEffect(() => {
    void loadComments(true);
  }, []);

  async function draftAll() {
    if (!data) return;
    setDrafting(true);
    setDraftError('');
    try {
      const items = data.posts.flatMap((p) => p.waiting.filter((c) => !drafts[c.id]).map((c) => ({ id: c.id, text: c.text, username: c.username, post: p.firstLine ?? undefined })));
      if (items.length) setDrafts({ ...drafts, ...(await draftReplies(items.slice(0, 30), settings.voice)) });
    } catch (e) {
      setDraftError((e as Error).message);
    } finally {
      setDrafting(false);
    }
  }

  async function send(c: WaitingComment) {
    const message = (drafts[c.id] ?? '').trim();
    if (!message) return;
    setBusy(c.id);
    setItemError((x) => ({ ...x, [c.id]: '' }));
    try {
      await sendReply(c.id, message);
      setSent((n) => n + 1);
    } catch (e) {
      setItemError((x) => ({ ...x, [c.id]: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  }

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
        <Button onClick={() => void loadComments(true)}>
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </Button>
      </Card>
    );
  }

  const total = data?.totals.waiting ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader
          title={!data ? (loading ? 'Checking comments…' : 'Comments') : total ? `${total} comment${total > 1 ? 's' : ''} waiting` : data.ok ? 'All caught up' : 'Comments'}
          right={
            <Button variant="quiet" aria-label="Refresh" className="px-2" disabled={loading} onClick={() => void loadComments(true)}>
              <RefreshCw size={18} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            </Button>
          }
        />
        <p className="m-0 text-xs text-muted">
          From your posts of the last 14 days. Reply within 2 hours of posting when you can: warm, short, a small question back. Nothing is posted until you tap Send.
          {sent ? ` ${sent} sent this visit.` : ''}
        </p>
        {total > 0 && (
          <Button variant="primary" disabled={drafting} onClick={() => void draftAll()}>
            <Sparkles size={16} aria-hidden="true" />
            {drafting ? 'Drafting…' : Object.keys(drafts).length ? 'Draft the rest' : `Draft ${Math.min(total, 30)} replies`}
          </Button>
        )}
        {!data && !loading && !error && !canCallServer() && <p className="m-0 text-xs text-warn">Sign in under Settings to read your comments here.</p>}
        {(error || draftError || (data && !data.ok && data.message)) && <p className="m-0 text-xs text-bad">{error || draftError || data?.message}</p>}
      </Card>

      {data?.posts.map((p) => (
        <Card key={p.mediaId}>
          <div className="flex items-start gap-2">
            <span className="flex-1 min-w-0 text-sm font-medium leading-snug">{p.firstLine ?? 'Post'}</span>
            {p.permalink?.startsWith('https://') && (
              <a href={p.permalink} target="_blank" rel="noreferrer" aria-label="Open the post on Instagram" className="text-muted shrink-0 p-1">
                <ExternalLink size={16} aria-hidden="true" />
              </a>
            )}
          </div>
          {p.waiting.map((c) => (
            <div key={c.id} className="rounded-xl border border-line p-3 flex flex-col gap-2">
              <div className="text-xs text-muted">
                {c.username ? `@${c.username}` : 'Someone'} · {ago(c.timestamp)}
                {c.followUp ? ' · wrote back after your reply' : ''}
                {c.likeCount ? ` · ${c.likeCount} ♥` : ''}
              </div>
              <div className="text-sm leading-snug">{c.text}</div>
              <label className="sr-only" htmlFor={`reply-${c.id}`}>
                Reply to {c.username ? `@${c.username}` : 'this comment'}
              </label>
              <textarea
                id={`reply-${c.id}`}
                rows={2}
                value={drafts[c.id] ?? ''}
                placeholder="Write a reply, or tap Draft above"
                onChange={(e) => setDrafts({ ...drafts, [c.id]: e.target.value })}
                className="w-full rounded-xl border border-line bg-ground p-2.5 text-[13px] leading-relaxed"
              />
              {itemError[c.id] && <p className="m-0 text-xs text-bad">{itemError[c.id]}</p>}
              <div className="flex gap-2">
                <Button variant="primary" className="flex-1 min-h-9 text-xs" disabled={busy === c.id || !(drafts[c.id] ?? '').trim()} onClick={() => void send(c)}>
                  <Send size={14} aria-hidden="true" />
                  {busy === c.id ? 'Sending…' : 'Send reply'}
                </Button>
                <Button className="min-h-9 text-xs" disabled={busy === c.id} onClick={() => void skipComment(c)}>
                  Skip
                </Button>
              </div>
            </div>
          ))}
        </Card>
      ))}
    </div>
  );
}
