import { describe, expect, it } from 'vitest';
import { clichesIn } from './cliches';
import { writtenText } from '../netlify/functions/create';
import { sampleImage, sampleReel } from '../netlify/lib/sample';

describe('clichés', () => {
  it('finds worn phrases, ignoring case, emoji and curly apostrophes', () => {
    expect(clichesIn('Rise and shine 🌸 You’ve got this.')).toEqual(['rise and shine', "you've got this"]);
    expect(clichesIn('Every day is a new beginning, so EMBRACE it!')).toEqual(['every day is a new beginning', 'embrace']);
  });
  it('leaves fresh lines and the page’s own themes alone', () => {
    expect(clichesIn('Warm chai and a half-open curtain still count as a good start.')).toEqual([]);
    expect(clichesIn('What is meant for you will find its way. Trust the journey.')).toEqual([]);
    expect(clichesIn('Embraced by the morning')).toEqual([]); // whole words only
  });
  it('writtenText covers what a reader sees, not the prompts', () => {
    const reel = writtenText(sampleReel);
    expect(reel).toContain(sampleReel.hooks[0].line);
    expect(reel).toContain(sampleReel.cards[1].text);
    expect(reel).not.toContain(sampleReel.prompts[0].prompt);
    expect(writtenText(sampleImage)).toContain(sampleImage.textOnImage);
  });
});
