import { beforeEach, describe, expect, it, vi } from 'vitest';

const answers: unknown[] = [];
const asked: { system: string; user: string }[] = [];
vi.mock('./ai', () => ({
  aiMissing: () => null,
  aiJson: async (system: string, user: string) => {
    asked.push({ system, user });
    return JSON.stringify(answers.shift());
  },
}));

import { draftEngage, draftReplies, learnedLines, needsRedo, parseEngage, readDrafts, softWords, toEnglish } from './drafts';
import { Draft, Engage } from '../functions/comments';

beforeEach(() => {
  answers.length = 0;
  asked.length = 0;
});
const change = { to: '@peace.page No more war', was: 'May the world open softly 🌿', now: 'Yes, we need kind hearts ❤️🌍' };

describe('the owner’s way of writing', () => {
  it('is in both prompts, with their latest changes and nobody’s name', async () => {
    answers.push({ drafts: [{ id: '1', reply: 'Happy to have you here ❤️' }] }, { comments: [{ text: 'Yes, peace begins with us 🌍' }] });
    await draftReplies('voice', [{ id: '1', text: 'Peace to all', username: 'x' }], [], 22000, [change]);
    await draftEngage('voice', 'page', 'Peace', 22000, undefined, [change]);
    expect(asked).toHaveLength(2);
    for (const a of asked) {
      expect(a.system).toContain('Say it straight');
      expect(a.system).toContain('I sent "Yes, we need kind hearts ❤️🌍"');
      expect(a.system).not.toContain('@peace.page');
    }
  });
  it('adds nothing when nothing was changed', () => expect(learnedLines([])).toEqual([]));
  it('passes the brand and repeat check as they write it', () => {
    expect(needsRedo([{ id: '1', reply: "Yes, the world doesn't need more powerful weapons. It needs more compassionate hearts. ❤️🌍" }, { id: '2', reply: 'I hope this year brings you lots of joy 🍃' }]).size).toBe(0);
  });
  it('is accepted by the server with the request, and older apps still work', () => {
    expect(Draft.safeParse({ action: 'draft', voice: '', items: [{ id: '1', text: 'a', username: '' }], learned: [change] }).success).toBe(true);
    expect(Draft.safeParse({ action: 'draft', voice: '', items: [{ id: '1', text: 'a', username: '' }] }).success).toBe(true);
    expect(Engage.safeParse({ action: 'engage', page: 'a', voice: '', learned: [change] }).success).toBe(true);
  });
});

describe('no family words in comments', () => {
  it('is in both prompts, and a reply with one is written again', async () => {
    answers.push({ drafts: [{ id: '1', reply: 'Good health to you and your family ❤️' }] }, { drafts: [{ id: '1', reply: 'Good health to you and yours ❤️' }] });
    expect(await draftReplies('v', [{ id: '1', text: 'Wishing you and yours a good year', username: '' }])).toEqual([{ id: '1', reply: 'Good health to you and yours ❤️' }]);
    expect(asked[0].system).toContain('Never write a family word');
    expect(asked[1].user).toContain('has a family word');
  });
  it('is found in other languages through the English', () => {
    expect([...needsRedo([{ id: '1', reply: 'Paz para tu familia', english: 'Peace to your family' }]).keys()]).toEqual(['1']);
  });
  it('leaves such a comment for a bigger page out, if another is there', async () => {
    answers.push({ comments: ['Call your mother today 🤍', 'Love starts with us 🌍'] }, { comments: [] });
    expect((await draftEngage('v', 'p', 'x')).options).toEqual(['Love starts with us 🌍']);
    expect(asked[1].user).toContain('Call your mother today');
    answers.push({ comments: ['Call your mother today 🤍'] }, { comments: [] });
    expect(asked[0].system).toContain('Never write a family word');
    expect((await draftEngage('v', 'p', 'x')).options).toHaveLength(1);
  });
});

describe('no peace, calm or hope they did not ask for', () => {
  it('finds the words, also through the English, and leaves normal ones alone', () => {
    expect(softWords('May this year bring you peace and quiet mornings')).toEqual(['peace', 'quiet']);
    expect(softWords('Here is to calm mornings, softly and gently')).toEqual(['calm', 'soft', 'gentl']);
    expect(softWords('May 2027 be your luckiest and happiest year so far. Good health and lots of joy 🙌❤️')).toEqual([]);
  });
  it('lets a word back when they used it first', () => {
    expect(softWords('Yes, peace is our greatest victory', 'Peace for the world')).toEqual([]);
    expect(softWords('Yes, peace and calm', 'Peace for the world')).toEqual(['calm']);
  });
  it('sends such a reply back, with the reason', async () => {
    answers.push({ drafts: [{ id: '1', reply: 'La mulți ani și ție', english: 'May you have peace and quiet mornings' }] }, { drafts: [{ id: '1', reply: 'La mulți ani! 🎊', english: 'Happy New Year!' }] });
    expect(await draftReplies('v', [{ id: '1', text: 'LA MULTI ANI!', username: '' }])).toEqual([{ id: '1', reply: 'La mulți ani! 🎊', english: 'Happy New Year!' }]);
    expect(asked[1].user).toContain('nobody writes "peace", "quiet"');
    expect(asked[0].system).toContain('NEVER wish people peace');
  });
  it('writes new comments for a bigger page in place of the soft ones', async () => {
    answers.push({ comments: ['May calm find you 🌿', 'Love this one ❤️'] }, { comments: [{ text: 'Me encanta ❤️', english: 'I love it' }, 'Stay soft 🤍'] });
    expect(await draftEngage('v', 'p', 'A smile is free')).toMatchObject({ options: ['Love this one ❤️', 'Me encanta ❤️'], english: { 'Me encanta ❤️': 'I love it' } });
  });
});

describe('English for other languages', () => {
  it('comes with a reply only when it says something new', () => {
    const items = [{ id: '1', text: 'a', username: '' }, { id: '2', text: 'b', username: '' }];
    expect(readDrafts('{"drafts":[{"id":"1","reply":"Así sea 🌿","english":"So be it"},{"id":"2","reply":"Good day ☀️","english":"Good day"}]}', items)).toEqual([{ id: '1', reply: 'Así sea 🌿', english: 'So be it' }, { id: '2', reply: 'Good day ☀️' }]);
  });
  it('goes with the new reply when the first one was sent back', async () => {
    answers.push({ drafts: [{ id: '1', reply: 'Absolutely', english: 'old' }] }, { drafts: [{ id: '1', reply: 'Que así sea 🌿', english: 'May it be so' }] });
    expect(await draftReplies('v', [{ id: '1', text: 'Amén a todos', username: '' }])).toEqual([{ id: '1', reply: 'Que así sea 🌿', english: 'May it be so' }]);
  });
  it('comes with comments for bigger pages, and their caption', () => {
    expect(parseEngage('{"comments":[{"text":"Sí, la paz primero ❤️","english":"Yes, peace first"},{"text":"Peace first 🌍","english":""}],"caption_english":"Peace for all"}')).toEqual({
      options: ['Sí, la paz primero ❤️', 'Peace first 🌍'],
      english: { 'Sí, la paz primero ❤️': 'Yes, peace first' },
      captionEnglish: 'Peace for all',
    });
  });
  it('translates comments, leaving out English ones and ids it was not asked about', async () => {
    answers.push({ comments: [{ id: '1', english: 'Happy New Year!' }, { id: '2', english: '' }, { id: '9', english: 'Someone else' }, { id: '3', english: 'Good day' }] });
    const out = await toEnglish([{ id: '1', text: 'La mulți ani!', post: 'Good morning, 2027' }, { id: '2', text: 'Hi' }, { id: '3', text: 'Good day!' }]);
    expect(out).toEqual([{ id: '1', english: 'Happy New Year!' }]);
    expect(asked[0].user).toContain('Good morning, 2027');
    expect(asked[0].system).toContain('Never two choices');
  });
});
