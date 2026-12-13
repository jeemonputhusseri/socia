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

export interface Creative {
  sendTo?: string;
  captionStyle: 'standard' | 'micro-story';
  lightMood: string;
  coverGreeting?: string;
}

export function creativeFor(date: string, opts: { ask: 'send' | 'save'; morning: boolean; format: string }): Creative {
  const n = dayIndex(date);
  return {
    sendTo: opts.ask === 'send' && opts.format !== 'story' && n % 3 === 0 ? SEND_TO[Math.floor(n / 3) % SEND_TO.length] : undefined,
    captionStyle: opts.format !== 'story' && n % 5 === 2 ? 'micro-story' : 'standard',
    lightMood: LIGHT_MOODS[n % LIGHT_MOODS.length],
    coverGreeting: opts.morning ? GREETINGS[n % GREETINGS.length] : undefined,
  };
}

/** The ask line for a post written for someone: "Send this to your mom 🤍". */
export const sendToAsk = (who: string) => `Send this to ${who} 🤍`;
