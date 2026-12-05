import { describe, expect, it } from 'vitest';
import { stockLinks } from './stock';

describe('stockLinks', () => {
  it('builds portrait video searches on Pexels and a Pixabay video search', () => {
    expect(stockLinks('tea  steam window', 'video')).toEqual([
      { site: 'Pexels', url: 'https://www.pexels.com/search/videos/tea%20steam%20window/?orientation=portrait' },
      { site: 'Pixabay', url: 'https://pixabay.com/videos/search/tea%20steam%20window/' },
    ]);
  });

  it('builds photo searches for image posts', () => {
    expect(stockLinks('white flowers', 'photo').map((l) => l.url)).toEqual([
      'https://www.pexels.com/search/white%20flowers/?orientation=portrait',
      'https://pixabay.com/images/search/white%20flowers/',
    ]);
  });

  it('escapes odd characters and skips empty terms', () => {
    expect(stockLinks('rain / window?', 'video')[0].url).toContain('rain%20%2F%20window%3F');
    expect(stockLinks('   ', 'video')).toEqual([]);
  });
});
