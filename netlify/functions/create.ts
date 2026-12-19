import { CarouselPackage, CreateRequest, ImagePackage, ReelPackage, StoryPackage, type CreateResponse } from '../../src/contracts';
import { sampleCarousel, sampleImage, sampleReel, sampleStory } from '../lib/sample';
import { authError, json } from '../lib/http';
import { serverDb } from '../lib/db';
import { JOB_ID } from '../lib/jobs';
import { FORMULAS } from '../../src/hooks';
import { geminiJson } from '../lib/gemini';
import { HOUSE_LOOK } from '../../src/scenes';
import { SOFT_WORDS } from '../../src/fresh';
import { CLICHES, clichesIn } from '../../src/cliches';
import { fail } from '../lib/problems';
import { SIMPLE_ENGLISH } from '../../src/simple';
import { lockQuote, withoutQuote } from '../../src/quoteMode';

/**
 * POST /api/create: writes one package within Netlify's 30-second limit (quick, low thinking).
 * The app normally uses /.netlify/functions/create-background instead (full thinking, no rush)
 * and polls GET /api/create?job=<id> for the result; this POST is the fallback.
 */
export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  if (req.method === 'GET') return jobStatus(new URL(req.url).searchParams.get('job'));
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  const parsed = CreateRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Bad request', issues: parsed.error.issues.slice(0, 5) }, 400);
  const brief = parsed.data;

  if (process.env.MOCK_AI === '1') return json(samplePackage(brief));
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not set. Add it to .env.local, or set MOCK_AI=1.' }, 500);

  try {
    // Netlify cuts this site's functions off at 30 seconds (measured 9 Dec 2026; the docs say 60).
    // 27 leaves room for a cold start and the reply.
    return json(await writePackage(key, brief, { budgetMs: 27000 }));
  } catch (e) {
    return fail('Create', (e as Error).message);
  }
};

export const samplePackage = (b: CreateRequest): CreateResponse => {
  const pkg = ({ reel: sampleReel, image: sampleImage, carousel: sampleCarousel, story: sampleStory })[b.format];
  return b.quote ? lockQuote(pkg, b.quote, b.quoteBy, b.captionOpen === 'lead') : pkg;
};

/** A background job's state, as the background function stored it. */
async function jobStatus(job: string | null): Promise<Response> {
  if (!job || !JOB_ID.test(job)) return json({ error: 'Bad job id.' }, 400);
  const db = serverDb();
  if (!db) return json({ error: 'The database is not set up.' }, 500);
  const { data } = await db.from('secrets').select('value').eq('name', `job:${job}`).maybeSingle();
  return json(data ? JSON.parse(data.value as string) : { status: 'missing' });
}


const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Asks Gemini for one package and checks its shape, asking again (with the problems named) when
 * it doesn't fit. With `busyRetries`, a busy or slow Gemini is waited out and tried again while
 * time remains (the background job has minutes; the quick path has none to spare).
 */
export async function writePackage(
  key: string,
  brief: CreateRequest,
  o: { budgetMs: number; thinking?: 'low'; busyRetries?: number; callMs?: number; keepThinking?: boolean },
): Promise<CreateResponse> {
  const schema = { reel: ReelPackage, image: ImagePackage, carousel: CarouselPackage, story: StoryPackage }[brief.format];
  const system = systemPrompt(brief);
  let user = { reel: reelPrompt, image: imagePrompt, carousel: carouselPrompt, story: storyPrompt }[brief.format](brief);
  const t0 = Date.now();
  const left = () => o.budgetMs - (Date.now() - t0);
  let busyLeft = o.busyRetries ?? 0;
  let shapeFails = 0;
  let first = true;
  // A good package that used clichés: kept while Gemini rewrites those lines once.
  let kept: CreateResponse | null = null;
  while ((first || left() > 8000) && shapeFails < 2) {
    first = false;
    let text: string;
    try {
      text = await geminiJson(key, system, user, { temperature: 0.9, budgetMs: Math.min(left(), o.callMs ?? Infinity), thinking: o.thinking, keepThinking: o.keepThinking });
    } catch (e) {
      const msg = (e as Error).message;
      if (kept) return kept;
      if (busyLeft > 0 && /busy|too long/i.test(msg) && left() > 40000) {
        busyLeft--;
        console.log(`create: ${msg} Waiting, then trying again.`);
        await sleep(10000);
        continue;
      }
      throw e;
    }
    let candidate: unknown;
    try {
      candidate = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      shapeFails++;
      user += '\n\nYour last answer was not valid JSON. Return only the JSON object.';
      continue;
    }
    const checked = schema.safeParse(candidate);
    if (checked.success) {
      // My quote: the creator's line goes back in word for word, and only the rest is checked for clichés.
      const pkg = brief.quote ? lockQuote(checked.data satisfies CreateResponse, brief.quote, brief.quoteBy, brief.captionOpen === 'lead') : (checked.data satisfies CreateResponse);
      const found = clichesIn(withoutQuote(writtenText(pkg), brief.quote));
      // One rewrite of clichéd lines, when there is time for it (the background job has minutes).
      if (!found.length || kept || left() < 45000) return pkg;
      kept = pkg;
      user += `\n\nYour answer was valid, but it used these clichés: ${found.map((c) => `"${c}"`).join(', ')}. Rewrite every line that uses one (hooks, cards, slides, caption) with fresh, concrete words, and keep everything else as it was. Return the full corrected JSON only.`;
      continue;
    }
    shapeFails++;
    const issues = checked.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    user += `\n\nYour last answer failed validation (${issues}). Return the corrected JSON only.`;
  }
  throw new Error(shapeFails ? 'The AI answer did not match the expected shape twice. Try again.' : 'Gemini took too long to answer. Try again in a minute.');
}

export const config = { path: '/api/create' };

/** Pure: all the words a reader sees in a package (hooks, cards, slides, text on the photo, caption). */
export function writtenText(p: CreateResponse): string {
  if (p.kind === 'story') return p.frames.map((f) => f.wording ?? '').join('\n');
  const parts = [...p.hooks.map((h) => h.line), p.caption];
  if (p.kind === 'reel') parts.push(...p.cards.map((c) => c.text));
  if (p.kind === 'image') parts.push(p.textOnImage);
  if (p.kind === 'carousel') parts.push(...p.slides.map((s) => s.text));
  return parts.join('\n');
}

/**
 * The craft of a line that lands, for every format. The bar: someone screenshots it or sends it
 * to a friend. Instruction lists alone gave correct but flat posts.
 */
export const CRAFT = [
  'CRAFT (the bar: a reader stops, screenshots it, or sends it to one person):',
  '- The first line is a quote, not a scene: a truth about life or a wish, said to "you" or as something everyone knows is true. Never the writer\'s own moment ("I watched…", "The house was asleep"). Those got the fewest sends.',
  '- Positive and hopeful: it leaves the reader lighter than it found them. It can name something hard, but it ends on hope.',
  '- One concrete thing the reader can see in their own life beats any abstract word (happiness, positivity, blessings, peace of mind). Take it from the quote itself first; the EVERYDAY DETAIL given below is only an option, used when it fits the quote. Avoid tea, coffee or morning light unless the theme or the quote asks for it.',
  '- A small turn: the second half of the line reframes or surprises the first. "You don\'t need a perfect morning. You need a kind one." Not two halves that say the same thing.',
  '- Real adult life, tired and tender: work, kids, parents, sleep, the commute, money worries, being the strong one. Not motivational-poster talk.',
  '- Read it aloud: it should land on its last word. Cut every word that does not earn its place. Simple words anyone can read in one go.',
  '- Say it the way nobody has said it yet. If the line could sit on a thousand other quote pages, it is not good enough.',
  `- Never these clichés: ${CLICHES.join(', ')}.`,
  '- No exclamation marks in the quote, no rhetorical questions, no stacked abstract nouns.',
  'PROCESS: before you answer, privately draft at least 8 different first lines from different formulas and angles, cut the generic ones, and keep the 3 that are most specific and most surprising. Then write the caption to deepen that line with one picture or moment, never to explain it.',
  'CAPTION FLOW (the paragraph right after the quote): it carries on the quote\'s own thought, so it reads as the next breath of the same idea, not a new topic. Pick up a word, the picture or the feeling of the quote and take it one step further for the reader: what it looks like in their day, or why it is true. Speak to "you". Test: if that paragraph would also fit under a different quote, it is too loose; rewrite it. The greeting line after it may switch to the day, but it should still feel like the same caption.',
];


/** The page's look stays the same on every post; the subject changes, so posts never look alike. */
export function visualRules(b: CreateRequest): string[] {
  return [
    `HOUSE LOOK (the same on every post, so people recognise the page): ${HOUSE_LOOK}`,
    ...(b.lightMood ? [`LIGHT AND COLOUR for this post (they rotate so the feed doesn't look the same every day; this replaces any light or colour words in the template, and never write "golden" unless this says so): ${b.lightMood}.`] : []),
    'MOTION: something already moves in the very first second (steam rising, petals drifting, water rippling, leaves swaying, a curtain lifting). Never a still opening frame.',
    ...(b.scene ? [`SUBJECT for this post (build the visual around it; it rotates so no two posts in a row look alike): ${b.scene}.`] : []),
    ...(b.recentLooks?.length ? [`Recent posts showed these. Do not repeat their subject or setting:\n- ${b.recentLooks.join('\n- ')}`] : []),
    STOCK_RULE,
  ];
}

/** The real-footage alternative to the AI prompts: what to type into Pexels or Pixabay. */
const STOCK_RULE =
  'STOCK SEARCH ("pexels"): 4 or 5 search terms the creator types into Pexels or Pixabay to find REAL footage of this same subject, light and motion instead of generating it. ' +
  'Each is 2 to 4 plain words, nouns first, the way people search stock sites (e.g. "tea steam window", "white flowers breeze", "sunrise mist field"). ' +
  'Most specific first; the last one broader, as a fallback. No people. Never use words like cinematic, 4k, aesthetic, AI or vertical.';

/** Where the quote sits in the caption: line 1, or line 2 after a lead line (the caption test). */
export function captionOpening(b: CreateRequest): string[] {
  if (b.captionOpen !== 'lead') return ["The caption's first line must equal hooks[0].line."];
  return [
    'CAPTION OPENING (a test): the caption does NOT start with the quote. Viewers already read the quote on the video, so the first line is a short LEAD LINE that gives them something new and makes them want to tap "more".',
    '- The lead line: 15 to 50 characters, starts with a word, at most one emoji at its end. It says who this post is for or the moment it fits, in the page voice, e.g. "For everyone who had a long week ☕" or "This one is for the tired moms 🌸". Make it fit this quote and day; do not copy the examples.',
    '- It is not the day greeting (that keeps its own line), not a question, not bait, and never asks people to send, share, save, tag or comment.',
    '- Then a blank line, then the quote: exactly hooks[0].line, word for word. Then the rest of the caption as the template says.',
    '- The cover card and hooks[0] stay the quote. Only the caption gets the lead line.',
  ];
}

/** Per-post writing choices: who it is for, the caption style, and a Hindi line on festivals. */
export function writingRules(b: CreateRequest): string[] {
  return [
    ...(b.angle ? [`MESSAGE for this post (within the theme): ${b.angle}. Say it in a fresh, specific way; it must not echo the recent first lines.`] : []),
    ...(b.detail ? [`EVERYDAY DETAIL you may use in the caption body (it rotates so captions don't all lean on tea and morning light): ${b.detail}. Use it only if it fits the quote's idea naturally; if it would feel random next to the quote, leave it out and take the picture from the quote itself. A caption that hangs together beats one that uses the detail.`] : []),
    ...(b.formula ? [`FIRST HOOK SHAPE: hooks[0] uses the "${b.formula}" formula (it rotates so first lines don't all have the same shape); the other two hooks use two other formulas.`] : []),
    ...(b.restWords?.length ? [`WORDS TO REST: recent posts used these a lot, so do not use them anywhere in this post (hooks, cards, caption): ${b.restWords.join(', ')}.`] : []),
    `SOFT WORDS: use at most one of these in the whole post, and only if it truly fits: ${SOFT_WORDS.join(', ')}. Prefer concrete, everyday words and images.`,
    ...(b.lineType === 'thought'
      ? [
          'FIRST LINE TYPE: a positive life thought. A short, quotable truth about life that most adults have felt but never put into words, the kind people screenshot and keep. It must make sense on any day of the year, so no "today", "this morning" or weekday in it. Examples of the shape (do not copy): "If it\'s out of your control, let it be out of your mind." / "Everyone is dealing with something you can\'t see." The morning greeting stays in the caption\'s greeting line.',
        ]
      : b.lineType === 'wish'
        ? ['FIRST LINE TYPE: a morning wish. A warm wish or encouragement for the reader\'s day, said to "you". Example of the shape (do not copy): "Today is a fresh start to trust yourself over your doubts."']
        : []),
    ...(b.sendTo ? [`WRITE IT FOR SOMEONE: this post is one the reader sends to ${b.sendTo}. The quote should feel meant for that person, warm and specific, without naming them in the first line.`] : []),
    ...(b.captionStyle === 'micro-story'
      ? ['CAPTION STYLE: instead of explaining the quote, the 1-2 sentences after it show a tiny real-feeling moment where the quote comes true, in two short lines. The moment must clearly belong to the quote, not just sit next to it. Still in the page voice.']
      : []),
    ...(b.hindiLine ? ['HINDI LINE: add one short, simple line in Hindi (Devanagari) carrying the same wish, as its own paragraph right after the quote in the caption, and under the quote on the cover. Keep the first line in English.'] : []),
  ];
}

export function systemPrompt(b: CreateRequest): string {
  return [
    'You write Instagram content for @life.is.beautiful_._, a faceless quote page: positive life thoughts and good-morning wishes.',
    'Follow the page voice exactly. Write like a warm person, not a brand. Plain words, varied sentence length.',
    '',
    'VOICE RULES:',
    b.voice,
    '',
    `Never use: long dashes (— or –), ${b.avoid.join(', ')}.`,
    '',
    ...CRAFT,
    '',
    ...SIMPLE_ENGLISH,
    '',
    'CAPTION RULES THE APP CHECKS (a caption that misses one cannot be saved as Ready):',
    ...(b.searchWords?.length ? [`- Use ${b.searchWords.length === 1 ? 'this word' : 'one of these words'} naturally in the caption body, because people search it: ${b.searchWords.join(', ')}. Only once.`] : []),
    '- Vary sentence length on purpose: put one very short sentence (3 to 5 words) next to a longer one (10 to 15 words). Never over 18 words.',
    '- The first line is 40 to 80 characters and starts with a word, not an emoji.',
    '- Exactly one closing line, the one given. No second question or call to action, and never tell people to send, share, tag or comment anywhere (Instagram does not recommend posts that ask for shares or tags).',
    'Return only one JSON object, no markdown.',
  ].join('\n');
}

/** The film day: real footage from the creator's own phone, which Instagram treats as original. */
export function filmRules(b: CreateRequest): string[] {
  if (!b.filmIt) return [];
  return [
    'FILM IT YOURSELF: this reel is filmed on the creator\'s own phone, not generated. Write "phoneShots": 3 to 5 shots, one per line, in the order to film them.',
    '- Each shot says what to point the phone at, where, and how: held still or resting on something, or one slow move. 3 to 5 seconds each, vertical.',
    '- Real, easy places on an ordinary Indian morning: a balcony or terrace, a garden or park, plants at home, a flower stall, a quiet street or the sky at sunrise. Keep the SUBJECT and the light above when they can be filmed; otherwise the closest thing that can.',
    '- No people, no faces, no hands, no screens or signs with writing. Film when the light is low and warm, between 6 and 7:30am.',
    '- The shotPlan clips describe these same shots. Keep the video prompts too, as a fallback.',
  ];
}

export function reelPrompt(b: CreateRequest): string {
  return [
    `Write one reel package for ${b.weekday} ${b.date} at ${b.time} IST.`,
    `Theme: ${b.theme} (the day's mood, a light touch: the message, the detail and the visual must still differ from last week's post on this day).`,
    'No greeting on any card ("Good morning", "Happy Sunday"): the app adds the greeting as its own text layer under the hook, chosen separately.',
    b.idea ? `The creator's idea: ${b.idea}` : '',
    ...quoteRules(b),
    b.remakeOf ? `Remake this past winner: same message, fresh words and a fresh visual: "${b.remakeOf}"` : '',
    `Greeting to use in the caption: "${b.greeting}".`,
    `The caption's ask, used exactly once as its own line at the end: "${b.ask}"`,
    ...writingRules(b),
    '',
    'Caption template (write the body only):',
    b.captionTemplate,
    'Do NOT add the sign-off lines or any hashtags; the app adds them.',
    ...captionOpening(b),
    '',
    b.recentFirstLines.length ? `Do not repeat or closely echo these recent first lines:\n- ${b.recentFirstLines.join('\n- ')}` : '',
    b.insights?.length ? `What has beaten this page's usual lately (lean toward it, but never copy a past post):\n- ${b.insights.join('\n- ')}` : '',
    '',
    'Hook formulas that suit this page. Write the 3 hooks from 3 different formulas, fitted to the theme; never reuse an example word for word:',
    ...FORMULAS.map((f) => `- ${f.name}: ${f.template} e.g. "${f.example}"`),
    'A strong hook here is 8 to 16 words and 40 to 80 characters (like the top reels), opens on the point (no filler like "So" or "This is"), speaks to "you", and ideally holds something the reader can see.',
    '',
    'Video: the creator adds all text, so every video prompt must produce a text-free clip with no people and no hands.',
    ...visualRules(b),
    ...filmRules(b),
    `Video prompt template: ${b.promptTemplate}`,
    `Negative prompt to return: ${b.negativePrompt}`,
    '',
    'JSON shape:',
    '{"kind":"reel",',
    ' "hooks":[{"line":"40-80 characters, starts with a word","why":"one short reason","formula":"the formula name it uses"}] (3 options, best first, each from a different formula),',
    ' "cards":[{"from":0,"to":5,"text":"on-screen text"}] (the first card is the cover: exactly hooks[0].line and nothing else, no greeting; one card is usually enough for 7 to 10 seconds, a second only if the line needs a beat),',
    ' "shotPlan":{"lengthSec":8,"clips":[{"id":"A","look":"what the clip shows"}],"audio":"2 or 3 search words for the Instagram audio library that fit the mood, then the feel in a few words, e.g. soft piano morning · slow, warm, no vocals"} (7 to 10 seconds: watch time is 4 to 6 seconds, so short and loopable wins; 1 clip, at most 2),',
    ' "prompts":[{"clip":"A","prompt":"full video generator prompt from the template"}],',
    ' "negativePrompt":"...",',
    ' "pexels":["4 or 5 stock search terms for real footage, see STOCK SEARCH"],',
    ...(b.filmIt ? [' "phoneShots":["3 to 5 shots to film on the phone, see FILM IT YOURSELF"],'] : []),
    ' "caption":"body only, blank lines between parts",',
    ' "storyNote":"one line on how to reshare it to Stories"}',
  ]
    .filter((l) => l !== undefined)
    .join('\n');
}

/** Caption, hook and history rules shared by the image and carousel packages. */
function captionRules(b: CreateRequest): string[] {
  return [
    `Theme: ${b.theme} (the day's mood, a light touch: the message, the detail and the visual must still differ from last week's post on this day).`,
    b.idea ? `The creator's idea: ${b.idea}` : '',
    ...(b.format === 'image' ? quoteRules(b) : []),
    b.remakeOf ? `Remake this past winner: same message, fresh words and a fresh visual: "${b.remakeOf}"` : '',
    `Greeting to use in the caption: "${b.greeting}".`,
    `The caption's ask, used exactly once as its own line at the end: "${b.ask}"`,
    ...writingRules(b),
    '',
    'Caption template (write the body only):',
    b.captionTemplate,
    'Do NOT add the sign-off lines or any hashtags; the app adds them.',
    ...captionOpening(b),
    '',
    b.recentFirstLines.length ? `Do not repeat or closely echo these recent first lines:\n- ${b.recentFirstLines.join('\n- ')}` : '',
    b.insights?.length ? `What has beaten this page's usual lately (lean toward it, but never copy a past post):\n- ${b.insights.join('\n- ')}` : '',
    '',
    'Hook formulas that suit this page. Write the 3 hooks from 3 different formulas, fitted to the theme; never reuse an example word for word:',
    ...FORMULAS.map((f) => `- ${f.name}: ${f.template} e.g. "${f.example}"`),
    'A strong hook here is 8 to 16 words and 40 to 80 characters (like the top reels), opens on the point (no filler like "So" or "This is"), speaks to "you", and ideally holds something the reader can see.',
    '',
    'Images: the creator adds all text, so every image prompt must produce a text-free photo with no people and no hands,',
    'portrait 4:5 (1080x1350), with a calm, plain area where the text will go (say where in the prompt).',
    `Negative prompt to return: ${b.negativePrompt}`,
  ];
}

/** My quote: the creator's own line leads the post, word for word (the app also puts it back afterwards). */
export function quoteRules(b: CreateRequest): string[] {
  if (!b.quote) return [];
  return [
    `THE CREATOR'S OWN QUOTE (locked: use it exactly as written, never change, shorten, fix or translate it): "${b.quote}"${b.quoteBy ? ` (a quote by ${b.quoteBy})` : ''}.`,
    `hooks[0].line is exactly this quote, and it is ${b.captionOpen === 'lead' ? 'the caption\'s line after the lead line' : 'the caption\'s first line'} and the cover${b.format === 'image' ? ' text on the photo' : ' card'}. The hook length and formula rules do not apply to it. hooks[1] and hooks[2] are spare lines in the page's own words.`,
    ...(b.quoteBy ? [`Credit: the caption's line right after the quote is exactly "~ ${b.quoteBy}", and the cover shows the same credit under the quote.`] : []),
    'Build everything else around this quote: the caption body opens up its meaning in the page voice (never explain it like a teacher), and the visual is something the reader can see that carries its feeling.',
  ];
}

const HOOKS_JSON = ' "hooks":[{"line":"40-80 characters, starts with a word","why":"one short reason","formula":"the formula name it uses"}] (3 options, best first, each from a different formula),';

function imagePrompt(b: CreateRequest): string {
  return [
    `Write one single-image post for ${b.weekday} ${b.date} at ${b.time} IST: one quiet photo with one line on it.`,
    ...captionRules(b),
    '',
    ...visualRules(b),
    'JSON shape:',
    '{"kind":"image",',
    HOOKS_JSON,
    ' "imageType":"what the photo shows, in a few words",',
    ' "textOnImage":"the exact line the creator puts on the photo (usually hooks[0].line)",',
    ' "placement":"where the text sits and how big, e.g. upper third, centred, large",',
    ' "prompt":"full image generator prompt: 4:5 portrait photo, the subject, light, mood, the empty area for text, no people, no hands, no text",',
    ' "negativePrompt":"...",',
    ' "pexels":["4 or 5 stock search terms for a real photo, see STOCK SEARCH"],',
    ' "caption":"body only, blank lines between parts"}',
  ]
    .filter((l) => l !== undefined)
    .join('\n');
}

function carouselPrompt(b: CreateRequest): string {
  return [
    `Write one carousel post for ${b.weekday} ${b.date} at ${b.time} IST: 5 to 7 slides that a tired reader swipes through slowly.`,
    'Slide 1 is the cover: hooks[0].line, short enough to read in one glance, and it must make the swipe feel worth it.',
    "This page's quote-slide carousels did only 0.28x the usual, so this is a monthly test of a different, sendable style:",
    'a list the reader forwards, such as "7 good morning wishes for the people you love": each slide is one short wish meant for someone specific (Mum, a friend, someone having a hard week), not a quote slide.',
    'One wish per slide, 15 words or fewer, in the page voice; the slides build to a gentle close.',
    'The last slide carries the closing line in its own words, as a "For …" dedication, never "send this" or "share this" (the caption ends with the same line).',
    'Keep the photos one calm family (same light and palette) so the carousel feels like one piece.',
    ...captionRules(b),
    '',
    ...visualRules(b),
    'JSON shape:',
    '{"kind":"carousel",',
    HOOKS_JSON,
    ' "slides":[{"n":1,"imageType":"what the photo shows","text":"the slide text the creator adds","prompt":"full image prompt, 4:5 portrait, the empty area for text, no people, no hands, no text"}] (5 to 7 slides),',
    ' "negativePrompt":"...",',
    ' "pexels":["4 or 5 stock search terms for matching real photos, see STOCK SEARCH"],',
    ' "caption":"body only, blank lines between parts"}',
  ]
    .filter((l) => l !== undefined)
    .join('\n');
}

function storyPrompt(b: CreateRequest): string {
  return [
    `Write the Instagram Story frames for ${b.weekday} ${b.date}.`,
    `Theme or sticker idea: ${b.idea || b.theme}.`,
    'Frame 1 reshares today\'s reel. Add at most one sticker frame (poll, addyours or question) when the idea calls for one.',
    'Frames are 9:16 photos. Keep the top 250 px and bottom 350 px clear; a sticker frame needs an empty middle.',
    'Image prompts must produce text-free photos with no people and no hands.',
    '',
    'JSON shape:',
    '{"kind":"story","frames":[{"type":"reshare|poll|addyours|question|plain","image":"what the frame shows","sticker":"sticker type, if any","wording":"exact sticker wording, if any","placement":"where the sticker or text sits","prompt":"image prompt, if a new image is needed"}]}',
  ].join('\n');
}
