import type { Idea } from './ideas';

/**
 * Happy, fun lines picked in chat for the idea bank (17 Dec 2026). Original lines on the shapes
 * that do best on this page: a day greeting, "you", and one small picture (coffee, tea, flowers).
 * Each settings update merges them by id, so one already there (used or deleted) stays as it is.
 */
const PICKED: { day: string; text: string; video: string; tags: string }[] = [
  { day: 'Friday', text: 'Happy Friday! Your coffee is hot and the weekend is almost here.', video: 'a bright yellow cup of coffee with steam on a sunny wooden table, next to a small vase of daisies moving in a light breeze', tags: '#fridayvibes #morningcoffee' },
  { day: 'Friday', text: 'Happy Friday! Play your favourite song and dance with your tea.', video: 'a cup of tea with steam on a sunny kitchen counter, light curtains swaying at an open window, a small old radio beside the cup', tags: '#fridayvibes #happyfriday' },
  { day: 'Monday', text: 'Happy Monday! Your coffee believes in you today.', video: 'a cup of coffee with rising steam on a desk by a bright window, a small plant beside it', tags: '#mondaymotivation #morningcoffee' },
  { day: 'Monday', text: 'Happy Monday! One cup of coffee and you are ready for anything.', video: 'coffee slowly poured into a white cup on a sunny table, steam rising', tags: '#mondaymotivation #morningcoffee' },
  { day: 'Monday', text: 'Happy Monday! A warm cup and your smile. That is all you need.', video: 'a warm cup of coffee on a windowsill as the sun comes up, soft steam', tags: '#mondaymotivation #morningcoffee' },
  { day: 'Wednesday', text: 'Happy Wednesday! You are halfway there. Celebrate with a cup of chai.', video: 'chai poured from a small steel pot into a glass, golden morning light, steam rising', tags: '#wednesdayvibes #chai' },
  { day: 'Wednesday', text: 'Happy Wednesday! You earned a tea break and a long look at the sky.', video: 'a cup of tea on a balcony railing, soft clouds moving across a bright morning sky', tags: '#wednesdayvibes #teatime' },
  { day: 'Thursday', text: "Good morning! Thursday is Friday's happy little sister. You are almost there.", video: 'a sunny breakfast table with a cup of tea and a small bunch of yellow flowers', tags: '#thursdayvibes #almostfriday' },
  { day: 'Friday', text: "It's Friday! Even your coffee is in a good mood today.", video: 'a cup of coffee with a heart in the foam on a sunny table, steam curling up', tags: '#fridayvibes #morningcoffee' },
  { day: 'Friday', text: 'Happy Friday! Your smile can be a little bigger today.', video: 'sunflowers moving in a light breeze under a clear morning sky', tags: '#fridayvibes #happyfriday' },
  { day: 'Saturday', text: 'Happy Saturday! No alarm, warm tea, and nowhere you need to be.', video: 'a cup of tea on a bedside table, soft morning light through white curtains, a cosy blanket', tags: '#weekendvibes #saturdaymorning' },
  { day: 'Saturday', text: 'Happy Saturday! Your plan today: sleep in and eat something sweet.', video: 'a plate of warm pancakes with honey and a cup of coffee on a sunny table', tags: '#weekendvibes #saturdaymorning' },
  { day: 'Sunday', text: 'Happy Sunday! Fresh flowers, warm tea, and your laziest smile.', video: 'a jar of fresh pink flowers next to a cup of tea on a sunny window seat', tags: '#sundayvibes #flower' },
  { day: 'Sunday', text: 'Happy Sunday! Your morning needs pancakes and a good laugh.', video: 'a stack of pancakes with berries and a cup of coffee on a bright breakfast table', tags: '#sundayvibes #sundaymorning' },
  { day: 'any morning', text: 'Good morning! Dance in your kitchen before the world wakes up.', video: 'a bright kitchen at sunrise, a kettle letting out steam, curtains moving gently', tags: '#smile #morningvibes' },
  { day: 'any morning', text: 'Good morning! Little joys count. Hot tea counts. You count.', video: 'a cup of hot tea with steam beside a small flower in a glass, warm sunlight', tags: '#littlejoys #teatime' },
  { day: 'any morning', text: 'Good morning! May you laugh at small things all day.', video: 'daisies swaying in a sunny garden, a butterfly landing on one', tags: '#smile #littlejoys' },
  { day: 'any morning', text: 'Good morning! Your happiness can be as simple as hot tea by a sunny window.', video: 'a cup of tea with steam on a sunny windowsill, light moving across the wall', tags: '#littlejoys #teatime' },
  { day: 'any morning', text: 'Good morning! Say yes to the extra spoon of sugar. You earned it.', video: 'a spoon of sugar slowly stirred into a cup of chai, golden light, steam rising', tags: '#morningcoffee #smile' },
];

/** Fixed time for the first ones, a second apart (newest last), so the order stays the same everywhere. */
const AT = Date.parse('2026-12-17T12:00:00.000Z');

export function myIdeas(): Idea[] {
  return PICKED.map((p, i) => {
    const at = new Date(AT + i * 1000).toISOString();
    return {
      id: `mine-${String(i + 1).padStart(3, '0')}`,
      text: p.text,
      note: `Happy, fun line for ${p.day}. Video: ${p.video}, no people, no text. Hashtags to try: ${p.tags}.`,
      source: 'text',
      createdAt: at,
      updatedAt: at,
    };
  });
}
