import { describe, expect, it } from 'vitest';
import { waitingFrom } from './comments';
import { isPermissionError, type IgComment } from './instagram';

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
