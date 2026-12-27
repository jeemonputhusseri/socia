import { describe, expect, it } from 'vitest';
import type { CreateResponse } from './contracts';
import { sampleReel } from '../netlify/lib/sample';
import { coverFollows, coverLine, newerLine, withCover } from './cover';
import { lockQuote } from './quoteMode';

const reel = sampleReel as CreateResponse & { kind: 'reel' };
const [one, two] = reel.hooks.map((h) => h.line);
const synced = withCover(reel, one);

describe('the words on the video follow the caption', () => {
  it('takes the hook you pick, and the next one after it', () => {
    const next = coverFollows(synced, `${one}\n\nMore.`, two);
    expect(coverLine(next)).toBe(two);
    expect(coverLine(coverFollows(next, `${two}\n\nMore.`, one))).toBe(one);
    expect(coverLine(synced)).toBe(one); // the original is untouched
  });
  it('also when the caption line was typed by hand', () => {
    const own = withCover(reel, 'My own line today.');
    expect(coverLine(coverFollows(own, 'My own line today.\n\nMore.', two))).toBe(two);
  });
  it('leaves words written only for the video, and a credited quote', () => {
    const own = withCover(reel, 'Only on the video');
    expect(coverFollows(own, `${one}\n\nMore.`, two)).toBe(own);
    const rumi = lockQuote(reel, 'What you seek is seeking you.', 'Rumi');
    expect(coverFollows(rumi, rumi.caption, two)).toBe(rumi);
    expect(withCover(rumi, 'What you seek seeks you.').cards[0].text).toBe('What you seek seeks you.\n~ Rumi');
    expect(newerLine(rumi, rumi.caption)).toBeNull();
  });
  it('sees a video that still has the old line', () => {
    expect(newerLine(synced, `${two}\n\nMore.`)).toBe(two);
    expect(newerLine(synced, 'A line I typed.\n\nMore.')).toBe('A line I typed.');
    expect(newerLine(synced, `For tired moms\n\n${two}\n\nMore.`)).toBe(two); // after a lead line
  });
  it('is quiet when they agree', () => {
    expect(newerLine(synced, `${one}\n\nMore.`)).toBeNull();
    expect(newerLine(synced, `For tired moms\n\n${one.toUpperCase()} 🤍`)).toBeNull();
    expect(newerLine(synced, '')).toBeNull();
  });
  it('lets a photo have its own words, but not an old hook', () => {
    const photo = { ...reel, kind: 'image', textOnImage: 'Keep going' } as unknown as CreateResponse;
    expect(newerLine(photo, `${one}\n\nMore.`)).toBeNull();
    expect(newerLine(withCover(photo, one), `${two}\n\nMore.`)).toBe(two);
  });
});
