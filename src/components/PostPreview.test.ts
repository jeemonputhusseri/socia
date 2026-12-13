import { describe, expect, it } from 'vitest';
import { beforeMore } from './PostPreview';

describe('beforeMore', () => {
  it('shows a short caption whole', () => {
    expect(beforeMore('One line.\n\nTwo.')).toEqual({ shown: 'One line.\nTwo.', more: false });
  });
  it('shows at most two lines', () => {
    expect(beforeMore('First line.\n\nSecond line.\n\nThird line.')).toEqual({ shown: 'First line.\nSecond line.', more: true });
  });
  it('cuts a long first line on a word', () => {
    const long = 'Warm chai and a half-open curtain still count as a good start, even on the mornings that feel heavy and slow and grey.';
    const out = beforeMore(long, 60);
    expect(out.more).toBe(true);
    expect(out.shown.length).toBeLessThanOrEqual(60);
    expect(long.startsWith(out.shown)).toBe(true);
    expect(out.shown.endsWith(' ')).toBe(false);
  });
});
