import { describe, expect, it } from 'vitest';
import { lineOf, needsScreenText } from './screenText';
import { parseScreenText, SCREEN_TEXT_PROMPT, ScreenTextRequest } from '../netlify/lib/screenText';
import type { Post } from './db';

const post = (over: Partial<Post>): Post =>
  ({ id: 'x', date: '2026-12-14', time: '07:00', format: 'reel', theme: 't', status: 'posted', igId: '178', created_at: '', updated_at: '', deleted_at: null, ...over }) as Post;

describe('words on the picture', () => {
  it('names a post by its on-screen words, else the caption line', () => {
    expect(lineOf(post({ firstLine: 'The house was asleep.', screenText: 'You are allowed\nto start small.' }))).toBe('You are allowed to start small.');
    expect(lineOf(post({ firstLine: 'The house was asleep.', screenText: '' }))).toBe('The house was asleep.');
    expect(lineOf(post({ firstLine: 'Caption line' }))).toBe('Caption line');
  });

  it('reads only posted, unread, non-story posts, newest first', () => {
    const list = needsScreenText([
      post({ id: 'a', date: '2026-12-10' }),
      post({ id: 'b', date: '2026-12-14' }),
      post({ id: 'c', screenText: '' }),
      post({ id: 'd', format: 'story' }),
      post({ id: 'e', status: 'ready' }),
      post({ id: 'f', igId: undefined }),
    ]);
    expect(list.map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('cleans the reply and leaves out greetings and handles', () => {
    expect(parseScreenText('{"text":"  You are allowed \\n\\n to start   small. ","greeting":"Good morning"}')).toBe('You are allowed\nto start small.');
    expect(parseScreenText('```json\n{"text":""}\n```')).toBe('');
    expect(parseScreenText('not json')).toBe('');
    expect(SCREEN_TEXT_PROMPT).toMatch(/greeting/);
    expect(SCREEN_TEXT_PROMPT).toMatch(/@handles/);
    expect(ScreenTextRequest.safeParse({ screenText: { ids: ['1789', 'bad id'] } }).success).toBe(false);
  });
});
