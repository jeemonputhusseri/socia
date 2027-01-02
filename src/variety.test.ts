import { describe, expect, it } from 'vitest';
import { buildRequest } from './brief';
import { creativeFor, DETAILS } from './creative';
import { searchWordFor } from './fresh';
import { defaultSettings } from './settings';
import { famousQuoteIdeas, QUOTE_COUNT, SEARCH_WORDS } from './quoteBank';
import { parseEngage } from '../netlify/lib/drafts';
import type { Post } from './db';

const post = (date: string, caption: string, firstLine = caption.split('\n')[0]): Post => ({
  id: `p-${date}`,
  date,
  time: '07:00',
  format: 'reel',
  theme: 'x',
  status: 'posted',
  caption,
  firstLine,
  created_at: '',
  updated_at: '',
  deleted_at: null,
});

describe('week drafts that do not repeat themselves', () => {
  it('gives each day of a week its own everyday detail and hook shape', () => {
    const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
    const c = week.map((d) => creativeFor(d, { ask: 'save', morning: true, format: 'reel' }));
    expect(new Set(c.map((x) => x.detail)).size).toBe(7);
    expect(new Set(c.map((x) => x.formula)).size).toBe(7);
    expect(DETAILS.join(' ')).not.toMatch(/\b(tea|coffee|chai)\b/);
  });

  it('picks the search word used least in the last two weeks', () => {
    const posts = [post('2026-12-10', 'A line\n\npeace and calm and joy'), post('2026-12-12', 'Another\n\npeace, hope, calm')];
    const w = searchWordFor('2026-12-16', posts, SEARCH_WORDS);
    expect(['kindness', 'gratitude', 'smile', 'happiness']).toContain(w);
    const req = buildRequest({ format: 'reel', date: '2026-12-16', settings: { ...defaultSettings, searchWords: SEARCH_WORDS }, posts, ask: 'save' });
    expect(req.searchWords).toHaveLength(1);
  });

  it('sends the newest first lines, not a random sample of old ones', () => {
    // 40 posts stored in id order, which is not date order.
    const posts = Array.from({ length: 40 }, (_, i) => post(`2026-${String(11 - (i % 2)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, `Line ${i}`));
    posts.push(post('2026-12-13', 'The newest line'));
    posts.sort((a, b) => a.firstLine!.localeCompare(b.firstLine!));
    const req = buildRequest({ format: 'reel', date: '2026-12-16', settings: defaultSettings, posts, ask: 'save' });
    expect(req.recentFirstLines).toContain('The newest line');
    expect(req.recentFirstLines.at(-1)).toBe('The newest line');
  });
});

describe('famous quotes pack', () => {
  it('has fixed, unique ids and attributes every quote', () => {
    const ideas = famousQuoteIdeas();
    expect(ideas).toHaveLength(QUOTE_COUNT);
    expect(new Set(ideas.map((i) => i.id)).size).toBe(QUOTE_COUNT);
    expect(ideas.every((i) => /\(\w[^)]+\)$/.test(i.text))).toBe(true);
    expect(ideas.map((i) => i.text).join(' ')).not.toMatch(/—/);
  });
});

describe('comments for other pages', () => {
  it('returns up to three different options, questions dropped', () => {
    expect(parseEngage('{"comments":["This stayed with me 🌸","Saving this one. Who else needed it?","This stayed with me 🌸","Needed this"]}').options).toEqual(['This stayed with me 🌸', 'Saving this one.', 'Needed this']);
    expect(parseEngage('{"comment":"Lovely words 🤍"}').options).toEqual(['Lovely words 🤍']);
    expect(parseEngage('not json').options).toEqual([]);
  });
});

describe('simple English', () => {
  it('flags hard words and long sentences, and passes plain captions', async () => {
    const { hardWordsIn, longSentences } = await import('./simple');
    expect(hardWordsIn('Find solace in the serene morning.')).toEqual(['solace', 'serene']);
    expect(hardWordsIn('Find a little calm this morning.')).toEqual([]);
    expect(longSentences(['One two three.', 'This sentence keeps going and going with far too many words for a reader who is new to English.'])).toHaveLength(1);
  });

  it('keeps no hard words in the famous quotes pack', async () => {
    const { hardWordsIn } = await import('./simple');
    expect(famousQuoteIdeas().flatMap((i) => hardWordsIn(i.text))).toEqual([]);
    expect(famousQuoteIdeas().map((i) => i.id)).not.toContain('famous-05');
  });
});

describe('viral themes pack', () => {
  it('has 200 simple, fresh ideas with video and hashtags, themes interleaved', async () => {
    const { viralThemeIdeas } = await import('./viralBank');
    const { hardWordsIn, longSentences } = await import('./simple');
    const { clichesIn } = await import('./cliches');
    const ideas = viralThemeIdeas();
    expect(ideas).toHaveLength(200);
    expect(new Set(ideas.map((i) => i.id)).size).toBe(200);
    expect(new Set(ideas.map((i) => i.text.toLowerCase())).size).toBe(200);
    for (const i of ideas) {
      expect(hardWordsIn(i.text), i.text).toEqual([]);
      expect(clichesIn(i.text), i.text).toEqual([]);
      expect(longSentences([i.text], 15), i.text).toEqual([]);
      expect(i.text).not.toMatch(/[—–]/);
      expect(i.note).toMatch(/Video: .+Hashtags to try: #\w+ #\w+/);
      expect(`${i.text} · ${i.note}`.length).toBeLessThanOrEqual(500);
    }
    const theme = (i: { note?: string }) => i.note?.split('. Video')[0];
    for (let k = 1; k < ideas.length; k++) expect(theme(ideas[k])).not.toBe(theme(ideas[k - 1]));
    expect(ideas[0].createdAt > famousQuoteIdeas().at(-1)!.createdAt).toBe(true);
  });
});

describe('lines picked in chat', () => {
  it('are simple, cliché-free, unique and new to the bank', async () => {
    const { myIdeas } = await import('./myIdeas');
    const { viralThemeIdeas } = await import('./viralBank');
    const { hardWordsIn } = await import('./simple');
    const { clichesIn } = await import('./cliches');
    const mine = myIdeas();
    const others = new Set([...famousQuoteIdeas(), ...viralThemeIdeas()].flatMap((i) => [i.id, i.text]));
    expect(new Set(mine.map((i) => i.id)).size).toBe(mine.length);
    for (const i of mine) {
      expect(others.has(i.id) || others.has(i.text)).toBe(false);
      expect(hardWordsIn(i.text)).toEqual([]);
      expect(clichesIn(i.text)).toEqual([]);
      expect(i.text).not.toContain('—');
      expect(`${i.text} · ${i.note}`.length).toBeLessThanOrEqual(500);
    }
  });
});
