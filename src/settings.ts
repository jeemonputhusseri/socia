import { TOP_ENGAGE_PAGES } from './quoteBank';
import { SCENE_BANK, type Scene } from './scenes';
import type { Idea } from './ideas';
import type { Todo } from './todos';
/** Default Settings, imported from ~/.claude/instagram/voice.md and plan.md (Nov 2026).
 *  Only what you change in the app is saved (ownSettings); everything else is read from here, so a new
 *  default reaches every device with the next version. */

export type DayKey = 'mon' | 'wed' | 'fri' | 'sat' | 'sun' | 'eve';

/** The caption template's body line. The old one ("add one picture or feeling") gave paragraphs that wandered off the quote. */
export const OLD_CAPTION_BODY = '{1-2 short sentences that add one picture or feeling. Plain words. Vary sentence length.}';
export const CAPTION_BODY = "{1-2 short sentences that carry on the quote's own thought: pick up its picture or feeling and take it one step further for the reader. Plain words. Vary sentence length.}";

/** Pieces of the video prompt template that changed on 19 Dec 2026 (richer colour, room for bold white text);
 *  saved templates get them once (App's settings update 12). */
export const OLD_PROMPT_LIGHT = 'Soft morning light: {light and colour for this post}.';
export const PROMPT_LIGHT = 'Morning light: {light and colour for this post}.';
export const OLD_PROMPT_COLOUR = 'Shallow depth of field, cinematic, natural colours.';
export const PROMPT_COLOUR = 'One clear subject, shallow depth of field, cinematic, rich colour and strong contrast.';
export const OLD_PROMPT_TEXT_SPACE = 'The upper third of the frame is soft, out-of-focus light with empty space.';
/** Until 28 Dec 2026. The words on a reel reach 42 to 47% down, and Socia picks their colour. */
export const THIRD_PROMPT_TEXT_SPACE = 'The upper third of the frame is simple and uncluttered (sky or a soft background, not bright white), with room for white text.';
export const PROMPT_TEXT_SPACE = 'The subject sits just below the middle of the frame; the whole upper half is simple and uncluttered (sky or a soft background).';

/** The line under every caption that tells a new viewer why to follow (19 Dec 2026 study: follows per
 *  1,000 new viewers had halved). Not an ask to share or tag. */
export const FOLLOW_LINE = 'Good morning and life quotes, waiting here for you ☀️';
/** Earlier follow lines (the first said a time and "every day"; reels go out five days a week). */
export const OLD_FOLLOW_LINES = ['A new good morning here every day at 7 ☀️'];

/** More proven winners for the remake bank (19 Dec 2026, the most-shared reels not in it yet, in
 *  simple English). */
export const MORE_REMAKES: { line: string; proof: string }[] = [
  { line: 'Let the warm morning sun fill your heart with joy.', proof: '10,842 shares' },
  { line: 'You rise bright today because you stayed strong yesterday.', proof: '7,789 shares' },
  { line: 'Every sunrise is a new chance to grow, glow and smile.', proof: '4,432 shares' },
  { line: 'Start your day with a happy heart. It is the best thing you can wear.', proof: '2,912 shares' },
  { line: 'No matter how long the night feels, morning will come.', proof: '2,764 shares' },
  { line: 'Find people who feel like sunlight.', proof: '2,730 shares' },
  { line: 'Life has a way of replacing what is lost with something better.', proof: '2,487 shares' },
  { line: 'Chase what makes you happy, not what stresses you out.', proof: '2,068 shares' },
];

export interface Slot {
  weekday: number; // 0 = Sunday ... 6 = Saturday
  time: string; // HH:MM, IST
  theme: string;
  set: DayKey;
  sticker?: 'poll' | 'addyours' | 'question';
  stickerText?: string;
  /** The first day it counts, so weeks before it stay as they were. */
  from?: string;
}

export interface Settings {
  voice: string;
  captionTemplate: string;
  signOff: string[]; // "{year}" is replaced with the post's year
  /** One line under the sign-off on every caption; '' for none. Unset means FOLLOW_LINE. */
  followLine?: string;
  /** The weekday whose reel is filmed on the phone (real footage, no AI); -1 for none. Unset means Friday. */
  filmDay?: number;
  oldLine: string;
  hashtagSets: Record<DayKey | 'hard', string[]>;
  slots: Slot[];
  /** The photo or carousel next to the reel: on these weekdays, at this time, from this day on. */
  postDays: { weekdays: number[]; time: string; from: string };
  /** The posting days are your own choice (setup): days Socia adds later stay out. */
  ownDays?: boolean;
  /** The week until `postDays.from`: one photo on Thursday, in the morning. */
  imageThursday: { time: string; firstDate: string; everyWeeks: number };
  /** One sendable carousel a month, in place of a photo. (Until `postDays.from`: of the reel on the first `weekday`.) */
  monthlyCarousel: { enabled: boolean; weekday: number };
  /** Bigger pages in your niche to leave a warm comment on, 5 a day in rotation (usernames). */
  engagePages?: string[];
  /** The Instagram handle this Socia manages, shown in the header (without @). */
  pageName?: string;
  /** The idea bank (ideas.ts). Read here, saved in its own rows (items.ts); the stored list is an old copy. */
  ideas?: Idea[];
  /** One-time profile jobs ticked off on Plan. */
  profileSetup?: { pinned: boolean; highlight: boolean };
  /** Your own jobs outside Socia, ticked off on Plan (todos.ts). Saved in their own rows, like ideas. */
  todos?: Todo[];
  /** The month (YYYY-MM) Instagram's Account status was last checked. */
  accountCheck?: string;
  /** Subjects the visuals rotate through (the house look stays the same). */
  sceneBank: Scene[];
  asks: { send: string; save: string };
  /** Ways to say each ask; Create rotates them so captions don't end with the same line every day. */
  askVariants: { send: string[]; save: string[] };
  askPhrases: string[];
  greetings: string[];
  searchWords: string[];
  bannedEmoji: string[];
  stockPhrases: string[];
  promptTemplate: string;
  negativePrompt: string;
  limits: { firstLineMin: number; firstLineMax: number; emojiMin: number; emojiMax: number; variationMin: number };
  /** Which reminders to send (India time): 6:15am today, 9pm tomorrow, Sunday 6pm, 8pm and 9pm comments. */
  notify: NotifyPrefs;
  /** Send on every reel and image (the default: sends reach new people), Save, or alternate them as a test.
   *  Carousels always ask for a save. */
  askMode: 'alternate' | 'send' | 'save';
  /** Set by the last one-time update (oldSettings.ts); a new default needs no new one. */
  settingsVersion?: number;
  /** true once the first-run setup is done or skipped; false to show it again. */
  onboarded?: boolean;
  /** The Sunday whose 2-week review was last finished, or null. */
  lastReview: string | null;
  /** Proven past winners to remake, in order, one a week (the playbook's remake bank). */
  remakeBank: { line: string; proof: string }[];
  /** The old copy of the comment ids you chose not to reply to; new ones get their own rows (items.ts). */
  commentSkips: string[];
}

export interface NotifyPrefs {
  today: boolean;
  tomorrow: boolean;
  sunday: boolean;
  comments: boolean;
  /** 7:05am: reshare today's post to your story (and the sticker, on sticker days). */
  story: boolean;
}

/** From this Monday: 7 reels and 2 posts a week (the owner, 1 Jan 2027). Until then 5 reels and one Thursday post. */
export const NEW_WEEK = '2027-01-04';

export const defaultSettings: Settings = {
  voice: [
    'Faceless quote page: text on calm visuals (sky, flowers, light, tea or coffee, nature). No voiceover.',
    'Audience: India 39% (Bengaluru, Chennai, Mumbai, Delhi, Pune), US 11%; mostly women, largest group 35-44.',
    'Talk to one tired, tender reader as "you". Warm, never preachy, never hustle.',
    'Short lines, soft words: gentle, calm, quiet, soft, heart, bloom, light, peace.',
    'Winning shapes: (1) good-morning hope reels, one hopeful line + "Good morning!", warm sunrise, coffee or flower visual; coffee and cup theme performs best;',
    '(2) "what is meant for you will find its way" and trust the journey; (3) smile, joy, sunrise, calm slow mornings;',
    '(4) reframe a "weakness" as a strength; (5) hard days and healing: weakest, at most once every two weeks.',
    'Avoid hustle words ("real ones", "hits different"), pure instructions ("give yourself a few minutes of stillness") and long run-on paragraphs.',
    'A day greeting in the caption roughly doubles shares: always include one on morning posts.',
    'First line 40 to 80 characters, starting with a word, not an emoji.',
    'Use emoji from 🦋 🤍 🌸 🌿 🍃 ☕ ☀️, about 2 to 6 per caption.',
  ].join('\n'),
  captionTemplate: [
    '{Quote line, 40-80 characters, lands whole before "... more". Starts with a word, not an emoji.}',
    '',
    CAPTION_BODY,
    '',
    '{Day greeting, required on morning posts: "Good morning. Wishing you a gentle Monday ☕"}',
    '',
    '{The ask, exactly once}',
  ].join('\n'),
  // One line: the handle repeats itself, and the © line put a personal name on a faceless page.
  signOff: ['Find beauty in the little things 🌸'],
  followLine: FOLLOW_LINE,
  filmDay: 5,
  oldLine: 'we remind you to appreciate life',
  hashtagSets: {
    mon: ['#goodmorning', '#morningcoffee', '#mondaymotivation', '#newbeginnings', '#lifeisbeautiful'],
    wed: ['#goodmorning', '#riseandshine', '#flower', '#yougotthis', '#lifeisbeautiful'],
    fri: ['#goodmorning', '#trusttheprocess', '#riseandshine', '#positivevibesonly', '#lifeisbeautiful'],
    sat: ['#goodmorning', '#weekendvibes', '#riseandshine', '#morningcoffee', '#lifeisbeautiful'],
    sun: ['#goodmorning', '#sundayvibes', '#flower', '#positivevibesonly', '#lifeisbeautiful'],
    eve: ['#goodevening', '#innerpeace', '#gentlereminders', '#positivevibesonly', '#lifeisbeautiful'],
    hard: ['#goodmorning', '#innerpeace', '#keepgoing', '#gentlereminders', '#lifeisbeautiful'],
  },
  slots: [
    { weekday: 1, time: '07:00', theme: 'Coffee and a new week', set: 'mon', sticker: 'poll', stickerText: 'Coffee or tea this morning? ☕🍵' },
    { weekday: 2, time: '07:00', theme: 'Sunrise and new hope', set: 'wed', from: NEW_WEEK },
    { weekday: 3, time: '07:00', theme: 'Remake of a past winner', set: 'wed', sticker: 'addyours', stickerText: 'Show your morning view 🌅' },
    { weekday: 4, time: '07:00', theme: 'Your quiet strength', set: 'fri', from: NEW_WEEK },
    { weekday: 5, time: '07:00', theme: 'Meant for you, trust the journey', set: 'fri', sticker: 'question', stickerText: 'What little thing made you smile this week?' },
    { weekday: 6, time: '07:00', theme: 'Calm slow morning', set: 'sat' },
    { weekday: 0, time: '07:00', theme: 'Smile and flowers', set: 'sun' },
  ],
  postDays: { weekdays: [2, 4], time: '19:00', from: NEW_WEEK },
  imageThursday: { time: '07:00', firstDate: '2026-12-10', everyWeeks: 1 }, // every Thursday (from 15 Dec 2026)
  monthlyCarousel: { enabled: true, weekday: 6 },
  pageName: 'life.is.beautiful_._',
  engagePages: TOP_ENGAGE_PAGES,
  sceneBank: SCENE_BANK,
  asks: {
    send: 'For anyone who needs a gentle start today 🌸',
    save: 'Save this for a morning you need it 🤍',
  },
  askVariants: {
    send: [
      'For anyone who needs a gentle start today 🌸',
      'For the friend you share your first coffee with ☕',
      'For someone you are thinking of this morning 🤍',
      'For the one who makes your mornings brighter ☀️',
      'For anyone who needs to hear it today 🌿',
      'For the person who came to mind first 🤍',
    ],
    save: [
      'Save this for a morning you need it 🤍',
      'Save this for the days that feel heavy 🌿',
      'Save this and come back to it tomorrow morning ☀️',
      'Save this for when you need a softer day 🌸',
    ],
  },
  askPhrases: ['send this to', 'save this for', 'save this', 'share this with', 'tag someone'],
  greetings: ['good morning', 'good evening', 'happy monday', 'happy tuesday', 'happy wednesday', 'happy thursday', 'happy friday', 'happy saturday', 'happy sunday', 'this morning'],
  // One per post, the least used lately (brief.ts), so "peace" isn't in every caption.
  searchWords: ['calm', 'peace', 'joy', 'hope', 'kindness', 'gratitude', 'smile', 'happiness'],
  bannedEmoji: ['✨', '🔥', '🚀', '💡', '🎯'],
  stockPhrases: ['delve', 'tapestry', 'embark', 'testament to', 'in today\'s fast-paced', 'unlock', 'elevate', 'game-changer', 'real ones', 'hits different', 'navigate the'],
  promptTemplate:
    'Vertical 9:16 video, 8 seconds. {Subject} {setting}, early morning. ' + PROMPT_LIGHT + ' {One gentle motion}. Very slow, smooth camera {push-in / drift}. Calm, peaceful, warm {weekday} morning mood. ' + PROMPT_COLOUR + ' ' + PROMPT_TEXT_SPACE + ' No people, no hands, no text, no letters, no logos, no watermark.',
  negativePrompt:
    'text, words, letters, captions, subtitles, logo, watermark, signature, people, hands, faces, fast motion, shaky camera, oversaturated, cartoon',
  limits: { firstLineMin: 40, firstLineMax: 80, emojiMin: 2, emojiMax: 6, variationMin: 0.55 },
  notify: { today: true, tomorrow: true, sunday: true, comments: true, story: true },
  commentSkips: [],
  askMode: 'send',
  // settingsVersion is left out on purpose: saved settings without it get the one-time update (oldSettings.ts).
  lastReview: null,
  // From the Life is Beautiful Playbook (Nov 2026): the order to remake them in.
  remakeBank: [
    { line: 'Everything that is out of your control should be out of your mind too.', proof: '18,922 shares' },
    { line: 'Like a flower, bloom in your own time.', proof: '91K likes, worked twice' },
    { line: "Let's welcome the day with a heart full of sunshine and a smile.", proof: '3.7M views' },
    { line: "Every sunrise is the universe's way of saying, let's start anew.", proof: '1.9M views' },
    { line: 'You deserve your joy without a reason.', proof: '288K reach' },
    { line: "Little by little, day by day, what's meant for you will find its way.", proof: '8,317 shares' },
    { line: 'Keep smiling, and one day life will get tired of upsetting you.', proof: '5,926 shares' },
    { line: 'Fill your cup with what makes you happy.', proof: '6,051 shares' },
    ...MORE_REMAKES,
  ],
};

/** Pure: same content, whatever the order of an object's keys. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a, b] as Record<string, unknown>[];
  return Object.keys({ ...x, ...y }).every((k) => same(x[k], y[k]));
}

/**
 * Pure: only the settings that differ from the app's own. Each is kept whole (change one theme and all
 * your posting days are yours), which the server and older versions of the app read the same way.
 */
export function ownSettings(s: Partial<Settings>): Partial<Settings> {
  return Object.fromEntries(Object.entries(s).filter(([k, v]) => v !== undefined && !same(v, defaultSettings[k as keyof Settings]))) as Partial<Settings>;
}

/** Pure: the full settings, from what was saved. */
export const withDefaults = (saved: Partial<Settings> | undefined): Settings => {
  const all = { ...defaultSettings, ...ownSettings(saved ?? {}) };
  // Themes you changed before the week got 7 reels: your days stay as they are, and the new ones join them.
  if (saved?.slots && !all.ownDays && !all.slots.some((s) => s.from)) {
    const added = defaultSettings.slots.filter((d) => d.from && !all.slots.some((s) => s.weekday === d.weekday));
    all.slots = [...all.slots, ...added].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7));
  }
  all.hashtagSets = { ...defaultSettings.hashtagSets, ...all.hashtagSets };
  // A prompt you edited keeps your words; only the sentence about the room for the text is corrected.
  return { ...all, promptTemplate: all.promptTemplate.replace(THIRD_PROMPT_TEXT_SPACE, PROMPT_TEXT_SPACE) };
};

/** The settings you can change on the Settings screen, by the name shown there. */
const NAMES: [string, (keyof Settings)[]][] = [
  ['page name', ['pageName']],
  ['voice', ['voice']],
  ['posting days and themes', ['slots']],
  ['film day', ['filmDay']],
  ['hashtags', ['hashtagSets']],
  ['what captions ask', ['askMode']],
  ['photo and carousel days', ['postDays', 'imageThursday']],
  ['monthly carousel', ['monthlyCarousel']],
  ['last lines', ['signOff']],
  ['follow line', ['followLine']],
  ['past winners', ['remakeBank']],
  ['pages to comment on', ['engagePages']],
  ['scenes', ['sceneBank']],
  ['reminders', ['notify']],
  ['writing rules', ['captionTemplate', 'oldLine', 'asks', 'askVariants', 'askPhrases', 'greetings', 'searchWords', 'bannedEmoji', 'stockPhrases', 'promptTemplate', 'negativePrompt', 'limits']],
];
/** Pure: the names of what you changed, for the Settings screen. */
export function changedNames(s: Settings): string[] {
  const own = ownSettings(s);
  return NAMES.filter(([, keys]) => keys.some((k) => k in own)).map(([name]) => name);
}

export function setForDay(settings: Settings, weekday: number): string[] {
  const slot = settings.slots.find((s) => s.weekday === weekday);
  return settings.hashtagSets[slot?.set ?? 'sat'];
}

/**
 * Instagram says it won't recommend posts to non-followers when they explicitly ask for shares or
 * tags, so the "send" ask is a soft dedication ("For anyone who needs…"), not an instruction. Saved
 * settings (and synced ones) that still hold "Send this to…" lines get the new ones when read.
 */
const SHARE_ASK = /\b(send this|share this|tag (someone|a friend))\b/i;

export function withoutShareAsks(s: Settings): Settings {
  const send = s.askVariants?.send?.filter((l) => !SHARE_ASK.test(l)) ?? [];
  const changed = SHARE_ASK.test(s.asks?.send ?? '') || send.length !== (s.askVariants?.send?.length ?? 0);
  if (!changed) return s;
  return {
    ...s,
    asks: { ...s.asks, send: SHARE_ASK.test(s.asks.send) ? defaultSettings.asks.send : s.asks.send },
    askVariants: { ...s.askVariants, send: send.length ? send : defaultSettings.askVariants!.send } as Settings['askVariants'],
  };
}

/** Pure: whether a caption line is its ask (an instruction like "Save this for…", or a "For …" dedication). */
export function isAskLine(line: string, s: Settings): boolean {
  const low = line.trim().toLowerCase();
  return s.askPhrases.some((p) => low.includes(p)) || (/^for (anyone|someone|everyone|the |your |a )/.test(low) && low.length <= 90);
}

/** The lines added under every caption: the sign-off, then the follow line. */
export function endLines(s: Settings, year: number | string = new Date().getFullYear()): string[] {
  const follow = s.followLine ?? FOLLOW_LINE;
  return [...s.signOff.map((l) => l.replace('{year}', String(year))), ...(follow.trim() ? [follow.trim()] : [])];
}

/** The weekday filmed on the phone (Friday unless changed; -1 turns it off). */
export const filmDayOf = (s: Settings) => s.filmDay ?? 5;
