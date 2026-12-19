import { describe, expect, it } from 'vitest';
import { checkCaption, composeCaption, fixLongDashes, stripHidden, summarise } from './check';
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

const byId = (text: string, c = ctx) => Object.fromEntries(checkCaption(text, c, defaultSettings).map((r) => [r.id, r]));

describe('follow line', () => {
  it('goes under the sign-off on every caption, and only warns when an older caption lacks it', () => {
    const caption = composeCaption('Body.', defaultSettings, SAT_SET, 2026);
    expect(caption).toContain('Find beauty in the little things 🌸\nGood morning and life quotes, waiting here for you ☀️\n\n#goodmorning');
    expect(composeCaption('Body.', { ...defaultSettings, followLine: '' }, SAT_SET, 2026)).not.toContain('waiting here for you');
    expect(byId(saturday.replace('Good morning and life quotes, waiting here for you ☀️\n', ''))['sign-off'].status).toBe('warn');
    expect(byId(saturday.replace('Find beauty in the little things 🌸\n', ''))['sign-off'].status).toBe('fail');
  });

  it('never counts an older follow line in a draft as the greeting', () => {
    const old = saturday
      .replace('Good morning and life quotes, waiting here for you ☀️', 'A new good morning here every day at 7 ☀️')
      .replace('Good morning. Wishing you a calm, unhurried Saturday ☕\n\n', '');
    expect(byId(old).greeting.status).not.toBe('pass');
  });
});

describe('checkCaption', () => {
  it('passes the real Saturday caption with no fails or warnings', () => {
    const results = checkCaption(saturday, ctx, defaultSettings);
    const bad = results.filter((r) => r.status !== 'pass').map((r) => `${r.id}: ${r.detail}`);
    expect(bad).toEqual([]);
    expect(summarise(results)).toEqual({ fails: 0, warns: 0 });
  });

  it('counts a "For …" dedication as the one closing line', () => {
    expect(byId(saturday)['one-ask'].status).toBe('pass');
  });

  it('fails a long dash and fixes it to a full stop', () => {
    const t = saturday.replace('Put them down.', 'Put them down — gently.');
    const r = byId(t)['long-dash'];
    expect(r.status).toBe('fail');
    expect(r.fix!(t)).not.toMatch(/—/);
    expect(fixLongDashes('a — b')).toBe('a. b');
  });

  it('fails when the hashtag count is not 5', () => {
    const t = saturday.replace(' #lifeisbeautiful', '');
    expect(byId(t).hashtags.status).toBe('fail');
  });

  it('warns on a tag outside the day set', () => {
    const t = saturday.replace('#weekendvibes', '#instagood');
    expect(byId(t).hashtags.status).toBe('warn');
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
    expect(byId(saturday.replace('🍃', '✨'))['banned-emoji'].status).toBe('fail');
    expect(byId(saturday + '\nAt @life.is.beautiful_._ we remind you to appreciate life\'s precious moments.')['old-line'].status).toBe('fail');
    expect(byId(saturday.replace('Find beauty in the little things 🌸', ''))['sign-off'].status).toBe('fail');
  });

  it('warns on two asks', () => {
    const t = saturday.replace('For anyone who needs a gentle start today 🌸', 'For anyone who needs a gentle start today 🌸\nSave this for later 🤍');
    expect(byId(t)['one-ask'].status).toBe('warn');
  });

  it('warns on "healing" outside a hard-day post but not on one', () => {
    const t = saturday.replace('Put them down.', 'Put them down. Healing takes time.');
    expect(byId(t).healing.status).toBe('warn');
    expect(byId(t, { ...ctx, hardDay: true }).healing.status).toBe('pass');
  });

  it('finds and strips hidden characters', () => {
    const t = saturday.replace('Put them', 'Put them​');
    const r = byId(t).hidden;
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
