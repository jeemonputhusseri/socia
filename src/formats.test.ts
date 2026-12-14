import { describe, expect, it } from 'vitest';
import { CreateResponse } from './contracts';
import { buildRequest, hasCaption, hashtagsFor, planSlot } from './brief';
import { defaultSettings } from './settings';
import { IMAGE_THEME } from './week';
import { reconcile } from './stats';
import { sampleCarousel, sampleImage } from '../netlify/lib/sample';

describe('image and carousel packages', () => {
  it('the samples match the contract the server checks Gemini against', () => {
    expect(CreateResponse.safeParse(sampleImage).success).toBe(true);
    expect(CreateResponse.safeParse(sampleCarousel).success).toBe(true);
  });

  it('a carousel needs 5 to 7 slides', () => {
    expect(CreateResponse.safeParse({ ...sampleCarousel, slides: sampleCarousel.slides.slice(0, 4) }).success).toBe(false);
  });

  it('every feed format has a caption; story frames do not', () => {
    expect([hasCaption('reel'), hasCaption('image'), hasCaption('carousel'), hasCaption('story')]).toEqual([true, true, true, false]);
  });
});

describe('planSlot', () => {
  it('knows reel days, image Thursdays and rest days', () => {
    expect(planSlot('2026-11-30', defaultSettings)?.format).toBe('reel'); // Monday
    expect(planSlot('2026-12-10', defaultSettings)).toMatchObject({ format: 'image', theme: IMAGE_THEME }); // image Thursday
    expect(planSlot('2026-12-17', defaultSettings)?.format).toBe('image'); // every Thursday now
    expect(planSlot('2026-12-17', { ...defaultSettings, imageThursday: { ...defaultSettings.imageThursday, everyWeeks: 2 } })).toBeUndefined(); // every other week: the other Thursday
    expect(planSlot('2026-12-03', defaultSettings)).toBeUndefined(); // before the first image Thursday
    expect(planSlot('2026-12-01', defaultSettings)).toBeUndefined(); // Tuesday rest
  });

  it("an image Thursday's request carries its time, theme and hashtags", () => {
    const req = buildRequest({ format: 'image', date: '2026-12-10', settings: defaultSettings, posts: [], ask: 'send' });
    expect(req).toMatchObject({ format: 'image', time: defaultSettings.imageThursday.time, theme: IMAGE_THEME });
    expect(req.hashtags).toEqual(hashtagsFor('2026-12-10', defaultSettings));
    expect(req.hashtags).toHaveLength(5);
  });
});

describe('Instagram carousels', () => {
  it('come in from the pull as carousel posts', () => {
    const [row] = reconcile([], [
      { id: '9', posted_at: '2026-11-20T01:30:00+0000', media_type: 'CAROUSEL_ALBUM', product_type: 'FEED', permalink: null, first_line: 'x', views: 1, reach: 1, likes: 0, comments: 0, shares: 0, saves: 0, insights_at: null },
    ]);
    expect(row.format).toBe('carousel');
  });
});
