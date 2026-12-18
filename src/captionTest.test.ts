import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { CAPTION_TEST, captionOpenFor, captionOpenOf, opensWithLead, swapQuoteLine } from './creative';
import { checkCaption } from './check';
import { defaultSettings } from './settings';

const Q = 'Little joys count. Hot tea counts. You count.';

describe('caption test: a lead line before the quote', () => {
  it('splits the two weeks of reels five and five, and only reels in the window', () => {
    const days: string[] = [];
    for (let d = CAPTION_TEST.from; d <= CAPTION_TEST.to; d = addDays(d, 1)) days.push(d);
    const reelDays = days.filter((d) => [1, 3, 5, 6, 0].includes(new Date(`${d}T00:00:00Z`).getUTCDay()));
    const opens = reelDays.map((d) => captionOpenFor(d, 'reel'));
    expect(opens.filter((o) => o === 'lead').length).toBe(5);
    expect(opens.filter((o) => o === 'quote').length).toBe(5);
    expect(captionOpenFor('2026-12-21', 'image')).toBeUndefined();
    expect(captionOpenFor('2026-12-20', 'reel')).toBeUndefined();
    expect(captionOpenFor('2027-01-04', 'reel')).toBeUndefined();
  });

  it('tells a lead line from the quote, and swaps the quote line wherever it sits', () => {
    const lead = `For everyone who had a long week ☕\n\n${Q}\n\nBody.`;
    expect(opensWithLead(lead, [Q])).toBe(true);
    expect(opensWithLead(`${Q}\n\nBody.`, [Q])).toBe(false);
    expect(captionOpenOf('2026-12-21', 'reel', lead, [Q])).toBe('lead');
    expect(captionOpenOf('2026-12-10', 'reel', lead, [Q])).toBeUndefined();
    expect(swapQuoteLine(lead, [Q, 'Other hook line here.'], 'Other hook line here.')).toBe('For everyone who had a long week ☕\n\nOther hook line here.\n\nBody.');
    expect(swapQuoteLine(`${Q}\n\nBody.`, [Q], 'New line.')).toBe('New line.\n\nBody.');
  });

  it('checks a lead line for 15 to 50 characters instead of 40 to 80', () => {
    const ctx = { morning: true, hashtagSet: [], hardDay: false, year: 2026 };
    const lead = checkCaption(`For the tired moms 🌸\n\n${Q}`, { ...ctx, lead: true }, defaultSettings).find((r) => r.id === 'first-line')!;
    expect(lead.status).toBe('pass');
    const plain = checkCaption(`For the tired moms 🌸\n\n${Q}`, ctx, defaultSettings).find((r) => r.id === 'first-line')!;
    expect(plain.status).toBe('warn');
  });
});
