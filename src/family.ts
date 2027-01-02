/**
 * Posts never mention family members (the owner's rule, 1 Jan 2027): no mum, dad, sister, brother and
 * the like, so a post speaks to every reader. Used by the writer (create.ts), the idea bank and the
 * check before posting. Words the owner types are theirs: those are only pointed out.
 */
const FAMILY =
  /(?<![\p{L}\p{N}])(?:mums?|moms?|mumm?y|mommy|mama|amma|mothers?|dads?|daddy|papa|fathers?|parents|sis|sisters?|bro|brothers?|siblings?|sons?|daughters?|grand(?:ma|pa|mas|pas|mothers?|fathers?|parents?|son|daughter|children)|aunt(?:y|ie|ies|s)?|uncles?|cousins?|husbands?|wife|wives|family|families|familylove)(?![\p{L}\p{N}])/giu;

/** Pure: the family words in a text, each once, in lower case. */
export function familyIn(text: string): string[] {
  return [...new Set((text.match(FAMILY) ?? []).map((w) => w.toLowerCase()))];
}

/** The same rule for replies and for comments on other pages. */
export const NO_FAMILY_IN_COMMENTS =
  '- Never write a family word (no mum, mom, dad, parents, sister, brother, son, daughter, husband, wife, "your family"), in any language, also when they or their post use one. Wish it to "you and yours", or say "someone you love".';

/** The rule the post writer and the reviewer carry. */
export const NO_FAMILY =
  '- Never mention family members or family anywhere in the post (no mum, mom, dad, parents, sister, brother, son, daughter, grandparents, husband, wife, "your family"). Speak to "you", or say "a friend", "someone you love". If the theme, the idea or a past post names one, keep its feeling and leave the family word out. Only the creator\'s own quote, word for word, may hold one.';
