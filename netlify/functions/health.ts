import { latestPost } from '../lib/engagePosts';
import { dbHint, serverDb } from '../lib/db';
import { configuredModel, modelStatus } from '../lib/gemini';
import { claudeJson, claudeModel, claudeReason } from '../lib/ai';
import { loadToken } from '../lib/pull';
import { Ig, isPermissionError } from '../lib/instagram';
import { loadComments, loadSkips, waitingFrom } from '../lib/comments';
import { realInsta } from '../lib/postingReal';
import { findPhotos, getPhoto } from '../lib/photos';

/** Can the token read comments? Tries the newest post; reports only ok / the fix, never the comments. */
async function commentAccess(db: NonNullable<ReturnType<typeof serverDb>>): Promise<string> {
  try {
    const ig = await Ig.connect((await loadToken(db)).token);
    const me = (await ig.me()).username ?? '';
    // Counts only, from the 3 newest posts listed live: when, what Instagram says, what Socia can read.
    const recent = (await ig.media(3)).map(async (m) => {
      const read = await ig.comments(m.id);
      const replies = read.reduce((n, c) => n + c.replies.length, 0);
      const w = waitingFrom(read, me, new Set()).waiting;
      const waiting = `${w.length} [${w.map((x) => `${x.lastId === x.id ? 'comment' : 'reply'}${x.username ? (x.username.toLowerCase() === me.toLowerCase() ? ' MINE' : ' named') : ' nameless'}${x.followUp ? ' follow-up' : ''}`).join(', ')}]`;
      return `${m.timestamp.slice(0, 16)} ${m.media_product_type ?? m.media_type ?? ''}: ${m.comments_count ?? '?'} on Instagram, ${read.length} read + ${replies} replies, ${waiting} waiting`;
    });
    const lines = await Promise.all(recent);
    // Exactly what the Comments tab gets (30 days, skips applied), described without names.
    const full = await loadComments(db, await loadSkips(db));
    const kinds = full.posts.map(
      (p) =>
        `${p.postedAt.slice(5, 10)}: ${p.waiting.map((x) => `${x.lastId === x.id ? 'comment' : 'reply'}${x.username ? (x.username.toLowerCase() === me.toLowerCase() ? ' MINE' : '') : ' nameless'}${x.followUp ? ' follow-up' : ''}`).join(', ')}`,
    );
    return `ok · ${lines.join(' | ')} || app view: ${full.ok ? `${full.totals.waiting} new + ${full.totals.followUps} optional; ${kinds.join(' / ') || 'nothing'}` : full.message}`;
  } catch (e) {
    const msg = (e as Error).message;
    return isPermissionError(msg) ? 'needs the comments permission on the token' : `error · ${msg.slice(0, 160)}`;
  }
}

/** Do photos come from Pixabay? One search and one photo; the photo is not kept. */
async function photoAccess(key: string): Promise<string> {
  try {
    const found = await findPhotos(key, 'flowers window');
    if (!found.length) return 'the search works, but found nothing';
    const { bytes, type } = await getPhoto(found[0].file);
    return `ok · ${found.length} found, one came through (${type}, ${Math.round(bytes.byteLength / 1000)} KB)`;
  } catch (e) {
    return `error · ${(e as Error).message}`;
  }
}

/**
 * GET /api/health: is the server set up? Reports only yes/no per part and a fix to try,
 * never data or secret values, so it needs no sign-in.
 */
export default async (req?: Request): Promise<Response> => {
  // The deep checks (?ai=1 makes a real request to each AI, ?comments=1 several Instagram calls)
  // cost a little, so they run at most once every 10 minutes; sooner, the saved result is shown.
  const params = req ? new URL(req.url).searchParams : new URLSearchParams();
  const wantGemini = params.get('ai') === '1' || params.get('gemini') === '1';
  const wantComments = params.get('comments') === '1';
  const cacheDb = wantGemini || wantComments ? serverDb() : null;
  let cached: { at: string; fields: Record<string, string> } | null = null;
  if (cacheDb) {
    const { data } = await cacheDb.from('secrets').select('value').eq('name', 'state:health_deep').maybeSingle();
    try {
      const c = data?.value ? (JSON.parse(data.value) as { at: string; fields: Record<string, string> }) : null;
      if (c && Date.now() - Date.parse(c.at) < 10 * 60_000) cached = c;
    } catch {
      cached = null;
    }
  }
  const probe = wantGemini && !cached;
  const deepComments = wantComments && !cached;
  const out: Record<string, string> = {
    claude: process.env.MOCK_AI === '1' ? 'sample mode' : process.env.ANTHROPIC_API_KEY ? `set · ${claudeModel()} writes everything` : 'missing (add ANTHROPIC_API_KEY in Netlify)',
    gemini: process.env.MOCK_AI === '1' ? 'sample mode' : process.env.GEMINI_API_KEY ? (process.env.ANTHROPIC_API_KEY ? 'set · backup only' : 'set') : 'missing',
    clips: process.env.PIXABAY_API_KEY?.trim() ? 'set' : 'missing (add PIXABAY_API_KEY in Netlify to find free clips)',
    login: process.env.ALLOWED_EMAIL && process.env.SUPABASE_PUBLISHABLE_KEY ? 'ready' : process.env.ALLOWED_EMAIL ? 'needs SUPABASE_PUBLISHABLE_KEY' : 'needs ALLOWED_EMAIL',
  };

  // Does Claude answer? A one-line request at low effort (a fraction of a cent); the key is never shown.
  const claudeKey = process.env.ANTHROPIC_API_KEY;
  if (claudeKey && process.env.MOCK_AI !== '1') {
    if (probe) {
      const t = Date.now();
      out.claudeModel = await claudeJson(claudeKey, 'Return only JSON.', 'Return {"ok":true}', { fast: true, budgetMs: 20000 })
        .then((text) => `${claudeModel()} · ok, answered in ${((Date.now() - t) / 1000).toFixed(1)}s${text.includes('ok') ? '' : ' (odd reply)'}`)
        .catch((e) => `${claudeModel()} · ${claudeReason(e)}`);
    } else {
      out.claudeModel = `${claudeModel()} · add ?ai=1 to test it`;
    }
  }

  // Does the Gemini model exist for this key? (Listing models is free; the key is never shown.)
  const key = process.env.GEMINI_API_KEY;
  if (key && process.env.MOCK_AI !== '1') {
    if (probe) {
      const st = await modelStatus(key).catch(() => null);
      out.geminiModel = !st ? 'could not check' : `${st.model} · ${st.ok ? 'ok, ' : ''}${st.detail}`;
    } else {
      out.geminiModel = `${configuredModel()} · add ?ai=1 to test it`;
    }
  }

  const pixabay = process.env.PIXABAY_API_KEY?.trim();
  if (pixabay && deepComments) out.photos = await photoAccess(pixabay);

  const db = serverDb();
  if (!db) {
    out.supabase = 'not configured';
    out.fix = 'Add SUPABASE_URL and SUPABASE_SECRET_KEY in Netlify, then redeploy.';
  } else {
    // Real reads (not just a HEAD check), so a wrong URL or key shows up here.
    const [token, last] = await Promise.all([
      db.from('secrets').select('name').eq('name', 'ig_token').maybeSingle(),
      db.from('pull_runs').select('finished_at,ok,error').order('started_at', { ascending: false }).limit(1),
    ]);
    const failed = token.error ?? last.error;
    if (failed) {
      out.supabase = 'error';
      out.fix = dbHint(failed.code, failed.message);
    } else {
      out.supabase = 'ok';
      out.instagram = token.data ? 'token stored' : process.env.IG_TOKEN ? 'IG_TOKEN set, waiting for the first pull' : 'no token yet';
      const run = last.data?.[0];
      if (run) out.lastPull = `${run.finished_at ?? 'running'} · ${run.ok ? 'ok' : 'failed'}`;
      // Watch time needs 0004_watch_time.sql; counts only.
      const watch = await db.from('ig_media').select('id', { count: 'exact', head: true }).not('avg_watch_ms', 'is', null);
      out.watchTime = watch.error
        ? /avg_watch_ms|column/i.test(watch.error.message)
          ? 'needs 0004_watch_time.sql'
          : 'could not check'
        : `ready · ${watch.count ?? 0} post${watch.count === 1 ? '' : 's'} with watch time so far`;
      // Reading comments makes several Instagram calls, so it runs only when asked: ?comments=1
      // Reading other pages for Engage (IG_DISCOVERY_TOKEN); a real read of @instagram only with ?comments=1.
      out.readingPages = process.env.IG_DISCOVERY_TOKEN?.trim() ? 'IG_DISCOVERY_TOKEN set · add ?comments=1 to test it' : 'off (add IG_DISCOVERY_TOKEN for Engage)';
      if (deepComments && process.env.IG_DISCOVERY_TOKEN?.trim()) {
        const r = await latestPost('', 'instagram');
        out.readingPages = r.post ? 'ok · read the latest post of a public page' : `not working · ${r.detail ?? r.note ?? 'no post came back'}`;
      }
      if (token.data && deepComments) {
        out.comments = await commentAccess(db);
        // May Socia post photos and carousels? Only asks how many are left today; posts nothing.
        out.posting = await realInsta(db)
          .then((ig) => ig.quota())
          .then((q) => `ok · ${q.used} of ${q.total} used in the last 24 hours`)
          .catch((e: Error) => (isPermissionError(e.message) ? 'needs instagram_business_content_publish on the token' : `error · ${e.message.slice(0, 160)}`));
        const { data: errs } = await db.from('secrets').select('value').eq('name', 'state:draft_errors').maybeSingle();
        out.draftErrors = errs?.value ? (JSON.parse(errs.value) as { at: string; error: string }[]).slice(-3).map((x) => `${x.at.slice(5, 16)} ${x.error}`).join(' | ') : 'none logged';
      }
    }
  }
  if (cached) {
    Object.assign(out, cached.fields, { deepChecks: `saved ${Math.round((Date.now() - Date.parse(cached.at)) / 60_000)} min ago (they run at most every 10 min)` });
  } else if (cacheDb && (probe || deepComments)) {
    const fields = Object.fromEntries(['claudeModel', 'geminiModel', 'comments', 'posting', 'draftErrors', 'readingPages', 'photos'].filter((k) => out[k]).map((k) => [k, out[k]]));
    await cacheDb.from('secrets').upsert({ name: 'state:health_deep', value: JSON.stringify({ at: new Date().toISOString(), fields }), expires_at: null, updated_at: new Date().toISOString() });
  }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};

export const config = { path: '/api/health' };
