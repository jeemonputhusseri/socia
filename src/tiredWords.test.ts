import { describe, expect, it } from 'vitest';
import { swapTired, tiredWords } from './tiredWords';

describe('tired words', () => {
  it('finds each word once across every list, the longest form only', () => {
    expect(tiredWords('Let us delve into the tapestry of a slow morning.', ['delve', 'tapestry']).words).toEqual(['delve into', 'tapestry']);
    expect(tiredWords('You’ve got this. It is a serene day.').words).toEqual(["you've got this", 'serene']);
  });
  it('finds the patterns, and leaves this page\'s own themes alone', () => {
    expect(tiredWords("It's not just coffee, it's a ritual.").patterns).toHaveLength(1);
    expect(tiredWords('Trust the journey, even on the slow days. Look at the landscape.')).toEqual({ words: [], patterns: [] });
  });
  it('swaps only what is right in any sentence, and keeps a capital letter', () => {
    expect(swapTired('Delve into the quiet. Unlock the door.')).toBe('Look at the quiet. Unlock the door.');
  });
});
