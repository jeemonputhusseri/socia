import type { Idea } from './ideas';

/**
 * Lines the creator picked in chat and asked to keep in the idea bank. Each settings update adds
 * the new ones once (ids are fixed, so an idea already there, used or deleted, is never re-added).
 */
const PICKED: { id: string; at: string; text: string; video: string; tags: string }[] = [
  {
    id: 'mine-001',
    at: '2026-12-17T12:00:00.000Z',
    text: 'Happy Friday! Your coffee is hot and the weekend is almost here.',
    video: 'a bright yellow cup of coffee with steam on a sunny wooden table, next to a small vase of daisies moving in a light breeze',
    tags: '#fridayvibes #morningcoffee',
  },
  {
    id: 'mine-002',
    at: '2026-12-17T12:00:01.000Z',
    text: 'Happy Friday! Play your favourite song and dance with your tea.',
    video: 'a cup of tea with steam on a sunny kitchen counter, light curtains swaying at an open window, a small old radio beside the cup',
    tags: '#fridayvibes #happyfriday',
  },
];

export function myIdeas(): Idea[] {
  return PICKED.map((p) => ({
    id: p.id,
    text: p.text,
    note: `Happy, fun Friday line. Video: ${p.video}, no people, no text. Hashtags to try: ${p.tags}.`,
    source: 'text',
    createdAt: p.at,
    updatedAt: p.at,
  }));
}
