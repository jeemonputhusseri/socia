import type { CarouselPackage, ImagePackage, ReelPackage, StoryPackage } from '../../src/contracts';

/** Returned when MOCK_AI=1, so the app can be built and tried without a Gemini key.
 *  Based on Sunday's planned "smile + flowers" reel. */
export const sampleReel: ReelPackage = {
  kind: 'reel',
  hooks: [
    { line: 'Smile. The little things are waiting for you today.', why: 'Joy theme, 51 characters, gentle promise.', formula: 'Small joy' },
    { line: 'A soft morning is still a good morning. Smile.', why: 'Calm reframe, short and warm.', formula: 'Gentle flip' },
    { line: 'Let today be easy on your heart. Smile a little.', why: 'Reader-first, kind instruction without preaching.', formula: 'Morning hope' },
  ],
  cards: [
    { from: 0, to: 5, text: 'Smile. The little things are waiting for you today.' },
    { from: 5, to: 8, text: 'Good morning!' },
  ],
  shotPlan: {
    lengthSec: 8,
    clips: [{ id: 'A', look: 'Small pink and white flowers on a sunny windowsill, petals moving in a light breeze' }],
    audio: 'Soft acoustic or piano from the Instagram library; mute the generated audio.',
  },
  prompts: [
    {
      clip: 'A',
      prompt:
        'Vertical 9:16 video, 8 seconds. Small pink and white flowers in a glass jar on a sunny windowsill, early morning. Soft golden sunlight through sheer curtains. Petals moving gently in a light breeze. Very slow, smooth camera push-in. Calm, peaceful, warm Sunday morning mood. Shallow depth of field, cinematic, natural colours. The upper third of the frame is soft, out-of-focus light with empty space. No people, no hands, no text, no letters, no logos, no watermark.',
    },
  ],
  negativePrompt:
    'text, words, letters, captions, subtitles, logo, watermark, signature, people, hands, faces, fast motion, shaky camera, oversaturated, cartoon',
  pexels: ['flowers window morning light', 'pink flowers sunlight breeze', 'windowsill flowers sunrise'],
  caption:
    "Smile. The little things are waiting for you today.\n\nA warm cup. Flowers that opened without asking anyone. The quiet before the house wakes up, and a little joy in it 🌸\n\nGood morning. Wishing you a calm, gentle Sunday ☀️\n\nSave this for a morning you need it 🤍",
  storyNote: 'Reshare the reel to Stories at 7:05am with no sticker; Sunday is a minimum day.',
};

const NEGATIVE = 'text, words, letters, captions, logo, watermark, signature, people, hands, faces, oversaturated, cartoon';

export const sampleImage: ImagePackage = {
  kind: 'image',
  hooks: [
    { line: 'Slow mornings are a quiet kind of luck. Keep yours.', why: 'Calm theme, a picture to see, speaks to you.', formula: 'Small joy' },
    { line: "You don't need a perfect morning. You need a kind one.", why: 'Gentle permission, reader-first.', formula: 'Permission' },
    { line: 'Nobody tells you that rest is part of the work.', why: 'A soft truth, short.', formula: 'Nobody tells you' },
  ],
  imageType: 'A cup of tea by a rainy window, soft grey light',
  textOnImage: 'Slow mornings are a quiet kind of luck. Keep yours.',
  placement: 'Upper third, centred, large, white text with a soft shadow',
  prompt:
    'Portrait 4:5 photo, 1080x1350. A white cup of tea on a wooden windowsill, rain drops on the glass, soft grey morning light, calm and cosy, natural colours, shallow depth of field. The upper third is plain, out-of-focus window light with empty space for text. No people, no hands, no text, no letters, no logos, no watermark.',
  negativePrompt: NEGATIVE,
  pexels: ['tea rainy window', 'cosy morning window rain', 'cup windowsill rain'],
  caption:
    "Slow mornings are a quiet kind of luck. Keep yours.\n\nRain on the glass, a warm cup, nowhere to be for ten more minutes. That kind of calm counts as something good 🌿\n\nGood morning. Wishing you a gentle Thursday ☀️\n\nSend this to someone who needs a slower start today 🤍",
};

export const sampleCarousel: CarouselPackage = {
  kind: 'carousel',
  hooks: [
    { line: 'Five small things that make a hard morning softer.', why: 'Promise of a short, kind list.', formula: 'The kindest' },
    { line: "You don't have to fix the whole day. Start here.", why: 'Permission, invites the swipe.', formula: 'Permission' },
    { line: 'Nobody tells you how much a slow start can change.', why: 'Soft truth, curiosity.', formula: 'Nobody tells you' },
  ],
  slides: [
    { n: 1, imageType: 'Sunrise through a window, empty sill', text: 'Five small things that make a hard morning softer.', prompt: 'Portrait 4:5 photo. Soft sunrise light through a window, an empty wooden sill, warm and calm. The upper half is plain light for text. No people, no hands, no text.' },
    { n: 2, imageType: 'A glass of water on a table', text: 'Drink a glass of water before your phone.', prompt: 'Portrait 4:5 photo. A clear glass of water on a light wooden table, morning light, calm. Upper third plain for text. No people, no hands, no text.' },
    { n: 3, imageType: 'An open window with a light curtain', text: 'Open a window. Let the day in slowly.', prompt: 'Portrait 4:5 photo. An open window with a sheer curtain moving, soft light, calm. Upper third plain for text. No people, no hands, no text.' },
    { n: 4, imageType: 'Steam rising from a cup', text: 'Make your coffee like it matters. It does.', prompt: 'Portrait 4:5 photo. Steam rising from a coffee cup, warm morning light, calm. Upper third plain for text. No people, no hands, no text.' },
    { n: 5, imageType: 'A small plant on a sill', text: 'Water something small. Watch it hold on.', prompt: 'Portrait 4:5 photo. A small green plant on a sunny windowsill, calm. Upper third plain for text. No people, no hands, no text.' },
    { n: 6, imageType: 'Soft flowers in a jar', text: 'Save this for the next heavy morning 🤍', prompt: 'Portrait 4:5 photo. Soft pink flowers in a glass jar, morning light, calm. Upper third plain for text. No people, no hands, no text.' },
  ],
  negativePrompt: NEGATIVE,
  pexels: ['morning window light', 'coffee steam morning', 'flowers jar windowsill'],
  caption:
    "Five small things that make a hard morning softer.\n\nNone of them fix everything. They just make the first hour kinder, and sometimes that is enough 🌸\n\nGood morning. Wishing you a gentle Saturday ☀️\n\nSave this for the next heavy morning 🤍",
};

export const sampleStory: StoryPackage = {
  kind: 'story',
  frames: [
    { type: 'reshare', image: "Today's reel", placement: 'Centre, as Instagram places it' },
    {
      type: 'poll',
      image: 'A warm cup on a wooden table, steam rising, empty soft background in the middle',
      sticker: 'poll',
      wording: 'Coffee or tea this morning? ☕🍵',
      placement: 'Middle of the frame',
      prompt:
        'Vertical 9:16 photo. A white cup of coffee on a wooden table at the bottom of the frame, warm morning light, calm, natural colours. The middle of the frame is soft, plain, out-of-focus light with empty space. No people, no hands, no text, no logos.',
    },
  ],
};
