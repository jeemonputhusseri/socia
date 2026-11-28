/**
 * Reading-time check for a reel's on-screen cards. Inspired by beats.py in the instagram-agent
 * plugin (MIT, Copyright (c) 2026 Jake Schincariol; see THIRD_PARTY_NOTICES.md), which times a
 * spoken script. This page's reels have no voiceover, so the question becomes: is each card on
 * screen long enough to read, does the first one appear at frame 1, and do the cards fit the clip?
 */

export interface Card {
  from: number;
  to: number;
  text: string;
}

export interface CardIssue {
  card: number | null; // index, or null for the whole reel
  message: string;
}

/** Seconds to read a card: a short glance to find it, then about 3 words a second. */
export function readSeconds(text: string): number {
  const n = text.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return Math.round((0.6 + n / 3) * 10) / 10;
}

export function checkCards(cards: Card[], lengthSec: number): CardIssue[] {
  const out: CardIssue[] = [];
  if (!cards.length) return [{ card: null, message: 'No on-screen cards.' }];
  const sorted = cards.map((c, i) => ({ ...c, i })).sort((a, b) => a.from - b.from);

  if (sorted[0].from > 0.3) out.push({ card: sorted[0].i, message: `The first card appears at ${sorted[0].from}s. Put the hook on screen from frame one.` });

  sorted.forEach((c, k) => {
    const shown = c.to - c.from;
    const need = readSeconds(c.text);
    if (shown <= 0) out.push({ card: c.i, message: `Card ${c.i + 1} ends before it starts (${c.from}s to ${c.to}s).` });
    else if (shown < need) out.push({ card: c.i, message: `Card ${c.i + 1} is on screen ${shown.toFixed(1)}s but needs about ${need}s to read. Give it more time or fewer words.` });
    const next = sorted[k + 1];
    if (next && next.from < c.to - 0.05) out.push({ card: next.i, message: `Card ${next.i + 1} starts before card ${c.i + 1} ends; they overlap.` });
  });

  const end = Math.max(...cards.map((c) => c.to));
  if (lengthSec > 0 && end > lengthSec + 0.5) out.push({ card: null, message: `Cards run to ${end}s but the clip is ${lengthSec}s. Trim a card or lengthen the clip.` });
  return out;
}
