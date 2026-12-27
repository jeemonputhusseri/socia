/** First line reduced to letters and digits, so emoji, curly quotes and spacing don't break a match. */
export function lineKey(line: string | null | undefined): string {
  return (line ?? '')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 40);
}
