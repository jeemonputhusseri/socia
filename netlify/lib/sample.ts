import type { ReelPackage, StoryPackage } from '../../src/contracts';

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
