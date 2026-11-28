/**
 * Hook check for a calm, faceless good-morning page.
 *
 * Adapted from hookscore.py in the instagram-agent plugin (MIT, Copyright (c) 2026 Jake Schincariol;
 * see THIRD_PARTY_NOTICES.md). The original scores business talking-head hooks: it rewards money
 * figures and "stakes" words, and rated every real first line of this page WEAK. Kept: length,
 * weak openers, speaking to "you", and the dealbreakers. Dropped: the money and stakes scoring.
 * Added: whether the line holds a picture the reader can see. Like the original, this is not a
 * view predictor; the Numbers tab is the real judge.
 */

export interface HookFormula {
  name: string;
  template: string;
  example: string;
}

/** The first four are this page's own winning shapes (voice.md); the rest are plugin formulas that fit it. */
export const FORMULAS: HookFormula[] = [
  { name: 'Morning hope', template: '{One hopeful line about the day ahead}.', example: "Today doesn't need to be perfect to be good." },
  { name: 'Meant for you', template: 'What is meant for you {will find its way, in its own time}.', example: 'What is meant for you will not need to be chased.' },
  { name: 'Small joy', template: '{A small thing you can see} is {reason enough to smile}.', example: 'Warm coffee and a quiet window still count as a good start.' },
  { name: 'Weakness reframe', template: "{A trait people call a flaw} isn't a flaw. It's {the strength in it}.", example: "Being sensitive isn't a flaw. It's how you notice the little things." },
  { name: 'Nobody tells you', template: 'Nobody tells you that {a gentle truth}.', example: 'Nobody tells you that rest is part of the work.' },
  { name: 'Permission', template: 'You do not need {what people say you need}. {The kinder truth}.', example: "You don't need a perfect morning. You need a kind one." },
  { name: 'Gentle flip', template: '{A well-known saying, turned softly}.', example: 'Slow is still moving, and today you are allowed to go gently.' },
  { name: 'The kindest', template: 'The {kindest / quietest / best} {thing} is {the answer}.', example: 'The kindest thing you can do this morning is go slowly.' },
];

export type HookVerdict = 'STRONG' | 'OK' | 'WEAK';

export interface HookScore {
  score: number;
  verdict: HookVerdict;
  checks: { name: string; score: number; detail: string }[];
  weakest: string;
  flags: string[];
}

const WORD_RE = /[A-Za-z0-9$%'’-]+/g;
const NUMBER_RE = /\b\d[\d,]*(?:\.\d+)?\b/;
const words = (t: string) => t.replace(/(?<=\d),(?=\d)/g, '').match(WORD_RE) ?? [];
const clamp = (n: number) => Math.max(0, Math.min(100, n));
const low = (w: string) => w.toLowerCase().replace(/['’]/g, "'").replace(/^'|'$/g, '');

// Filler openers that spend the first second saying nothing. "Let", "just" and "today" are
// left out: "Let it go" and "Today is…" are natural openings on this page.
const WEAK_OPENERS = [
  'so', 'ok', 'okay', 'hey', 'hi', 'hello', 'guys', 'yo', 'alright', 'welcome', 'basically', 'honestly', 'look', 'listen', 'um',
  'i wanted', 'i want', 'one of', 'in this', 'in today', 'the thing', 'a lot', 'there is', 'there are', 'this is', 'it is', 'as a',
  'when it', "if you've", 'you know',
];

// Things the reader can see: the page's visuals (voice.md) and everyday images.
const PICTURES = new Set(
  (
    'coffee tea chai cup cups mug sunrise sunrises sunset sun sunlight sunshine sky skies cloud clouds rain raindrops window windows ' +
    'flower flowers bloom blooms blossom blossoms petal petals rose roses garden leaf leaves tree trees bird birds butterfly butterflies ' +
    'ocean sea waves beach mountain mountains river moon stars star morning mornings dawn light candle book books breeze dew grass ' +
    'path road home porch balcony smile smiles steam kitchen bread table door field fields snow'
  ).split(' '),
);

const IMPERATIVES = new Set(['stop', 'try', 'watch', 'read', 'save', 'take', 'start', 'never', 'always', "don't", 'dont', 'breathe', 'rest', 'smile', 'let', 'keep', 'go', 'be', 'remember', 'choose', 'trust']);

const DEALBREAKERS: [RegExp, string][] = [
  [/^\s*(?:stop scrolling|don'?t scroll)/i, 'Opens with "stop scrolling". Asking for attention proves you have not earned it.'],
  [/\b(?:in (?:this|today'?s) (?:video|reel)|i'?m going to show you|i'?ll show you how|i (?:want|wanted) to (?:talk|tell you|share)|let me tell you)\b/i, 'Video preamble. Delete it and open on the line itself.'],
  [/^\s*(?:hey |hi |what'?s up |welcome )/i, 'Greeting. Save "good morning" for the caption and the last card.'],
  [/(?:^|\s)#\w+/, 'Hashtag in the hook. Hashtags belong at the end of the caption.'],
  [/\p{Extended_Pictographic}/u, 'Emoji in the hook. The on-screen line has room for words, not emoji.'],
];

function checkLength(t: string) {
  const n = words(t).length;
  const chars = [...t.trim()].length;
  // 8 to 16 words: what this page's top 20 reels used (Life is Beautiful Playbook), not the plugin's 5 to 12.
  let s = n >= 8 && n <= 16 ? 100 : n < 8 ? 100 - (8 - n) * 15 : 100 - (n - 16) * 11;
  if (chars > 80) s -= 12; // past the page's 80-character first-line limit
  return { name: 'Length', score: clamp(s), detail: `${n} words, ${chars} characters (aim for 8 to 16 words, like your top reels)` };
}

function checkOpener(t: string) {
  const w = words(t).map(low);
  // Whole words only: "so" must not catch "some", "hi" must not catch "his".
  const hit = WEAK_OPENERS.find((o) => w.slice(0, o.split(' ').length).join(' ') === o);
  return hit ? { name: 'Opening', score: 40, detail: `Opens with filler: "${hit}". Start on the words that matter.` } : { name: 'Opening', score: 100, detail: 'Starts on the point.' };
}

function checkPicture(t: string) {
  const w = words(t).map(low);
  const seen = [...new Set(w.filter((x) => PICTURES.has(x)))];
  if (seen.length || NUMBER_RE.test(t)) return { name: 'Picture', score: 100, detail: seen.length ? `Something to see: ${seen.slice(0, 3).join(', ')}` : 'Has a number.' };
  return { name: 'Picture', score: 55, detail: 'No image the reader can see. Fine for a quote, stronger with one.' };
}

function checkAddress(t: string) {
  const l = t.toLowerCase();
  const first = low(words(t)[0] ?? '');
  if (/\b(you|your|you're|youre|yourself)\b/.test(l)) return { name: 'Speaks to you', score: 100, detail: 'Speaks to the reader.' };
  if (IMPERATIVES.has(first)) return { name: 'Speaks to you', score: 90, detail: `Gentle instruction ("${first}").` };
  if (/\b(i|my|me|we|our)\b/.test(l)) return { name: 'Speaks to you', score: 70, detail: 'First person, no reader named.' };
  return { name: 'Speaks to you', score: 35, detail: 'Nobody in the line. Voice rule: talk to one reader as "you".' };
}

export function scoreHook(line: string): HookScore {
  const checks = [checkLength(line), checkOpener(line), checkPicture(line), checkAddress(line)];
  const flags = DEALBREAKERS.filter(([rx]) => rx.test(line)).map(([, msg]) => msg);
  const scores = checks.map((c) => c.score);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const min = Math.min(...scores);
  // As in the original: the weakest property caps the hook.
  const score = Math.round(clamp(mean * 0.6 + min * 0.4 - flags.length * 15));
  const verdict: HookVerdict = score >= 70 && min >= 55 && !flags.length ? 'STRONG' : score >= 50 ? 'OK' : 'WEAK';
  const weakest = checks.reduce((a, b) => (b.score < a.score ? b : a)).name;
  return { score, verdict, checks, weakest, flags };
}
