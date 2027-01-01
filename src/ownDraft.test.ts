import { describe, expect, it } from 'vitest';
import { breakLine, emptyDraft, named, untouched } from './ownDraft';
import { DraftLine, type ReelDraft } from './reelDraft';

const empty = emptyDraft('a', '2027-01-01T10:00:00.000Z');
const saying = (...texts: string[]): ReelDraft => ({ ...empty, parts: [{ ...empty.parts[0], lines: texts.map((text) => ({ ...empty.parts[0].lines[0], text })) }] });

describe('a reel draft of your own', () => {
  it('starts empty, on no day, and is untouched until something is in it', () => {
    expect([empty.day, empty.tune, empty.parts.length]).toEqual([null, true, 1]);
    expect(untouched(empty)).toBe(true);
    expect(untouched(saying('Smile'))).toBe(false);
    expect(untouched({ ...empty, caption: 'Hello' })).toBe(false);
    expect(untouched({ ...empty, id: 'new-year' })).toBe(false);
  });
  it('is called by its own words, and a draft from elsewhere keeps its name', () => {
    expect(named(saying('Smile once', 'today.')).title).toBe('Smile once today.');
    expect(named({ ...saying('  '), title: 'Old' }).title).toBe('New reel');
    expect(named({ ...saying('Smile'), id: 'new-year', title: 'Good morning' }).title).toBe('Good morning');
    expect(named(saying('a'.repeat(150))).title).toHaveLength(100);
  });
});

describe('a long line broken up', () => {
  const line = DraftLine.parse({ text: 'one two three four', letters: 'bold', size: 80, at: 0, move: 'words' });
  const set = (text: string) => ({ size: 96, lines: text.split(' ') });
  it('comes in line by line, no larger than it was, with its own animation', () => {
    const rows = breakLine(line, 6, 8, set);
    expect(rows.map((r) => [r.text, r.at, r.size, r.move])).toEqual([['one', 0, 80, 'words'], ['two', 0.5, 80, 'words'], ['three', 1, 80, 'words'], ['four', 1.5, 80, 'words']]);
  });
  it('keeps every word when there is little room, and its time', () => {
    expect(breakLine({ ...line, at: 4 }, 6, 2, set).map((r) => [r.text, r.at])).toEqual([['one', 4], ['two three four', 4]]);
  });
});
