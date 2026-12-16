/**
 * Simple English: many of the page's readers speak English as a second language, and short
 * everyday words reach more people than clever ones (user's rule, 16 Dec 2026). Used by every
 * writing prompt (posts, replies, comments on other pages) and by the caption check.
 */

/** Words that read as fancy, poetic or old: each has a plain word that says the same. */
export const HARD_WORDS = [
  'solace', 'serene', 'serenity', 'tranquil', 'tranquility', 'tranquillity', 'ethereal', 'usher', 'amidst', 'amid', 'whilst',
  'profound', 'myriad', 'resonate', 'resonates', 'endeavour', 'endeavor', 'tapestry', 'epiphany', 'ephemeral', 'melancholy',
  'reverie', 'luminous', 'bestow', 'behold', 'yearn', 'yearning', 'solitude', 'contemplate', 'introspection', 'cultivate',
  'abundance', 'harmonious', 'euphoria', 'tenacity', 'perseverance', 'resilience', 'resilient', 'transcend', 'kindle', 'unwavering',
  'undeniable', 'inevitably', 'nevertheless', 'henceforth', 'thus', 'hence', 'therein', 'wherein', 'ponder', 'fleeting', 'cascade',
  'symphony', 'embark', 'delve', 'intricate', 'mundane', 'tumultuous', 'nurturing', 'cherished', 'radiance', 'whimsical',
];

/** The rule every writing prompt carries. */
export const SIMPLE_ENGLISH = [
  'SIMPLE ENGLISH (many readers speak English as a second language; simple words reach more people):',
  '- Everyday words a 12-year-old knows at once, mostly short ones. If a simpler word says it, use it (calm, not tranquil; hard, not arduous; keep going, not persevere).',
  '- Short sentences, one idea each, under 15 words. The first line under 12 words when it can be.',
  `- No idioms, slang, poetic or old-fashioned words. Never words like: ${HARD_WORDS.slice(0, 24).join(', ')}.`,
];

const words = (s: string) => s.replace(/[^\p{L}\s'’-]/gu, ' ').split(/\s+/).filter(Boolean);

/** Pure: the hard words used in a text (each once, as written in HARD_WORDS). */
export function hardWordsIn(text: string): string[] {
  const used = new Set(words(text.toLowerCase()));
  return HARD_WORDS.filter((w) => used.has(w));
}

/** Pure: sentences longer than `max` words. */
export function longSentences(sentences: string[], max = 18): string[] {
  return sentences.filter((s) => words(s).length > max);
}
