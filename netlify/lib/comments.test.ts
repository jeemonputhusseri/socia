import { describe, expect, it, vi } from 'vitest';
import { loadSkips, waitingFrom } from './comments';
import { foldReplies, isPermissionError, type IgComment } from './instagram';
import './drafts'; // loaded here (it brings in the Anthropic SDK), so a slow load can't time out a test

const c = (id: string, username: string, timestamp: string, replies: string[] = []): IgComment => ({
  id,
  text: `comment ${id}`,
  username,
  timestamp,
  likeCount: 0,
  replies: replies.map((u, i) => ({ id: `${id}-r${i}`, text: 'reply', username: u, timestamp })),
});

describe('comments waiting for a reply', () => {
  const list = [
    c('3', 'meera', '2026-11-28T03:00:00Z'),
    c('1', 'anu', '2026-11-28T01:00:00Z', ['life.is.beautiful_._']),
    c('2', 'Life.Is.Beautiful_._', '2026-11-28T02:00:00Z'), // your own comment
    c('4', 'ravi', '2026-11-28T00:30:00Z', ['someone_else']),
    c('5', 'spam_bot', '2026-11-28T04:00:00Z'),
  ];
  it('counts others, those you replied to, and lists the rest oldest first', () => {
    const w = waitingFrom(list, 'life.is.beautiful_._', new Set());
    expect(w.fromOthers).toBe(4);
    expect(w.replied).toBe(1);
    expect(w.waiting.map((x) => x.id)).toEqual(['4', '3', '5']);
  });
  it('brings a thread back when they write again after your reply', () => {
    const t = '2026-11-29T02:00:00Z';
    const thread: IgComment = {
      ...c('9', 'meera', '2026-11-29T01:00:00Z'),
      replies: [
        { id: '9-r1', text: 'Thank you 🤍', username: 'life.is.beautiful_._', timestamp: '2026-11-29T01:30:00Z' },
        { id: '9-r2', text: 'Tea, always!', username: 'meera', timestamp: t },
      ],
    };
    const w = waitingFrom([thread], 'life.is.beautiful_._', new Set());
    expect(w.waiting).toMatchObject([{ id: '9', lastId: '9-r2', text: 'Tea, always!', followUp: true }]);
    expect(w.replied).toBe(1);
    // Skipping remembers the latest message, so only a newer one brings it back.
    expect(waitingFrom([thread], 'life.is.beautiful_._', new Set(['9-r2'])).waiting).toHaveLength(0);
  });

  it('leaves out skipped comments', () => {
    expect(waitingFrom(list, 'life.is.beautiful_._', new Set(['5'])).waiting.map((x) => x.id)).toEqual(['4', '3']);
  });
  it('spots a missing permission', () => {
    expect(isPermissionError('(#10) Application does not have permission for this action')).toBe(true);
    expect(isPermissionError('Invalid OAuth access token')).toBe(false);
  });
});

describe('replies Instagram lists as top-level comments', () => {
  it('folds a reply to your reply back into its thread, where it counts as an optional follow-up', () => {
    const me = 'life.is.beautiful_._';
    const thread: IgComment = { ...c('1', 'anu', '2026-11-23T02:00:00Z'), replies: [{ id: '1-r', text: 'Thank you 🤍', username: me, timestamp: '2026-11-23T03:00:00Z' }] };
    const stray: IgComment = { ...c('2', 'anu', '2026-11-23T04:00:00Z'), parentId: '1-r' };
    const folded = foldReplies([thread, stray]);
    expect(folded).toHaveLength(1);
    const w = waitingFrom(folded, me, new Set());
    expect(w.waiting).toMatchObject([{ id: '1', lastId: '2', followUp: true }]);
  });
  it('keeps one whose parent is not in the list', () => {
    expect(foldReplies([{ ...c('5', 'ravi', '2026-11-23T04:00:00Z'), parentId: 'gone' }])).toHaveLength(1);
  });
});

describe('reading the drafted replies', () => {
  it('accepts the shapes Gemini uses and matches them to the comments', async () => {
    const { readDrafts } = await import('./drafts');
    const items = [
      { id: '1', text: 'a', username: 'x' },
      { id: '2', text: 'b', username: 'y' },
    ];
    expect(readDrafts('{"drafts":[{"id":"1","reply":"Hi"},{"id":"2","reply":"Yo"}]}', items)).toEqual([{ id: '1', reply: 'Hi' }, { id: '2', reply: 'Yo' }]);
    expect(readDrafts('[{"id":"2","reply":"Yo"}]', items)).toEqual([{ id: '2', reply: 'Yo' }]);
    expect(readDrafts('{"replies":["Hi","Yo"]}', items)).toEqual([{ id: '1', reply: 'Hi' }, { id: '2', reply: 'Yo' }]);
    expect(readDrafts('{"1":"Hi","2":{"reply":"Yo"}}', items)).toEqual([{ id: '1', reply: 'Hi' }, { id: '2', reply: 'Yo' }]);
    expect(readDrafts('```json\n{"drafts":[{"comment_id":"1","text":"Hi"}]}\n```', items)).toEqual([{ id: '1', reply: 'Hi' }]);
    expect(readDrafts('not json', items)).toBeNull();
  });
});

describe('reply drafts never ask questions', () => {
  it('removes a question sentence and keeps the rest', async () => {
    const { dropQuestions } = await import('./drafts');
    expect(dropQuestions('Good morning, dear 🌸 Coffee or tea today?')).toBe('Good morning, dear 🌸');
    expect(dropQuestions('So glad it spoke to you. What made you smile? Have a gentle day 🤍')).toBe('So glad it spoke to you. Have a gentle day 🤍');
    expect(dropQuestions('Thank you 🤍')).toBe('Thank you 🤍');
    expect(dropQuestions('How lovely?')).toBe('How lovely.');
  });
});

describe('what goes to Gemini for reply drafts', () => {
  it('sends the comment words, never the username', async () => {
    const { vi } = await import('vitest');
    const ai = await import('./ai');
    const spy = vi.spyOn(ai, 'aiJson').mockResolvedValue('{"drafts":[{"id":"1","reply":"Thank you 🤍"}]}');
    const { draftReplies } = await import('./drafts');
    await draftReplies('voice', [{ id: '1', text: 'So lovely', username: 'meera_k' }]);
    const sent = spy.mock.calls[0][1];
    expect(sent).toContain('So lovely');
    expect(sent).not.toContain('meera_k');
    spy.mockRestore();
  });
});

describe('reading comments in time', () => {
  it('pool keeps order, runs a few at a time and stops at the deadline', async () => {
    const { pool } = await import('./comments');
    // A made-up clock: a computer that is busy for a moment can't push the quick ones past the deadline.
    vi.useFakeTimers();
    let running = 0;
    let most = 0;
    const work = async (n: number) => {
      running++;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, n === 9 ? 500 : 10));
      running--;
      return n * 2;
    };
    const done = pool([1, 2, 3, 4, 5, 6, 9], 3, Date.now() + 150, work);
    await vi.advanceTimersByTimeAsync(150);
    const out = await done;
    vi.useRealTimers();
    expect(most).toBe(3);
    expect(out.slice(0, 6)).toEqual([2, 4, 6, 8, 10, 12]);
    expect(out[6]).toBeUndefined(); // too slow: left for the next refresh
  });

  it('myReplies lists your own replies newest first, without repeats', async () => {
    const { myReplies } = await import('./comments');
    const me = 'life.is.beautiful_._';
    const t = (h: number) => `2026-12-1${h}T00:00:00Z`;
    const list: IgComment[] = [
      { id: 'a', text: 'lovely', username: 'anu', timestamp: t(1), likeCount: 0, replies: [{ id: 'a1', text: 'Morning to you too ☕', username: me, timestamp: t(2) }] },
      { id: 'b', text: 'nice', username: 'ravi', timestamp: t(1), likeCount: 0, replies: [{ id: 'b1', text: 'Same here 🤍', username: me, timestamp: t(3) }, { id: 'b2', text: 'Morning to you too ☕', username: 'Life.Is.Beautiful_._', timestamp: t(4) }] },
    ];
    expect(myReplies(list, me)).toEqual(['Morning to you too ☕', 'Same here 🤍']);
  });
});

describe('comments as Instagram really sends them (17 Dec 2026)', () => {
  const me = 'life.is.beautiful_._';
  // Every reply comes twice: nameless inside its thread, and as its own entry with a parent_id (yours named).
  const raw = [
    { id: 'r1', text: '❤️❤️❤️', username: me, timestamp: '2026-12-14T03:00:00+0000', parent_id: 't1' },
    { id: 't1', text: '☕️❤️', timestamp: '2026-12-14T02:00:00+0000', replies: { data: [{ id: 'r1', text: '❤️❤️❤️', timestamp: '2026-12-14T03:00:00+0000' }] } },
    { id: 't2', text: 'So true', timestamp: '2026-12-14T04:00:00+0000' },
  ];

  it('folds your named reply into its thread, so an answered comment no longer waits', () => {
    const list: IgComment[] = raw.map((c: any) => ({ id: c.id, text: c.text, username: c.username ?? '', timestamp: c.timestamp, likeCount: 0, replies: (c.replies?.data ?? []).map((r: any) => ({ ...r, username: r.username ?? '' })), parentId: c.parent_id }));
    const threads = foldReplies(list);
    expect(threads.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(threads[0].replies[0].username).toBe(me);
    const w = waitingFrom(threads, me, new Set());
    expect(w.waiting.map((x) => x.id)).toEqual(['t2']);
    expect(w.replied).toBe(1);
  });

  it('reads a post in one call, plus a name look-up only for a new unanswered comment', async () => {
    const { Ig } = await import('./instagram');
    const calls: string[] = [];
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      calls.push(String(url));
      const body = String(url).includes('/comments') ? { data: raw } : { username: 'meera_k' };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const ig = await Ig.connect('IGtest');
    const threads = await ig.comments('m1');
    spy.mockRestore();
    expect(calls).toHaveLength(2); // the list, and one name for t2
    expect(threads.find((t) => t.id === 't2')?.username).toBe('meera_k');
    expect(waitingFrom(threads, me, new Set()).waiting.map((x) => x.id)).toEqual(['t2']);
  });
});

describe('skipped comments', () => {
  const fake = (settings: unknown, items: unknown) => {
    const q = (result: unknown): any => new Proxy({}, { get: (_, k) => (k === 'then' ? (ok: any) => ok(result) : () => q(result)) });
    return { from: (t: string) => q(t === 'settings' ? settings : items) } as any;
  };
  it('reads the rows and the old list in Settings together', async () => {
    const skips = await loadSkips(fake({ data: { data: { commentSkips: ['1'] } } }, { data: [{ id: 'skip:2' }] }));
    expect([...skips]).toEqual(['1', '2']);
  });
  it('still reads the old list before the new table exists', async () => {
    const skips = await loadSkips(fake({ data: { data: { commentSkips: ['1'] } } }, { data: null, error: { message: 'no table' } }));
    expect([...skips]).toEqual(['1']);
  });
});
