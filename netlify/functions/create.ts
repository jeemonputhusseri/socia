import { CarouselPackage, CreateRequest, ImagePackage, ReelPackage, StoryPackage, type CreateResponse } from '../../src/contracts';
import { sampleCarousel, sampleImage, sampleReel, sampleStory } from '../lib/sample';
import { authError, json } from '../lib/http';
import { FORMULAS } from '../../src/hooks';
import { configuredModel, fallbackModels, rememberModel } from '../lib/gemini';

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  // Until login lands, a shared passcode keeps strangers off your Gemini quota.
  const denied = await authError(req);
  if (denied) return denied;

  const parsed = CreateRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Bad request', issues: parsed.error.issues.slice(0, 5) }, 400);
  const brief = parsed.data;

  if (process.env.MOCK_AI === '1') return json({ reel: sampleReel, image: sampleImage, carousel: sampleCarousel, story: sampleStory }[brief.format]);

  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not set. Add it to .env.local, or set MOCK_AI=1.' }, 500);
  let model = configuredModel();

  const schema = { reel: ReelPackage, image: ImagePackage, carousel: CarouselPackage, story: StoryPackage }[brief.format];
  const system = systemPrompt(brief);
  let user = { reel: reelPrompt, image: imagePrompt, carousel: carouselPrompt, story: storyPrompt }[brief.format](brief);

  for (let attempt = 0; attempt < 2; attempt++) {
    let text = await callGemini(key, model, system, user);
    // 404 = this model can't be used (retired, misspelt, or closed to new projects): try the next best ones.
    if (text instanceof Response && text.status === 404) {
      const tried = [model];
      for (const next of await fallbackModels(key, tried).catch(() => [] as string[])) {
        tried.push(next);
        text = await callGemini(key, next, system, user);
        if (!(text instanceof Response && text.status === 404)) {
          console.log(`create: ${tried[0]} unavailable; using ${next}`);
          model = next;
          rememberModel(next);
          break;
        }
      }
      if (text instanceof Response && text.status === 404) {
        const body = (await text.clone().json().catch(() => ({}))) as { detail?: string };
        return json({ error: `Gemini couldn't use any model (tried ${tried.join(', ')}). ${googleMessage(body.detail)}`.trim() }, 502);
      }
    }
    if (text instanceof Response) return text;
    let candidate: unknown;
    try {
      candidate = JSON.parse(text);
    } catch {
      user += '\n\nYour last answer was not valid JSON. Return only the JSON object.';
      continue;
    }
    const checked = schema.safeParse(candidate);
    if (checked.success) return json(checked.data satisfies CreateResponse);
    const issues = checked.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    user += `\n\nYour last answer failed validation (${issues}). Return the corrected JSON only.`;
  }
  return json({ error: 'The AI answer did not match the expected shape twice. Try again.' }, 502);
};

export const config = { path: '/api/create' };

/** Google's own one-line reason from an error body (it never contains the key). */
function googleMessage(detail: string | undefined): string {
  try {
    const msg = (JSON.parse(detail ?? '') as { error?: { message?: string } }).error?.message;
    return msg ? `Google says: ${msg.slice(0, 220)}` : '';
  } catch {
    return '';
  }
}

async function callGemini(key: string, model: string, system: string, user: string): Promise<string | Response> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.9 },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    // Keep Gemini's own status on a 404, so the caller can recover by switching models.
    return json({ error: `Gemini returned ${res.status} for ${model}. ${googleMessage(detail)}`.trim(), detail: detail.slice(0, 300) }, res.status === 404 ? 404 : 502);
  }
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
}

function systemPrompt(b: CreateRequest): string {
  return [
    'You write Instagram content for @life.is.beautiful_._, a faceless good-morning quote page.',
    'Follow the page voice exactly. Write like a warm person, not a brand. Plain words, varied sentence length.',
    '',
    'VOICE RULES:',
    b.voice,
    '',
    `Never use: long dashes (— or –), ${b.avoid.join(', ')}.`,
    'Return only one JSON object, no markdown.',
  ].join('\n');
}

function reelPrompt(b: CreateRequest): string {
  return [
    `Write one reel package for ${b.weekday} ${b.date} at ${b.time} IST.`,
    `Theme: ${b.theme}.`,
    b.idea ? `The creator's idea: ${b.idea}` : '',
    b.remakeOf ? `Remake this past winner: same message, fresh words and a fresh visual: "${b.remakeOf}"` : '',
    `Greeting to use in the caption: "${b.greeting}".`,
    `The caption's ask, used exactly once as its own line at the end: "${b.ask}"`,
    '',
    'Caption template (write the body only):',
    b.captionTemplate,
    'Do NOT add the sign-off lines or any hashtags; the app adds them.',
    "The caption's first line must equal hooks[0].line.",
    '',
    b.recentFirstLines.length ? `Do not repeat or closely echo these recent first lines:\n- ${b.recentFirstLines.join('\n- ')}` : '',
    b.insights?.length ? `What has beaten this page's usual lately (lean toward it, but never copy a past post):\n- ${b.insights.join('\n- ')}` : '',
    '',
    'Hook formulas that suit this page. Write the 3 hooks from 3 different formulas, fitted to the theme; never reuse an example word for word:',
    ...FORMULAS.map((f) => `- ${f.name}: ${f.template} e.g. "${f.example}"`),
    'A strong hook here is 8 to 16 words and 40 to 80 characters (like the top reels), opens on the point (no filler like "So" or "This is"), speaks to "you", and ideally holds something the reader can see.',
    '',
    'Video: the creator adds all text, so every video prompt must produce a text-free clip with no people and no hands.',
    `Video prompt template: ${b.promptTemplate}`,
    `Negative prompt to return: ${b.negativePrompt}`,
    '',
    'JSON shape:',
    '{"kind":"reel",',
    ' "hooks":[{"line":"40-80 characters, starts with a word","why":"one short reason","formula":"the formula name it uses"}] (3 options, best first, each from a different formula),',
    ' "cards":[{"from":0,"to":5,"text":"on-screen text"}] (the first card is the cover: hooks[0].line with "Good morning!" under it on a new line, as on 18 of the 19 top reels; on morning posts the last card is "Good morning!" too),',
    ' "shotPlan":{"lengthSec":8,"clips":[{"id":"A","look":"what the clip shows"}],"audio":"2 or 3 search words for the Instagram audio library that fit the mood, then the feel in a few words, e.g. soft piano morning · slow, warm, no vocals"} (7 to 10 seconds: watch time is 4 to 6 seconds, so short and loopable wins; 1 clip, at most 2),',
    ' "prompts":[{"clip":"A","prompt":"full video generator prompt from the template"}],',
    ' "negativePrompt":"...",',
    ' "pexels":["3 to 5 search terms for free real footage"],',
    ' "caption":"body only, blank lines between parts",',
    ' "storyNote":"one line on how to reshare it to Stories"}',
  ]
    .filter((l) => l !== undefined)
    .join('\n');
}

/** Caption, hook and history rules shared by the image and carousel packages. */
function captionRules(b: CreateRequest): string[] {
  return [
    `Theme: ${b.theme}.`,
    b.idea ? `The creator's idea: ${b.idea}` : '',
    b.remakeOf ? `Remake this past winner: same message, fresh words and a fresh visual: "${b.remakeOf}"` : '',
    `Greeting to use in the caption: "${b.greeting}".`,
    `The caption's ask, used exactly once as its own line at the end: "${b.ask}"`,
    '',
    'Caption template (write the body only):',
    b.captionTemplate,
    'Do NOT add the sign-off lines or any hashtags; the app adds them.',
    "The caption's first line must equal hooks[0].line.",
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

const HOOKS_JSON = ' "hooks":[{"line":"40-80 characters, starts with a word","why":"one short reason","formula":"the formula name it uses"}] (3 options, best first, each from a different formula),';

function imagePrompt(b: CreateRequest): string {
  return [
    `Write one single-image post for ${b.weekday} ${b.date} at ${b.time} IST: one quiet photo with one line on it.`,
    ...captionRules(b),
    '',
    'JSON shape:',
    '{"kind":"image",',
    HOOKS_JSON,
    ' "imageType":"what the photo shows, in a few words",',
    ' "textOnImage":"the exact line the creator puts on the photo (usually hooks[0].line)",',
    ' "placement":"where the text sits and how big, e.g. upper third, centred, large",',
    ' "prompt":"full image generator prompt: 4:5 portrait photo, the subject, light, mood, the empty area for text, no people, no hands, no text",',
    ' "negativePrompt":"...",',
    ' "pexels":["3 to 5 search terms for a free real photo"],',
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
    'a list the reader forwards, such as "7 good morning wishes to send this week": each slide is one short wish meant for someone specific (Mum, a friend, someone having a hard week), not a quote slide.',
    'One wish per slide, 15 words or fewer, in the page voice; the slides build to a gentle close.',
    'The last slide carries the ask in its own words (the caption ends with the same ask).',
    'Keep the photos one calm family (same light and palette) so the carousel feels like one piece.',
    ...captionRules(b),
    '',
    'JSON shape:',
    '{"kind":"carousel",',
    HOOKS_JSON,
    ' "slides":[{"n":1,"imageType":"what the photo shows","text":"the slide text the creator adds","prompt":"full image prompt, 4:5 portrait, the empty area for text, no people, no hands, no text"}] (5 to 7 slides),',
    ' "negativePrompt":"...",',
    ' "pexels":["3 to 5 search terms for matching free photos"],',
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
