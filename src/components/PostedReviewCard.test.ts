import { describe, expect, it } from 'vitest';
import { fixedCaption } from './PostedReviewCard';
import { postedPrompt } from '../../netlify/lib/postedReview';

describe('reviewing a live post', () => {
  it('fixedCaption makes each fix once, only where its text still is', () => {
    const c = 'Line one.\n\nSave this for later 🤍\n\n#a #b';
    expect(fixedCaption(c, [{ find: 'Save this for later', replace: 'Save this for a heavy morning' }, { find: 'not there', replace: 'x' }])).toBe(
      'Line one.\n\nSave this for a heavy morning 🤍\n\n#a #b',
    );
  });

  it('the prompt is built from what Instagram says, with the page usual for comparison', () => {
    const request = { theme: 'Calm', voice: 'v', avoid: [], recentFirstLines: [] } as never;
    const p = postedPrompt(
      { request, mediaId: '1', usual: { views: 800, sharesPer100: 1.2 } },
      { caption: 'As posted line.\n\nBody', mediaType: 'VIDEO', productType: 'REELS', timestamp: '2026-12-12T01:30:00+0000', likes: 40, comments: 3, imageUrl: null },
      { views: 1000, shares: 25, saves: 10, reach: 900 },
      true,
    );
    expect(p).toContain('AS IT ACTUALLY WENT OUT');
    expect(p).toContain('CAPTION AS POSTED:\nAs posted line.');
    expect(p).toContain('views 1000 (this page usually gets about 800)');
    expect(p).toContain('2.5 per 100 views; usual 1.2');
    expect(p).toContain('read the text on the picture');
  });
});
