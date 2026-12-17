import type { Idea } from './ideas';

/**
 * Famous quotes that keep doing well on Instagram life and morning pages, added to the idea bank
 * once (15 Dec 2026). Old, attributed lines (mostly public domain): never another page's own
 * original line, which would be reposting their work. Plan my week uses up to 3 ideas a week;
 * each can be posted with the author on screen, or said again in a fresh line of the page's own.
 */
const QUOTES: [string, string][] = [
  ["Isn't it nice to think that tomorrow is a new day with no mistakes in it yet?", 'L. M. Montgomery'],
  ['Just living is not enough. One must have sunshine, freedom, and a little flower.', 'Hans Christian Andersen'],
  ['With freedom, books, flowers, and the moon, who could not be happy?', 'Oscar Wilde'],
  ['Faith is the bird that feels the light and sings when the dawn is still dark.', 'Rabindranath Tagore'],
  ['Clouds come floating into my life, no longer to carry rain or usher storm, but to add colour to my sunset sky.', 'Rabindranath Tagore'],
  ["You can't cross the sea merely by standing and staring at the water.", 'Rabindranath Tagore'],
  ['Let your life lightly dance on the edges of Time like dew on the tip of a leaf.', 'Rabindranath Tagore'],
  ['We suffer more often in imagination than in reality.', 'Seneca'],
  ['As long as you live, keep learning how to live.', 'Seneca'],
  ['The happiness of your life depends upon the quality of your thoughts.', 'Marcus Aurelius'],
  ['Very little is needed to make a happy life; it is all within yourself, in your way of thinking.', 'Marcus Aurelius'],
  ['Nature does not hurry, yet everything is accomplished.', 'Lao Tzu'],
  ['Adopt the pace of nature: her secret is patience.', 'Ralph Waldo Emerson'],
  ['Write it on your heart that every day is the best day in the year.', 'Ralph Waldo Emerson'],
  ['It is not length of life, but depth of life.', 'Ralph Waldo Emerson'],
  ['Keep your face to the sunshine and you cannot see a shadow.', 'Helen Keller'],
  ['In the midst of winter, I found there was, within me, an invincible summer.', 'Albert Camus'],
  ["Don't judge each day by the harvest you reap but by the seeds that you plant.", 'Robert Louis Stevenson'],
  ["I'm not afraid of storms, for I'm learning how to sail my ship.", 'Louisa May Alcott'],
  ['Hope is the thing with feathers that perches in the soul.', 'Emily Dickinson'],
  ['No act of kindness, no matter how small, is ever wasted.', 'Aesop'],
  ['How wonderful it is that nobody need wait a single moment before starting to improve the world.', 'Anne Frank'],
  ['The future depends on what you do today.', 'Mahatma Gandhi'],
  ["Yesterday is but today's memory, and tomorrow is today's dream.", 'Kahlil Gibran'],
  ["It's not what you look at that matters, it's what you see.", 'Henry David Thoreau'],
  ['Even the darkest night will end and the sun will rise.', 'Victor Hugo'],
  ['Act as if what you do makes a difference. It does.', 'William James'],
  ['The best way to cheer yourself up is to try to cheer somebody else up.', 'Mark Twain'],
  ['When it comes to life the critical thing is whether you take things for granted or take them with gratitude.', 'G. K. Chesterton'],
  ['Gratitude is not only the greatest of virtues, but the parent of all others.', 'Cicero'],
  ['To love oneself is the beginning of a lifelong romance.', 'Oscar Wilde'],
  ['Arise, awake, and stop not till the goal is reached.', 'Swami Vivekananda'],
];

const NOTE = 'Famous quote. Post it with the name on screen, or say the same truth in simple everyday words of your own.';

/**
 * Taken out on 16 Dec 2026 for hard or old-fashioned words (simple English rule). Kept in the list
 * above so every other quote keeps its id; App removes them from banks that already had them.
 */
export const RETIRED_QUOTES = ['famous-05', 'famous-07', 'famous-22', 'famous-29', 'famous-30'];

/** The pack as idea-bank ideas, with fixed ids so adding it on two devices never makes doubles. */
export function famousQuoteIdeas(at = '2026-12-15T00:00:00.000Z'): Idea[] {
  return QUOTES.flatMap(([q, who], i) => (RETIRED_QUOTES.includes(`famous-${String(i + 1).padStart(2, '0')}`) ? [] : [{
    id: `famous-${String(i + 1).padStart(2, '0')}`,
    text: `"${q}" (${who})`,
    note: NOTE,
    source: 'text' as const,
    // A second apart, oldest first in the list's order, so Plan my week takes them in this order.
    createdAt: new Date(Date.parse(at) + i * 1000).toISOString(),
    updatedAt: at,
  }]));
}

export const QUOTE_COUNT = QUOTES.length - RETIRED_QUOTES.length;

/** Pages in the niche to comment on every day (15 Dec 2026): big, active quote pages, mostly Indian audiences. */
export const TOP_ENGAGE_PAGES = ['thegoodquote', 'the.success.club', 'motivation_line', 'thewritersaying', 'zindagi_lessons'];

/** The search words a post rotates through (one per post, the least used lately). */
export const SEARCH_WORDS = ['calm', 'peace', 'joy', 'hope', 'kindness', 'gratitude', 'smile', 'happiness'];
