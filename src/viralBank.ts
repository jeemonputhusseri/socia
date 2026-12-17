import type { Idea } from './ideas';

/**
 * 200 ideas built on the quote themes that keep going viral on life and morning pages (17 Dec 2026),
 * weighted toward this page's own proven winners (voice.md: morning hope and coffee, "meant for you",
 * smile and calm, weakness as strength). Each line is the page's own, in simple English: a known
 * truth said fresh, never another page's line copied (Instagram holds back reposted content).
 * Each comes with a text-free video idea (no people, no hands) and two topic hashtags to try.
 * Themes are interleaved so the oldest-first queue in Plan my week never runs one theme twice in a row.
 */
interface Theme {
  label: string;
  tags: string;
  ideas: [line: string, video: string][];
}

const THEMES: Theme[] = [
  {
    label: 'Good-morning hope',
    tags: '#goodmorningquotes #morningmotivation',
    ideas: [
      ['Good morning. Today is new, and nothing in it has gone wrong yet.', 'Sunrise light slowly filling an empty kitchen'],
      ['Wake up, open the window, and let the light in first.', 'Curtain moving in the breeze with the sun behind it'],
      ['This morning is a gift. Open it slowly.', 'Sun rising over misty hills'],
      ['Morning light does not ask if you are ready. It just comes.', 'Golden light moving across a wooden floor'],
      ['A new morning means a new chance to be happy.', 'Dew drops on grass catching the first light'],
      ['Some mornings, just waking up is enough of a win.', 'A small bird on a window ledge at dawn'],
      ['The sun came back again today. So can you.', 'Time-lapse sunrise over a calm lake'],
      ['Good morning to everyone still hoping. Today could be the day.', 'Light breaking through clouds over a green field'],
    ],
  },
  {
    label: 'Coffee and a slow start',
    tags: '#coffeetime #coffeelover',
    ideas: [
      ['A warm cup and a quiet morning. That is my kind of rich.', 'Steam rising from a cup on a sunny windowsill'],
      ['Coffee first. Big plans later.', 'Coffee pouring into a white cup in slow motion'],
      ['Some problems look smaller after the first cup.', 'A cup on a balcony table, the city waking up below'],
      ['Hold the cup. Watch the steam. The day can wait five minutes.', 'Steam curling up in soft morning light'],
      ['The best part of the morning fits in one warm cup.', 'A cup beside an open book in morning sun'],
      ['Slow sips, slow mornings, soft heart.', 'Rain on the window behind a steaming mug'],
      ['A cup of coffee and a thankful heart. Good morning.', 'Coffee beans and a cup on a wooden table in sunlight'],
      ['Make the coffee. Sit in the sun. Start there.', 'A sunbeam on a cup on a garden table'],
    ],
  },
  {
    label: 'What is meant for you',
    tags: '#meantforyou #trusttiming',
    ideas: [
      ['What is meant for you will not need to be chased.', 'A river flowing gently around stones'],
      ['If it left, it was not yours to keep.', 'A leaf floating away on a stream'],
      ['Your people, your place, your time. They are all on the way.', 'A train track curving into morning fog'],
      ['What is yours will find you, even on a slow day.', 'A paper boat drifting toward the shore'],
      ['Stop knocking on closed doors. Your door is already opening.', 'An old wooden door slowly opening to sunlight'],
      ['Nothing meant for you will miss you.', 'A butterfly landing on a flower'],
      ['The right things stay. The wrong things leave on their own.', 'Clouds moving over still mountains'],
      ['Some things come late because they are meant to stay long.', 'Slow sunrise over a quiet village road'],
    ],
  },
  {
    label: 'Right time, your own pace',
    tags: '#patience #goodthingstaketime',
    ideas: [
      ['Flowers do not open all at once. Neither do good lives.', 'Time-lapse of a flower opening'],
      ['You are not late. Your time just looks different.', 'Sunlight moving slowly across a wall clock'],
      ['Good things grow slowly. Water them anyway.', 'A small green plant in a pot, water drops on its leaves'],
      ['The fruit comes after the waiting. Every season knows this.', 'Mango tree branches moving in the wind'],
      ['Even the moon takes its time to be full.', 'The moon rising over the sea'],
      ['Wait with hope, not worry.', 'An empty bench by a lake at dawn'],
      ['Your story is still being written. Do not rush the page.', 'Pages of an open book turning in the breeze'],
      ['Slow is still moving.', 'Clouds drifting slowly over green fields'],
    ],
  },
  {
    label: 'Let go of what you cannot control',
    tags: '#letgo #peaceofmind',
    ideas: [
      ['If you cannot change it, put it down and walk lighter.', 'Waves washing footprints off the sand'],
      ['Do your part. Let God and time do the rest.', 'The sun setting over a calm river'],
      ['Some things are not yours to fix. Let them go.', 'A balloon rising into a clear sky'],
      ['Worry never changed tomorrow. It only took today.', 'Fog lifting off a lake'],
      ['Hold on to what you can hold. Let the rest fly.', 'Birds flying off a wire at sunrise'],
      ['You cannot stop the rain. You can carry an umbrella.', 'Rain falling on a yellow umbrella left on a bench'],
      ['Let it be. Not everything needs your answer.', 'A still pond with one ripple'],
      ['Peace starts when you stop fighting what already happened.', 'Calm sea after rain, light on the water'],
    ],
  },
  {
    label: 'Protect your peace',
    tags: '#protectyourpeace #innerpeace',
    ideas: [
      ['Not every fight needs you in it.', 'A single lotus on still water'],
      ['Your peace is worth more than being right.', 'A swing moving gently in an empty garden'],
      ['Quiet people are not weak. They chose peace.', 'A lone tree on a hill at dawn'],
      ['Leave the noise. Keep the calm.', 'An empty beach with soft waves'],
      ['Anything that costs you your sleep costs too much.', 'Moonlight through a bedroom window, curtains moving'],
      ['Close the door on drama. Open the window to fresh air.', 'A window opening onto a green garden'],
      ['Calm is a place you can come back to anytime.', 'A lake reflecting mountains, perfectly still'],
      ['Protect your mornings. They set the tone for everything.', 'Morning light on an empty dining table'],
    ],
  },
  {
    label: 'Small everyday joys',
    tags: '#simplejoys #smallthings',
    ideas: [
      ['Rain on the roof. A good song. That is enough today.', 'Rain dripping from a roof edge'],
      ['Happiness is often small. A warm meal, a kind word, a clear sky.', 'A clear blue sky with birds crossing'],
      ['Notice the little things. They become the big things later.', 'A ladybug walking on a leaf'],
      ['The smell of rain on dry earth. Free joy for everyone.', 'First rain drops falling on dry soil'],
      ['A sunny window and nowhere to be. Pure joy.', 'A cat sleeping in a patch of sunlight'],
      ['Fresh flowers on the table can change a whole room.', 'Flowers in a glass jar by a window'],
      ['Joy hides in ordinary days. Look again.', 'Sunlight through leaves on a quiet street'],
      ['Some of the best moments do not need a photo.', 'Sunset colours spreading over the sea'],
    ],
  },
  {
    label: 'Smile',
    tags: '#smilemore #happymorning',
    ideas: [
      ['Smile at someone today. It costs nothing and means a lot.', 'A sunflower turning toward the sun'],
      ["Your smile might be someone's good news today.", 'Flowers swaying in a sunny field'],
      ['Smile first. The day will follow.', 'The sun peeking over a hill'],
      ['A smile is the shortest way to say I care.', 'Two birds sitting together on a branch'],
      ['Even a tired smile is still a smile.', 'Soft light on a flower after rain'],
      ['Start with a smile, even if it is just for you.', 'Sunrise reflected in a puddle'],
      ['Smiles come back. Send one out today.', 'Ripples spreading across a pond'],
      ['Good morning. Smile, the day has not even started to surprise you.', 'Hot air balloons rising in the morning sky'],
    ],
  },
  {
    label: 'Calm, slow mornings',
    tags: '#slowliving #calmmind',
    ideas: [
      ['No rush this morning. Let the day come to you.', 'Slow waves under a pink sky'],
      ['Slow mornings make kinder days.', 'Curtains moving with light in an empty room'],
      ['Breathe in the quiet. It will be loud later.', 'Mist over a still forest'],
      ['Sit with the sun for a minute. Nothing will fall apart.', 'Sun on a chair on a porch'],
      ['The world can wait while you finish your tea.', 'A teacup on a windowsill, rain outside'],
      ['Calm is not boring. Calm is rare.', 'A still lake at dawn with one small boat'],
      ['Soft music, open window, slow heart.', 'A window with plants moving in the morning breeze'],
      ['Go slow today. Slow is how you notice things.', 'Leaves falling slowly in a park'],
    ],
  },
  {
    label: 'Stop comparing',
    tags: '#yourownpace #nocomparison',
    ideas: [
      ['Their path is not your path. Walk yours.', 'Two roads splitting in a forest'],
      ['You are not behind. You are on your own road.', 'A long empty road at sunrise'],
      ['A rose does not compete with the lotus. Both are beautiful.', 'A garden of different flowers moving in the breeze'],
      ['Comparing steals the joy from your own wins.', 'A single flower standing in a field of grass'],
      ["Do not measure your start against someone else's middle.", 'A small young tree beside a big old one'],
      ['The moon does not try to be the sun.', 'The moon in a twilight sky'],
      ['Run your own race. Even slow, it is yours.', 'A path through tea gardens at dawn'],
      ['Different speeds, same sky.', 'Birds flying at different heights'],
    ],
  },
  {
    label: 'Weakness as strength',
    tags: '#quietstrength #softheart',
    ideas: [
      ['Soft people are strong. They stay kind after everything.', 'A flower growing through a crack in stone'],
      ['Crying is not weak. It is the heart cleaning itself.', 'Rain washing a window clean'],
      ['Quiet people notice everything. That is a gift.', 'A still forest with rays of light'],
      ['Feeling deeply is not a flaw. It is how you love.', 'Waves meeting rocks softly'],
      ['Being sensitive means you feel the good things more too.', 'Sunlight through a leaf showing its lines'],
      ['Asking for help is a strong thing to do.', 'A small boat tied to a dock in calm water'],
      ['You bent, but you did not break. That is strength.', 'Bamboo bending in a strong wind'],
      ['Slow does not mean weak. Turtles live a long time.', 'A turtle swimming slowly in clear water'],
    ],
  },
  {
    label: 'Small progress counts',
    tags: '#smallwins #progressnotperfection',
    ideas: [
      ['Small steps are still steps. Count them.', 'Footprints along a beach'],
      ['Today you only need to do a little better than yesterday.', 'Time-lapse of a new leaf unfolding'],
      ['Half done is better than not started.', 'A half-built sand castle with waves coming near'],
      ['The mountain is climbed one rock at a time.', 'A mountain path in morning mist'],
      ['Progress is quiet. You will hear it later.', 'Time-lapse of a seed sprouting'],
      ['Did a small thing today? That counts. Good morning.', 'Sun on a tidy desk with a small plant'],
      ['Every drop fills the pot.', 'Water dripping into a clay pot'],
      ['You did not come this far to stop here.', 'A lighthouse at sunrise'],
    ],
  },
  {
    label: 'Gratitude',
    tags: '#gratitude #thankful',
    ideas: [
      ['Thankful for a roof, a meal, and one more morning.', 'Sunrise over rooftops'],
      ['Say thank you more. It makes the heart lighter.', 'A light feather floating down'],
      ['Someone once prayed for the life you have today.', 'A diya flame glowing in a dark room'],
      ['Thanks turns a normal day into a good one.', 'Morning light on a simple breakfast table'],
      ['Count what you have before what you lack.', 'A basket of fresh fruit in sunlight'],
      ['Clean water, a kind heart, a new day. Rich enough.', 'Clear water flowing over stones'],
      ['Thank your body. It carried you through every hard day.', 'Soft sunrise over a meadow'],
      ['Good morning. Be thankful you woke up today.', 'First light on a sleeping town'],
    ],
  },
  {
    label: 'Kindness',
    tags: '#kindnessmatters #bekind',
    ideas: [
      ['Be kind. Most people are carrying something heavy.', 'Rain on an empty bench at a bus stop'],
      ["A kind word can stay in someone's heart for years.", 'A small flower growing on an old wall'],
      ['Kindness is free. Use it often.', 'Birds sharing seeds on a ledge'],
      ['Hold the door. Say their name. Ask how they are.', 'A door half open with light coming in'],
      ['Treat people well, even when they do not see it.', 'A quiet street at dawn with lights still on'],
      ['The world needs more soft hearts like yours.', 'Pink flowers falling from a tree'],
      ['Feed the birds, water the plants, check on your friends.', 'Sparrows drinking from a water bowl'],
      ['Kind people make the world feel like home.', 'Lights coming on in houses at dusk'],
    ],
  },
  {
    label: 'Hope on hard days (at most once in two weeks)',
    tags: '#hope #brighterdays',
    ideas: [
      ['Hard days end too. Hold on till the morning.', 'Time-lapse of the night sky turning to dawn'],
      ['The darkest part of the night is just before sunrise.', 'The sky going from dark blue to orange'],
      ['You made it through every bad day so far. All of them.', 'A lighthouse light turning in the dark'],
      ['Today is heavy. Tomorrow may be lighter. Stay for it.', 'Clouds clearing after rain'],
      ['Hope is a small light. It is still a light.', 'A single candle in a dark room'],
      ['The rain stops. It always has.', 'Last drops falling from leaves as the sun comes out'],
      ['Tired is okay. Giving up is not the plan.', 'A small boat on calm water at dawn'],
      ['Your story does not end on a sad page.', 'Pages turning in the wind with sunlight on them'],
    ],
  },
  {
    label: 'Rest is allowed',
    tags: '#slowdown #restday',
    ideas: [
      ['Rest is not lazy. Even fields need a season off.', 'An empty field under soft morning fog'],
      ['Sleep early tonight. Tomorrow you will thank you.', 'The moon over quiet rooftops'],
      ['You can stop for a while without stopping for good.', 'A boat resting on a still lake'],
      ['A day off is part of the work.', 'A hammock swaying between trees'],
      ['Phone down. Sun up. Breathe.', 'Sunlight across a quiet bed with white sheets'],
      ['Rest your mind. It has done a lot for you.', 'Clouds floating slowly across the sky'],
      ['Tired hearts need slow days, not more plans.', 'Rain on a window, soft lamp light inside'],
      ['Do nothing for ten minutes. Watch what comes back.', 'Fish moving slowly in a pond'],
    ],
  },
  {
    label: 'Overthinking',
    tags: '#overthinking #calmyourmind',
    ideas: [
      ['Most of what you fear never happens.', 'Fog clearing to show a sunny valley'],
      ['Stop playing the same worry again and again. Change the song.', 'A record player spinning in soft light'],
      ['Your mind tells stories. Not all of them are true.', 'Clouds slowly changing shape'],
      ['Think less, live more today.', 'A kite flying high in a blue sky'],
      ['Not every thought needs an answer tonight.', 'Stars over a quiet house'],
      ['Overthinking turns small stones into mountains.', 'Pebbles on a beach with waves washing over them'],
      ["Let today's mind rest. Tomorrow has its own.", 'Sunset fading over still water'],
      ['You do not have to figure it all out this morning.', 'A misty road with soft sunlight'],
    ],
  },
  {
    label: 'Knowing your worth',
    tags: '#knowyourworth #selfworth',
    ideas: [
      ['You do not have to prove yourself to everyone.', 'A tall tree standing alone in a field'],
      ['Know your worth. Then stop giving discounts.', 'Gold sunlight on ocean waves'],
      ['If they do not see your value, someone else will.', 'A shell on the sand catching the light'],
      ['You are allowed to choose yourself.', 'A single flower opening in sunlight'],
      ['Stop shrinking to fit places you have outgrown.', 'A bird leaving its nest'],
      ['Saying no to them can be saying yes to you.', 'A path splitting in a green forest'],
      ['Your worth does not drop because someone cannot see it.', 'Stars behind passing clouds'],
      ['Stay near people who make you feel at home.', 'Warm lights in a window at night'],
    ],
  },
  {
    label: 'People and lessons',
    tags: '#lifelessons #lifequotes',
    ideas: [
      ['Some people come as gifts. Some come as lessons. Thank both.', 'Two paths meeting in a park'],
      ['Not everyone who smiles at you is happy for you.', 'Dark clouds behind a bright sun'],
      ['Distance from some people is a kind of peace.', 'A small island alone in a calm sea'],
      ['The right people will not make you beg to stay.', 'Birds landing together on a wire'],
      ['Watch what people do, not only what they say.', 'Wind moving through a field of wheat'],
      ['You outgrow some people. That is okay.', 'A tree letting go of its autumn leaves'],
      ['Keep the ones who stayed when it was hard.', 'An old bench under a big tree'],
      ['Some goodbyes make room for better hellos.', 'A train leaving a station at dawn'],
    ],
  },
  {
    label: 'Family love',
    tags: '#familylove #parents',
    ideas: [
      ['Mothers wake up first and sleep last. Thank yours today.', 'A kitchen at dawn with light coming in'],
      ["A father's love is often quiet. Look for it in what he does.", 'Old shoes by a door in morning light'],
      ['Home is where someone waits for you to eat.', 'Steam rising from a pot in a warm kitchen'],
      ['Call your parents today. One day you will wish you could.', 'An old phone on a wooden table'],
      ["Grandparents' stories are gold. Listen while you can.", 'Old photo frames in sunlight'],
      ['Family is not perfect. Love makes it work.', 'Many slippers lined up at a doorstep'],
      ["A mother's love is the only love that asks for nothing back.", 'Clothes drying on a line in sunlight'],
      ['Brothers and sisters: first friends, forever friends.', 'Two kites flying together'],
    ],
  },
  {
    label: 'Friendship',
    tags: '#friendshipquotes #truefriends',
    ideas: [
      ['A good friend is a cup of tea for the heart.', 'Two cups on a table by a window'],
      ['Old friends know the version of you no one else saw.', 'An old bicycle leaning on a wall'],
      ['Friends who check on you are rare. Keep them close.', 'Two birds sitting close on a branch'],
      ['Text that friend you miss. They miss you too.', 'A paper plane flying in a blue sky'],
      ['Real friends can sit in silence with you.', 'Two empty chairs facing the sea'],
      ['One true friend is worth a hundred followers.', 'One bright star in the night sky'],
      ['Good friends make bad days shorter.', 'Sun breaking through rain clouds'],
      ['Some friends feel like home the moment you see them.', 'A porch light glowing at dusk'],
    ],
  },
  {
    label: 'Starting again',
    tags: '#startagain #newbeginnings',
    ideas: [
      ['Starting again is not failing. It is being brave.', 'New leaves on a bare branch'],
      ['You can begin again on any ordinary Tuesday.', 'Morning light on an empty notebook'],
      ['It is never too late to change the plan.', 'A ship slowly turning on a calm sea'],
      ['Lost something? You still have you. Start there.', 'Sunrise over a beach after a storm'],
      ['Old doors close so you will look for new ones.', 'A gate opening onto a sunny field'],
      ['A new month, a clean page. Write something kind.', 'A blank page lifting in the breeze'],
      ['Falling down is part of learning to walk.', 'A young bird hopping along a branch'],
      ['Even the sun sets and starts again.', 'Time-lapse of a sunset turning into sunrise'],
    ],
  },
  {
    label: 'Faith it will work out',
    tags: '#faith #believe',
    ideas: [
      ['It will work out. Maybe not today, but it will.', 'Stars fading into the morning sky'],
      ["God's timing is never late. It just feels that way.", 'Sun breaking through clouds onto a field'],
      ['Pray, then do the work, then trust.', 'A diya flame steady in the breeze'],
      ['When you cannot see the way, trust the One who can.', 'A path through fog with soft light ahead'],
      ['Every night has a morning. Every worry has an end.', 'The moon setting as the sun rises'],
      ['Have faith in small beginnings.', 'A tiny seed in soil with a drop of water'],
      ['What you are praying for may already be on its way.', 'Birds flying home at dawn'],
      ['Believe the good is coming. Then make space for it.', 'An open window with curtains moving'],
    ],
  },
  {
    label: 'Happiness is simple',
    tags: '#happiness #happylife',
    ideas: [
      ['Happiness is not far away. It lives in today.', 'Sunflowers in a field'],
      ['Happy people are not lucky. They notice more.', 'Butterflies over flowers'],
      ['Do more of what makes your heart feel light.', 'A kite in the wind'],
      ['A good day is made of small happy minutes.', 'An empty swing in sunlight'],
      ['Laugh at yourself. It makes life easier.', 'A puppy playing in the grass'],
      ['Happiness grows when you share it.', 'Dandelion seeds blowing in the wind'],
      ['Simple life, happy heart.', 'A village house at dawn with smoke from the chimney'],
      ['Find what makes you smile and keep it near.', 'A window box of bright flowers'],
    ],
  },
  {
    label: 'Weekend calm',
    tags: '#weekendmood #slowweekend',
    ideas: [
      ['Saturday plans: sleep in, eat well, call someone you love.', 'Sunlight on soft bed sheets'],
      ['Weekends are for slow coffee and long talks.', 'Two cups on a balcony'],
      ['No alarms today. Let the sun wake you.', 'Sun through curtains onto a pillow'],
      ['Sunday reset: clean room, clear mind, calm heart.', 'Fresh flowers on a clean table'],
      ['Give your weekend to the things that fill you up.', 'Bees on flowers in a garden'],
      ['Sunday is for rest, family, and good food.', 'Steam from a pot of rice on a stove'],
      ['Slow weekend. Soft heart. Full plate.', 'A breakfast plate in morning sun'],
      ['The week was long. Let this Sunday be gentle.', 'A rain-washed garden in morning light'],
    ],
  },
];

const AT = '2026-12-17T00:00:00.000Z';

/** The pack as idea-bank ideas, themes interleaved, with fixed ids so two devices never make doubles. */
export function viralThemeIdeas(at = AT): Idea[] {
  const rounds = Math.max(...THEMES.map((t) => t.ideas.length));
  const out: Idea[] = [];
  for (let r = 0; r < rounds; r++) {
    for (const t of THEMES) {
      const pair = t.ideas[r];
      if (!pair) continue;
      const n = out.length + 1;
      out.push({
        id: `viral-${String(n).padStart(3, '0')}`,
        text: pair[0],
        note: `Viral theme: ${t.label}. Video: ${pair[1]}, no people, no text. Hashtags to try: ${t.tags}.`,
        source: 'text',
        // After the famous-quotes pack, a second apart, so Plan my week takes them in this order.
        createdAt: new Date(Date.parse(at) + n * 1000).toISOString(),
        updatedAt: at,
      });
    }
  }
  return out;
}

export const VIRAL_COUNT = THEMES.reduce((n, t) => n + t.ideas.length, 0);
