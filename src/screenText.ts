import { db, type Post } from './db';
import { canCallServer, inBackground } from './api';

/**
 * What a post says: the words on its picture or video (what people actually see), else the
 * caption's first line. Instagram doesn't send on-screen text, so Gemini reads it off the cover.
 */
export function lineOf(p: Pick<Post, 'screenText' | 'firstLine'> | undefined | null): string | undefined {
  const shown = p?.screenText?.replace(/\s*\n\s*/g, ' ').trim();
  return shown || p?.firstLine || undefined;
}

/** Pure: posted posts whose cover hasn't been read yet, newest first (at most `max`). */
export function needsScreenText(posts: Post[], max = 6): Post[] {
  return posts
    .filter((p) => !p.deleted_at && p.status === 'posted' && p.igId && /^\d+$/.test(p.igId) && p.format !== 'story' && p.screenText === undefined)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, max);
}

let running = false;

/** Reads the cover words of up to six posts in the background and saves them on the posts. */
export async function fillScreenText(): Promise<number> {
  if (running || !canCallServer()) return 0;
  const todo = needsScreenText(await db.posts.toArray());
  if (!todo.length) return 0;
  running = true;
  try {
    const { texts } = await inBackground(
      'screentext-background',
      { payload: { screenText: { ids: todo.map((p) => p.igId!) } } },
      (v) => v as { texts: Record<string, string> },
    );
    const now = new Date().toISOString();
    const done = todo.filter((p) => typeof texts?.[p.igId!] === 'string').map((p) => ({ ...p, screenText: texts[p.igId!], updated_at: now }));
    if (done.length) await db.posts.bulkPut(done);
    return done.length;
  } catch {
    return 0; // tried again on the next check
  } finally {
    running = false;
  }
}
