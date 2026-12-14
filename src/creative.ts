import { daysBetween } from './dates';

/**
 * The per-post creative choices that keep the feed from feeling the same, rotated by date so
 * the week has a mix: who the post is for, the caption style, the light and colour, and the
 * greeting on the cover. Pure, so it is tested and the same day always gets the same choice.
 */

const dayIndex = (date: string) => Math.abs(daysBetween('2026-01-01', date));

/** One in three Send posts is written for a particular person: those are the ones people forward. */
const SEND_TO = ['your mom', 'your best friend', 'your sister', 'a friend who lives far away', 'someone having a hard week', 'the person you share your morning coffee with'];

/** Light and colour rotate; softness, slow camera and the empty upper third stay (the house look). */
export const LIGHT_MOODS = [
  'golden sunrise light, warm amber and honey tones',
  'soft pink and peach dawn, pastel sky',
  'cool misty blue morning, soft silver light',
  'fresh green garden morning, dappled light through leaves',
  'bright clear morning, white and soft cream tones',
];

/** Cover greetings: "Good morning!" stays the most common (it is on 18 of the 19 top reels). The app
 *  now offers scored options (greetings.ts); this is only the brief's default. */
const GREETINGS = ['Good morning!', 'Good morning ☀️', 'Good morning!', 'Hello, new day', 'Good morning!', 'Morning, sunshine'];

export type LineType = 'thought' | 'wish';

/**
 * What the first line is, four days in seven a positive life thought, three a wish for the day.
 * Life thoughts reached the most people (13.5K and 5.7K on the top two), wishes got the most sends.
 */
export function lineTypeFor(date: string): LineType {
  return [1, 4, 6].includes(dayIndex(date) % 7) ? 'wish' : 'thought';
}

export const LINE_TYPES: Record<LineType, string> = { thought: 'Life thought', wish: 'Morning wish' };

export interface Creative {
  lineType: LineType;
  sendTo?: string;
  captionStyle: 'standard' | 'micro-story';
  lightMood: string;
  coverGreeting?: string;
}

export function creativeFor(date: string, opts: { ask: 'send' | 'save'; morning: boolean; format: string }): Creative {
  const n = dayIndex(date);
  return {
    lineType: lineTypeFor(date),
    sendTo: opts.ask === 'send' && opts.format !== 'story' && n % 3 === 0 ? SEND_TO[Math.floor(n / 3) % SEND_TO.length] : undefined,
    captionStyle: opts.format !== 'story' && n % 5 === 2 ? 'micro-story' : 'standard',
    lightMood: LIGHT_MOODS[n % LIGHT_MOODS.length],
    coverGreeting: opts.morning ? GREETINGS[n % GREETINGS.length] : undefined,
  };
}

/** The closing line for a post written for someone: "For your mom 🤍" (a dedication, never "send this"). */
export const sendToAsk = (who: string) => `For ${who} 🤍`;
