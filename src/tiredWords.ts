import { clichesIn } from './cliches';
import { hardWordsIn } from './simple';

/**
 * The one place that says which words are tired: hard words (simple.ts), quote-page clichés
 * (cliches.ts), the phrases in Settings, and the few "AI-sounding" ones below that could turn up
 * on a good-morning page. The check before posting (check.ts) is the only thing that shows them.
 *
 * SWAPS and PATTERNS are cut down from the instagram-agent plugin's ig-human/slop.json
 * (MIT License, Copyright (c) 2026 Jake Schincariol, see THIRD_PARTY_NOTICES.md). Its business
 * words ("leverage", "synergy") were dropped on 27 Dec 2026: this page never uses them. A word with
 * a plain swap that is right in any sentence can be fixed on a tap; the others are only pointed out.
 */
const SWAPS: Record<string, string> = {
  "delve into": "look at",
  "delve": "look",
  "embark on": "start",
  "foster": "",
  "unlock": "",
  "elevate": "",
  "transformative": "",
  "crucial": "important",
  "remarkable": "",
  "testament to": "",
  "beacon": "",
  "treasure trove": "",
  "moreover": "also",
  "furthermore": "also",
  "additionally": "also",
  "ultimately": "in the end",
  "when it comes to": "",
  "in order to": "to",
  "effortlessly": "easily",
  "captivating": "",
  "let's face it": "",
  "here's the thing": "",
  "picture this": "",
  "imagine a world where": "imagine if",
  "we've all been there": "",
  "let that sink in": "",
  "food for thought": "",
  "at the end of the day": "",
  "read that again": "",
  "this is your sign to": "",
  "little did i know": "",
  "and just like that": "",
  "nobody is talking about this": "",
  "no one is talking about this": "",
  "this changed everything": "",
  "follow for more": "",
  "double tap if": "",
  "tag someone who needs this": "",
  "share this with someone who needs it": "",
  "let me know in the comments": "",
  "drop a comment below": "",
};

const PATTERNS: { rx: RegExp; name: string; fix: string }[] = [
  { rx: /\bit'?s not (?:just|only) [^.!?\n]{2,60}[,.] it'?s\b/i, name: '"It\'s not just X, it\'s Y"', fix: 'say the one thing you mean' },
  { rx: /\bnot only\b[^.!?\n]{2,80}\bbut also\b/i, name: '"Not only X but also Y"', fix: 'make it two sentences' },
  { rx: /\b(?:this|it) is(?:n'?t| not) about [^.!?\n]{2,60}[.!] it'?s about\b/i, name: '"It isn\'t about X. It\'s about Y."', fix: 'lead with Y' },
  { rx: /\b\w+, \w+, and \w+\./i, name: 'Three things in a row', fix: 'use two' },
  { rx: /\b(?:follow for more|tag someone who|double tap if|share this if|comment below if)\b/i, name: 'Asking for follows or tags', fix: 'take it out; Instagram shows those posts to fewer people' },
];

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const termRx = (find: string, flags = 'i') => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRx(find).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, `${flags}u`);
const straight = (s: string) => s.replace(/[’]/g, "'");

export interface TiredWords {
  /** Each tired word once, however many lists hold it. */
  words: string[];
  patterns: { name: string; fix: string }[];
}

/** Pure: the tired words and patterns in a text. `extra` is the list in Settings. */
export function tiredWords(text: string, extra: string[] = []): TiredWords {
  const t = straight(text);
  const swaps = Object.keys(SWAPS).filter((w) => termRx(w).test(t));
  const found = [...new Set([...swaps, ...clichesIn(t), ...hardWordsIn(t), ...extra.map((w) => w.toLowerCase()).filter((w) => t.toLowerCase().includes(w))])];
  // Longest first, so "delve into" stands for "delve" too.
  const words = [...found].sort((a, b) => b.length - a.length).filter((w, i, all) => !all.slice(0, i).some((longer) => longer.includes(w)));
  return { words, patterns: PATTERNS.filter((p) => p.rx.test(t)).map(({ name, fix }) => ({ name, fix })) };
}

const SWAPPABLE = Object.entries(SWAPS).filter(([, to]) => to).sort((a, b) => b[0].length - a[0].length);

/** Pure: puts the plain word in place of each tired one that has a sure swap. */
export function swapTired(text: string): string {
  return SWAPPABLE.reduce((t, [find, to]) => t.replace(termRx(find, 'gi'), (m) => (m[0] === m[0].toUpperCase() ? to.charAt(0).toUpperCase() + to.slice(1) : to)), text);
}
