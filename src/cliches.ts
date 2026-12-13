/**
 * Quote-page clichés: lines people have scrolled past a thousand times. A post that uses one
 * reads like every other good-morning page. "Trust the journey" and "meant for you" are left out:
 * they are this page's own proven themes (voice.md).
 */
export const CLICHES = [
  'everything happens for a reason',
  'you are enough',
  "you're enough",
  'trust the process',
  'good vibes',
  'positive vibes',
  'new day new beginnings',
  'every day is a new beginning',
  'every morning is a new beginning',
  'a fresh start',
  'new chapter',
  'rise and shine',
  "you've got this",
  'you got this',
  'never give up',
  'keep going',
  'chase your dreams',
  'follow your dreams',
  'the best is yet to come',
  'one step at a time',
  'this too shall pass',
  'after every storm',
  'after the storm',
  'bloom where you are planted',
  'be the reason someone smiles',
  'start your day with a smile',
  'make today amazing',
  'make it count',
  'live laugh love',
  'the universe',
  'manifest',
  'self-love',
  'self love',
  'embrace',
  'unleash',
  'blessings',
  'radiate',
  'vibrant',
  'tapestry',
  'let your light shine',
  'shine bright',
  'spread kindness',
  'choose happiness',
  'happiness is a choice',
  'gratitude is the key',
  'attitude of gratitude',
  'small steps lead to big',
  'little by little',
  'deep breath',
  'you deserve',
  'be kind to yourself',
  'be gentle with yourself',
];

/** Pure: the clichés found in a text (lower-cased, as they appear in CLICHES). */
export function clichesIn(text: string): string[] {
  const low = ` ${text.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}'\s-]/gu, ' ').replace(/\s+/g, ' ')} `;
  return CLICHES.filter((c) => low.includes(` ${c} `));
}
