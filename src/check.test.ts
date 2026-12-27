import { describe, expect, it } from 'vitest';
import { checkPost, composeCaption, fixEasy, fixLongDashes, stripHidden, summarise } from './check';
import { lockQuote } from './quoteMode';
import { sampleReel } from '../netlify/lib/sample';
import { defaultSettings } from './settings';

const SAT_SET = defaultSettings.hashtagSets.sat;
const ctx = { morning: true, hashtagSet: SAT_SET, hardDay: false, year: 2026 };

// Saturday Nov 28 caption as posted (human score 79.1 in the old checker)
const saturday = `If it's out of your control, let it be out of your mind too.

Some things were never yours to carry. Put them down.

Make a warm cup and open the window. Let this Saturday move as slowly as it wants, with nothing to fix before lunch. You've done enough this week 🍃

Good morning. Wishing you a calm, unhurried Saturday ☕

For anyone who needs a gentle start today 🌸

Find beauty in the little things 🌸
Good morning and life quotes, waiting here for you ☀️
@life.is.beautiful_._
© Jeemon Puthusseri | life.is.beautiful_._ 2026

#goodmorning #weekendvibes #riseandshine #morningcoffee #lifeisbeautiful`;

const byId = (text: string, c = ctx) => Object.fromEntries(checkPost(text, c, defaultSettings).map((r) => [r.id, r]));

describe('follow line', () => {
  it('goes under the sign-off on every caption, and only warns when an older caption lacks it', () => {
    const caption = composeCaption('Body.', defaultSettings, SAT_SET, 2026);
    expect(caption).toContain('Find beauty in the little things 🌸\nGood morning and life quotes, waiting here for you ☀️\n\n#goodmorning');
    expect(composeCaption('Body.', { ...defaultSettings, followLine: '' }, SAT_SET, 2026)).not.toContain('waiting here for you');
    expect(byId(saturday.replace('Good morning and life quotes, waiting here for you ☀️\n', '')).ending.status).toBe('warn');
    expect(byId(saturday.replace('Find beauty in the little things 🌸\n', '')).ending.status).toBe('fail');
  });

  it('never counts an older follow line in a draft as the greeting', () => {
    const old = saturday
      .replace('Good morning and life quotes, waiting here for you ☀️', 'A new good morning here every day at 7 ☀️')
      .replace('Good morning. Wishing you a calm, unhurried Saturday ☕\n\n', '');
    expect(byId(old).greeting.status).not.toBe('pass');
  });
});

describe('checkPost', () => {
  it('passes the real Saturday caption with no fails or warnings', () => {
    const results = checkPost(saturday, ctx, defaultSettings);
    const bad = results.filter((r) => r.status !== 'pass').map((r) => `${r.id}: ${r.detail}`);
    expect(bad).toEqual([]);
    expect(summarise(results)).toEqual({ fails: 0, warns: 0 });
  });

  it('counts a "For …" dedication as the one closing line', () => {
    expect(byId(saturday).closing.status).toBe('pass');
  });

  it('fails a long dash and fixes it to a full stop', () => {
    const t = saturday.replace('Put them down.', 'Put them down — gently.');
    const r = byId(t).signs;
    expect(r.status).toBe('fail');
    expect(fixEasy(t, defaultSettings).text).not.toMatch(/—/);
    expect(fixLongDashes('a — b')).toBe('a. B');
    expect(fixLongDashes('7–10 seconds')).toBe('7-10 seconds');
  });

  it('fails when the hashtag count is not 5', () => {
    const t = saturday.replace(' #lifeisbeautiful', '');
    expect(byId(t).ending.status).toBe('fail');
  });

  it('warns on a tag outside the day set', () => {
    const t = saturday.replace('#weekendvibes', '#instagood');
    expect(byId(t).ending.status).toBe('warn');
  });

  it('fails a first line over 80 characters or starting with an emoji', () => {
    const long = saturday.replace(
      "If it's out of your control, let it be out of your mind too.",
      "If it's out of your control, let it be out of your mind too, and let your heart rest a while today.",
    );
    expect(byId(long)['first-line'].status).toBe('fail');
    expect(byId(`🌸 ${saturday}`)['first-line'].status).toBe('fail');
  });

  it('fails a morning post with no greeting', () => {
    const t = saturday.replace('Good morning. Wishing you a calm, unhurried Saturday ☕', 'Wishing you a calm, unhurried Saturday ☕');
    expect(byId(t).greeting.status).toBe('fail');
  });

  it('fails banned emoji, the old line and a missing sign-off', () => {
    expect(byId(saturday.replace('🍃', '✨')).signs.status).toBe('fail');
    expect(byId(saturday + '\nAt @life.is.beautiful_._ we remind you to appreciate life\'s precious moments.').ending.status).toBe('fail');
    expect(byId(saturday.replace('Find beauty in the little things 🌸', '')).ending.status).toBe('fail');
  });

  it('warns on two asks', () => {
    const t = saturday.replace('For anyone who needs a gentle start today 🌸', 'For anyone who needs a gentle start today 🌸\nSave this for later 🤍');
    expect(byId(t).closing.status).toBe('warn');
  });

  it('warns on "healing" outside a hard-day post but not on one', () => {
    const t = saturday.replace('Put them down.', 'Put them down. Healing takes time.');
    expect(byId(t).words.status).toBe('warn');
    expect(byId(t, { ...ctx, hardDay: true }).words.status).toBe('pass');
  });

  it('finds and strips hidden characters', () => {
    const t = saturday.replace('Put them', 'Put them​');
    const r = byId(t).signs;
    expect(r.status).toBe('warn');
    expect(stripHidden('a b​c')).toBe('a bc');
  });
});

describe('composeCaption', () => {
  it('adds the sign-off with the year and the hashtags', () => {
    const out = composeCaption('Line one.\n\nGood morning.', { ...defaultSettings, signOff: ['Find beauty in the little things 🌸', '© {year}'] }, SAT_SET, 2027);
    expect(out).toContain('Find beauty in the little things 🌸\n© 2027');
    expect(out.trim().split('\n').pop()).toBe(SAT_SET.join(' '));
  });
});

describe('one check, over everything a reader sees', () => {
  const pkgCheck = (pkg: typeof sampleReel, text = saturday) => Object.fromEntries(checkPost(text, ctx, defaultSettings, pkg).map((r) => [r.id, r]));

  it('gives at most eight results, and names a tired word once however many lists hold it', () => {
    const t = saturday.replace('Put them down.', 'Put them down and delve into the tapestry.');
    const results = checkPost(t, ctx, defaultSettings, sampleReel);
    expect(results.length).toBeLessThanOrEqual(8);
    const words = results.find((r) => r.id === 'words')!;
    expect(words.status).toBe('warn');
    expect(words.detail.match(/tapestry/g)).toHaveLength(1);
    expect(words.detail.match(/delve/g)).toHaveLength(1);
  });

  it('reads the text on screen too, but only the caption can hold a post back', () => {
    const cards = [{ from: 0, to: 8, text: 'Rise and shine — today is yours.' }];
    const r = pkgCheck({ ...sampleReel, cards });
    expect(r.words.detail).toContain('rise and shine');
    expect(r.signs.status).toBe('warn');
    expect(pkgCheck({ ...sampleReel, cards: [{ from: 0, to: 1, text: sampleReel.cards[0].text }] }).screen.status).toBe('warn');
  });

  it('a lead line that reads like a closing line is not counted as one', () => {
    const lead = `For everyone who had a long week ☕\n\n${saturday}`;
    const closing = checkPost(lead, { ...ctx, lead: true }, defaultSettings).find((r) => r.id === 'closing')!;
    expect(closing.status).toBe('pass');
  });

  it('fixes the easy ones in the caption and on screen, and leaves the ending alone', () => {
    const pkg = { ...sampleReel, cards: [{ from: 0, to: 8, text: 'Delve into today — slowly.' }] };
    const out = fixEasy(saturday.replace('Put them down.', 'Put them down — in order to rest ✨'), defaultSettings, pkg);
    expect(out.text).toContain('Put them down. To rest\n');
    expect(out.pkg?.kind === 'reel' && out.pkg.cards[0].text).toBe('Look at today. Slowly.');
    expect(out.text.split('\n\n').slice(-2)).toEqual(saturday.split('\n\n').slice(-2));
    expect(fixEasy(saturday, defaultSettings, sampleReel)).toEqual({ text: saturday, pkg: sampleReel });
  });

  it("never touches or judges the words of someone else's quote", () => {
    const quote = 'Solitude — a rare and serene friend to the heart.';
    const pkg = lockQuote(sampleReel, quote, 'A. Writer');
    const text = saturday.replace("If it's out of your control, let it be out of your mind too.", `${quote}\n~ A. Writer`);
    const r = pkgCheck(pkg, text);
    expect([r.words.status, r.signs.status]).toEqual(['pass', 'pass']);
    expect(fixEasy(text, defaultSettings, pkg)).toEqual({ text, pkg });
  });

  it('leaves the joiners inside emoji and Hindi words', () => {
    expect(stripHidden('👩‍👧 क्‍या')).toBe('👩‍👧 क्‍या');
    expect(stripHidden('a\u200Db')).toBe('ab');
  });
});
