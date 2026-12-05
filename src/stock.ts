/**
 * Search links for free real footage and photos (Pexels, Pixabay): the alternative to the AI prompts.
 * Only the search words go in the link; nothing about you or your page.
 */
export type StockKind = 'video' | 'photo';

export interface StockLink {
  site: 'Pexels' | 'Pixabay';
  url: string;
}

export function stockLinks(term: string, kind: StockKind): StockLink[] {
  const q = encodeURIComponent(term.trim().replace(/\s+/g, ' '));
  if (!q) return [];
  return kind === 'video'
    ? [
        { site: 'Pexels', url: `https://www.pexels.com/search/videos/${q}/?orientation=portrait` },
        { site: 'Pixabay', url: `https://pixabay.com/videos/search/${q}/` },
      ]
    : [
        { site: 'Pexels', url: `https://www.pexels.com/search/${q}/?orientation=portrait` },
        { site: 'Pixabay', url: `https://pixabay.com/images/search/${q}/` },
      ];
}
