import { describe, expect, it } from 'vitest';
import { buildRequest, greetingFor, nextRemakes } from './brief';
import { batchJobs } from './batch';
import { buildWeek, daysSinceLastPost, gapWarnings } from './week';
import { festivalOn, nextFestival } from './festivals';
import { scoreHook } from './hooks';
import { defaultSettings } from './settings';
import type { Post } from './db';

let seq = 0;
const post = (p: Partial<Post> & Pick<Post, 'date'>): Post => ({
  id: `p${seq++}`,
  time: '07:00',
  format: 'reel',
  theme: 'x',
  status: 'posted',
  created_at: '',
  updated_at: '',
  deleted_at: null,
  ...p,
});
const bank = defaultSettings.remakeBank;

describe('remake bank (playbook: one proven winner a week)', () => {
  it('hands out unused lines in the bank order', () => {
    expect(nextRemakes([], defaultSettings, 2).map((r) => r.line)).toEqual([bank[0].line, bank[1].line]);
    const used = [post({ date: '2026-11-28', remakeOf: bank[0].line })];
    expect(nextRemakes(used, defaultSettings, 1)[0].line).toBe(bank[1].line);
  });

  it("Plan my week gives Wednesday's remake slot the next line, and Sunday a new one", () => {
    const week = buildWeek('2026-11-30', defaultSettings, []);
    const jobs = batchJobs(week, '2026-11-30', 'send', false, [bank[1].line, bank[2].line]);
    expect(jobs.filter((j) => j.remakeOf).map((j) => [j.date, j.remakeOf])).toEqual([
      ['2026-12-02', bank[1].line],
    ]);
  });

  it('keeps a Sunday line of your own', () => {
    const own = post({ date: '2026-12-06', status: 'idea', idea: 'My own Sunday line' });
    const week = buildWeek('2026-11-30', defaultSettings, [own]);
    const jobs = batchJobs(week, '2026-11-30', 'send', false, [bank[1].line, bank[2].line]);
    expect(jobs.filter((j) => j.remakeOf).map((j) => j.date)).toEqual(['2026-12-02']);
    expect(jobs.find((j) => j.date === '2026-12-06')).toMatchObject({ idea: 'My own Sunday line' });
  });

  it('the request carries the remake line to Gemini', () => {
    expect(buildRequest({ format: 'reel', date: '2026-12-02', settings: defaultSettings, posts: [], ask: 'send', remakeOf: bank[1].line }).remakeOf).toBe(bank[1].line);
  });
});

describe('hook length follows your top reels: 8 to 16 words', () => {
  it('full marks for 8 to 16 words, less for shorter', () => {
    const len = (l: string) => scoreHook(l).checks.find((c) => c.name === 'Length')!.score;
    expect(len(bank[0].line)).toBe(100); // 14 words, your most-shared reel
    expect(len("Let's welcome the day with a heart full of sunshine and a smile.")).toBe(100);
    expect(len('Smile today, friend.')).toBeLessThan(100);
  });

  it('every remake-bank line scores OK or better', () => {
    for (const r of bank) expect(scoreHook(r.line).verdict, r.line).not.toBe('WEAK');
  });
});

describe('posting gaps (playbook: never more than 2 days)', () => {
  const sat = post({ date: '2026-11-28' });
  it('counts days since the last post that went out', () => {
    expect(daysSinceLastPost([sat], '2026-11-30')).toBe(2);
    expect(daysSinceLastPost([], '2026-11-30')).toBeNull();
  });
  it("warns at 2 days unless today's post is ready, and when nothing is written for 3 days", () => {
    expect(gapWarnings([sat], '2026-11-30')[0]).toMatch(/^2 days since your last post/);
    expect(gapWarnings([sat, post({ date: '2026-11-30', status: 'ready' })], '2026-11-30')).toEqual([]);
    expect(gapWarnings([sat], '2026-11-29')).toEqual(['Nothing is written for the next 3 days. Use Plan my week, or write one now.']);
  });
});

describe('festivals', () => {
  it('finds the next one within 3 weeks', () => {
    expect(nextFestival('2026-12-10')).toMatchObject({ name: 'Christmas', inDays: 15 });
    expect(nextFestival('2026-11-28')).toBeUndefined();
  });
  it('turns the day into a greeting that still passes the caption greeting rule', () => {
    expect(greetingFor('2026-12-25')).toBe('Good morning, and Merry Christmas to you and yours ☀️');
    const req = buildRequest({ format: 'reel', date: '2026-12-25', settings: defaultSettings, posts: [], ask: 'send' });
    expect(req.theme).toMatch(/^Christmas greeting/);
    expect(req.idea).toBe(festivalOn('2026-12-25')!.idea);
  });
  it('a festival on a remake day takes the greeting, not a remake', () => {
    const week = buildWeek('2027-03-08', defaultSettings, []); // Wed 10 Mar 2027: Eid al-Fitr (approx)
    const wed = batchJobs(week, '2027-03-08', 'send', false, [bank[1].line]).find((j) => j.date === '2027-03-10')!;
    expect(wed.remakeOf).toBeUndefined();
    expect(wed.idea).toMatch(/^Eid al-Fitr greeting/);
  });
});

describe('playbook targets and carousels', () => {
  it('measures the playbook KPIs the playbook way', async () => {
    const { playbookTargets, weeksIn } = await import('./targets');
    const today = '2026-12-20';
    const posts = [1000, 2000, 3000].map((v, i) => post({ date: `2026-12-${18 - i}`, stats: { views: v, shares: v / 40 } }));
    const t = playbookTargets(posts, [{ day: '2026-12-10', followers: 61_900 }, { day: '2026-12-20', followers: 62_100 }], today);
    expect(t.map((x) => [x.label, x.shown])).toEqual([
      ['Reels a week', '3'],
      ['Photos and carousels a week', '0'],
      ['Median reel views', '2,000'],
      ['Shares per 1,000 views', '25.0'],
      ['New followers a day', '20.0'],
    ]);
    expect(weeksIn(today)).toBe(3);
    // The reply-rate row appears only when comments could be read.
    expect(playbookTargets(posts, [], today, 50).at(-1)).toMatchObject({ label: 'Comments replied to', shown: '50%' });
    expect(playbookTargets(posts, [], today, null).at(-1)?.shown).toBe('–');
  });

  it('warns about a second carousel in the same month', async () => {
    const { carouselsInMonth, weekWarnings } = await import('./week');
    const two = [post({ date: '2026-12-05', format: 'carousel', status: 'ready' }), post({ date: '2026-12-19', format: 'carousel', status: 'idea' })];
    expect(carouselsInMonth(two, '2026-12')).toHaveLength(2);
    const week = buildWeek('2026-12-14', defaultSettings, two);
    expect(weekWarnings(week, two, new Date('2026-12-01T06:00:00Z')).some((w) => w.startsWith('2 carousels in December'))).toBe(true);
  });

  it('does not count the Thursday carousels Socia plans itself', async () => {
    const { weekWarnings } = await import('./week');
    const posts = [post({ date: '2026-12-05', format: 'carousel' }), post({ date: '2026-12-24', format: 'carousel' }), post({ date: '2026-12-31', format: 'carousel' })];
    expect(weekWarnings(buildWeek('2026-12-28', defaultSettings, posts), posts, new Date('2026-12-28T06:00:00Z')).filter((w) => w.includes('carousels in'))).toEqual([]);
  });

  it("says tomorrow is empty only when nothing is written for it", async () => {
    const { weekWarnings } = await import('./week');
    const { sampleReel } = await import('../netlify/lib/sample');
    const night = new Date('2026-12-31T16:30:00Z'); // 10pm in India, Friday is a reel day
    const says = (posts: Post[]) => weekWarnings(buildWeek('2026-12-28', defaultSettings, posts), posts, night).includes("Tomorrow's slot is still empty.");
    expect(says([])).toBe(true);
    expect(says([post({ date: '2027-01-01', status: 'idea' })])).toBe(true);
    expect(says([post({ date: '2027-01-01', status: 'idea', pkg: sampleReel })])).toBe(false);
  });

  it('shows the post people saw when a day has two', async () => {
    const { bestOf } = await import('./week');
    const two = [post({ date: '2026-12-31', id: 'a', igId: '1', stats: { views: 0 } }), post({ date: '2026-12-31', id: 'b', igId: '2', stats: { views: 13_000 } })].map((p) => ({ ...p, status: 'posted' as const }));
    expect(bestOf(two)?.id).toBe('b');
  });
});

describe('asks', () => {
  it('Send by default, Save on carousels, and the wording rotates by day', async () => {
    const { nextAsk, askLine } = await import('./brief');
    const { defaultSettings } = await import('./settings');
    expect(nextAsk([], '2026-12-01')).toBe('send');
    expect(nextAsk([], '2026-12-01', 'send', 'carousel')).toBe('save');
    const lines = ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => askLine(defaultSettings, 'send', d));
    expect(new Set(lines).size).toBe(3);
    expect(lines.every((l) => /^For /.test(l))).toBe(true);
  });
  it('the alternate test ignores missed days and stale drafts', async () => {
    const { nextAsk } = await import('./brief');
    const base = { time: '07:00', format: 'reel' as const, theme: 'x', created_at: '', updated_at: '', deleted_at: null };
    const posts = [
      { ...base, id: 'a', date: '2026-11-28', status: 'posted' as const, ask: 'send' as const },
      { ...base, id: 'b', date: '2026-11-29', status: 'ready' as const, ask: 'save' as const }, // missed: never went out
      { ...base, id: 'c', date: '2026-11-27', status: 'idea' as const, ask: 'save' as const },
    ];
    expect(nextAsk(posts, '2026-11-30', 'alternate')).toBe('save');
  });
});

describe('monthly carousel', () => {
  it('goes on the first Saturday of each month, drafted with a Save ask, replacing an older reel draft', async () => {
    const { isCarouselDay, buildWeek } = await import('./week');
    const { batchJobs } = await import('./batch');
    const { planSlot } = await import('./brief');
    const { defaultSettings } = await import('./settings');
    expect(isCarouselDay('2026-12-05', defaultSettings)).toBe(true);
    expect(isCarouselDay('2026-12-12', defaultSettings)).toBe(false);
    expect(isCarouselDay('2027-01-02', defaultSettings)).toBe(true);
    expect(planSlot('2026-12-05', defaultSettings)?.format).toBe('carousel');
    expect(isCarouselDay('2026-12-05', { ...defaultSettings, monthlyCarousel: { enabled: false, weekday: 6 } })).toBe(false);

    const reelDraft = { id: 'd', date: '2026-12-05', time: '07:00', format: 'reel' as const, theme: 'x', status: 'idea' as const, pkg: {} as never, created_at: '', updated_at: '', deleted_at: null };
    const week = buildWeek('2026-11-30', defaultSettings, [reelDraft]);
    const jobs = batchJobs(week, '2026-11-30', 'send');
    expect(jobs.find((j) => j.date === '2026-12-05')).toMatchObject({ format: 'carousel', ask: 'save', existingId: 'd' });
    // The reels around it keep alternating as before.
    expect(jobs.filter((j) => j.format === 'reel').map((j) => j.ask)).toEqual(['send', 'save', 'send', 'save']);
  });
});

describe('visual variety', () => {
  it('keeps a themed subject, rotates the rest, and never repeats what recent posts showed', async () => {
    const { pickScene, SCENE_BANK } = await import('./scenes');
    expect(pickScene('Coffee and a new week', [], '2026-12-07')).toMatch(/coffee|chai|kettle/);
    const flower = pickScene('Smile and flowers', ['white jasmine flowers in a bowl', 'a pink rose by a window'], '2026-12-06');
    expect(flower).not.toMatch(/jasmine|rose/);
    expect(SCENE_BANK.map((s) => s.scene)).toContain(flower);
    // A run of picks in one Plan my week never repeats a subject.
    const picked: string[] = [];
    for (const d of ['2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-09']) picked.push(pickScene('Calm slow morning', [], d, picked));
    expect(new Set(picked).size).toBe(picked.length);
  });
  it('allows one cup-or-window scene a week and sends other days outdoors', async () => {
    const { pickScene, isCupOrWindow, isOutdoor, SCENE_BANK } = await import('./scenes');
    // Coffee Monday gets its cup when the week has none yet...
    expect(isCupOrWindow(pickScene('Coffee and a new week', [], '2026-12-21'))).toBe(true);
    // ...but not when one is already within the week: then it goes outdoors.
    const cupMonday = pickScene('Coffee and a new week', [], '2026-12-21', [], SCENE_BANK, ['a steaming cup of coffee on a wooden windowsill']);
    expect(isOutdoor(cupMonday)).toBe(true);
    // Any theme without a subject of its own goes outdoors, for a whole Plan my week run.
    const picked: string[] = [];
    for (const d of ['2026-12-23', '2026-12-25', '2026-12-26']) picked.push(pickScene('Calm slow morning', [], d, picked));
    expect(picked.every(isOutdoor)).toBe(true);
    // Flower days don't pick the rose by a window when a cup is already in the week.
    const flowers = pickScene('Smile and flowers', [], '2026-12-27', ['a cup of chai on a balcony']);
    expect(isCupOrWindow(flowers)).toBe(false);
    // The bank leans outdoors: at least three in four scenes.
    expect(SCENE_BANK.filter((s) => isOutdoor(s.scene)).length / SCENE_BANK.length).toBeGreaterThanOrEqual(0.75);
  });

  it('asks for a phone shot list on the film day only', async () => {
    const { buildRequest } = await import('./brief');
    const { defaultSettings } = await import('./settings');
    const sat = buildRequest({ format: 'reel', date: '2026-12-26', settings: defaultSettings, posts: [], ask: 'send' });
    // Christmas and New Year fall on Fridays: festival reels keep the AI video.
    expect(buildRequest({ format: 'reel', date: '2026-12-25', settings: defaultSettings, posts: [], ask: 'send' }).filmIt).toBeUndefined();
    const plainFri = buildRequest({ format: 'reel', date: '2027-01-08', settings: defaultSettings, posts: [], ask: 'send' });
    expect(sat.filmIt).toBeUndefined();
    expect(plainFri.filmIt).toBe(true);
    expect(buildRequest({ format: 'reel', date: '2027-01-08', settings: { ...defaultSettings, filmDay: -1 }, posts: [], ask: 'send' }).filmIt).toBeUndefined();
    const { filmRules } = await import('../netlify/functions/create');
    expect(filmRules(plainFri).join(' ')).toMatch(/phoneShots/);
    expect(filmRules(sat)).toEqual([]);
  });

  it('sends the subject and recent visuals with every feed request', async () => {
    const { buildRequest } = await import('./brief');
    const { defaultSettings } = await import('./settings');
    const reel = { id: 'r', date: '2026-12-04', time: '07:00', format: 'reel' as const, theme: 'x', status: 'ready' as const, created_at: '', updated_at: '', deleted_at: null,
      pkg: { kind: 'reel', shotPlan: { lengthSec: 8, clips: [{ id: 'A', look: 'x'.repeat(400) }], audio: '' } } as never };
    const req = buildRequest({ format: 'reel', date: '2026-12-06', settings: defaultSettings, posts: [reel], ask: 'send' });
    expect(req.scene).toBeTruthy();
    expect(req.recentLooks?.[0].length).toBeLessThanOrEqual(200);
    const { CreateRequest } = await import('./contracts');
    expect(CreateRequest.safeParse(req).success).toBe(true);
  });
});

describe('weekly recap', () => {
  it('shows on the Sundays (and Mondays) between 2-week reviews, numbers only', async () => {
    const { recapDue, weeklyRecap } = await import('./review');
    const { defaultSettings } = await import('./settings');
    expect(recapDue('2026-12-06')).toBe('2026-12-06'); // between reviews
    expect(recapDue('2026-12-07')).toBe('2026-12-06');
    expect(recapDue('2026-12-13')).toBeNull(); // a review Sunday
    expect(recapDue('2026-12-08')).toBeNull();
    const base = { time: '07:00', format: 'reel' as const, theme: 'x', status: 'posted' as const, created_at: '', updated_at: '', deleted_at: null };
    const posts = [
      { ...base, id: 'a', date: '2026-12-02', firstLine: 'A', stats: { views: 3000, shares: 60, watchMs: 4200 } },
      { ...base, id: 'b', date: '2026-12-04', firstLine: 'B', stats: { views: 1000, shares: 10, watchMs: 3000 } },
      { ...base, id: 'c', date: '2026-11-27', firstLine: 'C', stats: { views: 1000 } },
    ];
    const r = weeklyRecap(posts, defaultSettings, '2026-12-06');
    expect(r).toMatchObject({ made: 2, medianViews: 2000, prevMedianViews: 1000, best: { firstLine: 'A', views: 3000 } });
    expect(r.watchSeconds).toBeCloseTo(3.6);
  });
});

describe('creative rotation', () => {
  it('mixes who a post is for, caption style, light and greeting across days', async () => {
    const { creativeFor, LIGHT_MOODS } = await import('./creative');
    const days = Array.from({ length: 15 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    const picks = days.map((d) => creativeFor(d, { ask: 'send', morning: true, format: 'reel' }));
    expect(picks.filter((p) => p.sendTo).length).toBe(5); // one in three
    expect(picks.filter((p) => p.captionStyle === 'micro-story').length).toBe(3); // one in five
    expect(new Set(picks.map((p) => p.lightMood)).size).toBe(LIGHT_MOODS.length);
    expect(picks.filter((p) => p.coverGreeting === 'Good morning!').length).toBeGreaterThanOrEqual(7);
    expect(creativeFor('2026-12-03', { ask: 'save', morning: false, format: 'reel' })).toMatchObject({ sendTo: undefined, coverGreeting: undefined });
  });
  it('turns a send-to day into a personal ask that still passes the one-ask check', async () => {
    const { buildRequest } = await import('./brief');
    const { defaultSettings } = await import('./settings');
    const { CreateRequest } = await import('./contracts');
    const dates = Array.from({ length: 6 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    const reqs = dates.map((date) => buildRequest({ format: 'reel', date, settings: defaultSettings, posts: [], ask: 'send' }));
    const personal = reqs.find((r) => r.sendTo)!;
    expect(personal.ask).toBe(`For ${personal.sendTo} 🤍`);
    expect(reqs.every((r) => CreateRequest.safeParse(r).success)).toBe(true);
    expect(buildRequest({ format: 'reel', date: '2026-12-25', settings: defaultSettings, posts: [], ask: 'send' }).hindiLine).toBe(true);
  });
});

describe('daily outbound comments', () => {
  it('picks 5 pages a day and moves through the whole list', async () => {
    const { pagesForToday } = await import('./components/EngageSection');
    const pages = Array.from({ length: 12 }, (_, i) => `page${i}`);
    const a = pagesForToday(pages, '2026-12-05');
    const b = pagesForToday(pages, '2026-12-06');
    expect(a).toHaveLength(5);
    expect(new Set([...a, ...b]).size).toBeGreaterThan(5);
    expect(pagesForToday(['@one', 'two'], '2026-12-05')).toEqual(['one', 'two']);
  });
  it('outbound comments never ask questions', async () => {
    const { dropQuestions } = await import('../netlify/lib/drafts');
    expect(dropQuestions('This line feels like a warm hug 🌸 How do you find these?')).toBe('This line feels like a warm hug 🌸');
  });
});

describe('festival visuals', () => {
  it('uses the festival’s own scene, not the Diwali one, and keeps light words out of the template', async () => {
    const { buildRequest } = await import('./brief');
    const { defaultSettings } = await import('./settings');
    const xmas = buildRequest({ format: 'reel', date: '2026-12-25', settings: defaultSettings, posts: [], ask: 'send' });
    expect(xmas.scene).toMatch(/fairy/);
    expect(xmas.scene).not.toMatch(/diya|marigold/);
    expect(defaultSettings.promptTemplate).not.toMatch(/golden/);
  });
});

describe('idea bank', () => {
  it('merges ideas from two devices one by one, and keeps deletes', async () => {
    const { mergeIdeas } = await import('./ideas');
    const base = { source: 'text' as const, createdAt: '2026-12-05T01:00:00Z' };
    const phone = [{ ...base, id: 'a', text: 'rain', updatedAt: '2026-12-05T01:00:00Z' }, { ...base, id: 'b', text: 'chai', updatedAt: '2026-12-05T02:00:00Z', deletedAt: '2026-12-05T02:00:00Z' }];
    const laptop = [{ ...base, id: 'b', text: 'chai', updatedAt: '2026-12-05T01:00:00Z' }, { ...base, id: 'c', text: 'mom', updatedAt: '2026-12-05T01:30:00Z' }];
    const m = mergeIdeas(phone, laptop, Date.parse('2026-12-06T00:00:00Z'));
    expect(m.map((i) => i.id).sort()).toEqual(['a', 'b', 'c']);
    expect(m.find((i) => i.id === 'b')?.deletedAt).toBeTruthy();
    expect(mergeIdeas(phone, laptop, Date.parse('2027-02-01T00:00:00Z')).map((i) => i.id).sort()).toEqual(['a', 'c']);
  });
  it('Plan my week takes up to 3 ideas for open slots, never for remakes or carousels', async () => {
    const { buildWeek } = await import('./week');
    const { batchJobs } = await import('./batch');
    const { defaultSettings } = await import('./settings');
    const week = buildWeek('2026-11-30', defaultSettings, []);
    const jobs = batchJobs(week, '2026-11-30', 'send', false, ['A remake line'], [
      { id: 'i1', text: 'rain on the window' },
      { id: 'i2', text: 'mom humming in the kitchen' },
      { id: 'i3', text: 'third idea' },
      { id: 'i4', text: 'fourth idea' },
    ]);
    const used = jobs.filter((j) => j.ideaId);
    expect(used.map((j) => j.ideaId)).toEqual(['i1', 'i2', 'i3']);
    expect(used.every((j) => !j.remakeOf && j.format !== 'carousel')).toBe(true);
    expect(jobs.find((j) => j.date === '2026-12-02')?.remakeOf).toBe('A remake line');
  });
});

describe('posting time (19 Dec 2026 study: on-time reels got 3,851 median views, late ones 2,167)', () => {
  it('warns about posts that went out outside 6:30 to 7:15am, and about slots set outside it', async () => {
    const { timeWarnings } = await import('./week');
    const { defaultSettings } = await import('./settings');
    const late = post({ date: '2026-12-21', status: 'posted', igId: '1', time: '08:40' });
    const fine = post({ date: '2026-12-23', status: 'posted', igId: '2', time: '07:02' });
    expect(timeWarnings(buildWeek('2026-12-21', defaultSettings, [late, fine]))).toEqual([
      '1 post this week went out outside 6:30 to 7:15am (Mon 8:40am). On-time reels got 3,851 median views, the others 2,167. Schedule them in Instagram the night before.',
    ]);
    expect(timeWarnings(buildWeek('2026-12-21', defaultSettings, [fine]))).toEqual([]);
    const evening = { ...defaultSettings, slots: defaultSettings.slots.map((s) => (s.weekday === 6 ? { ...s, time: '19:30' } : s)) };
    expect(timeWarnings(buildWeek('2026-12-21', evening, []))[0]).toMatch(/^Saturday is set for 7:30pm/);
  });
});

describe('follows targets', () => {
  it('shows follows and net followers a week once the growth numbers are in', async () => {
    const { playbookTargets } = await import('./targets');
    const rows = playbookTargets([], [], '2026-12-19', undefined, undefined, { follows: 341, net: -261, weeks: 4 });
    expect(rows.find((r) => r.label === 'Follows a week')).toMatchObject({ shown: '85', week4: 120, week12: 160 });
    expect(rows.find((r) => r.label === 'Net followers a week')).toMatchObject({ shown: '−65', week4: 0, week12: 50 });
    expect(playbookTargets([], [], '2026-12-19', undefined, undefined, null).find((r) => r.label === 'Follows a week')?.shown).toBe('–');
    expect(playbookTargets([], [], '2026-12-19').some((r) => r.label.startsWith('Follows'))).toBe(false);
  });
});
