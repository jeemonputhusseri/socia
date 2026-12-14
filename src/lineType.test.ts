import { describe, expect, it } from 'vitest';
import { lineTypeFor } from './creative';
import { buildRequest } from './brief';
import { defaultSettings } from './settings';
import { writingRules, CRAFT } from '../netlify/functions/create';
import { addDays } from './dates';

describe('life thoughts and morning wishes', () => {
  it('makes four days in seven a life thought and three a wish', () => {
    const week = Array.from({ length: 7 }, (_, i) => lineTypeFor(addDays('2026-12-14', i)));
    expect(week.filter((t) => t === 'thought')).toHaveLength(4);
    expect(week.filter((t) => t === 'wish')).toHaveLength(3);
  });

  it('lets the creator pick, keeps festivals a wish and stories without one', () => {
    const base = { format: 'reel' as const, settings: defaultSettings, posts: [], ask: 'send' as const };
    expect(buildRequest({ ...base, date: '2026-12-15', lineType: 'wish' }).lineType).toBe('wish');
    expect(buildRequest({ ...base, date: '2026-12-25', lineType: 'thought' }).lineType).toBe('wish');
    expect(buildRequest({ ...base, format: 'story', date: '2026-12-15' }).lineType).toBeUndefined();
  });

  it('tells the writer what each kind of first line is, and never a first-person scene', () => {
    const req = buildRequest({ format: 'reel', date: '2026-12-15', settings: defaultSettings, posts: [], ask: 'send', lineType: 'thought' });
    expect(writingRules(req).join('\n')).toMatch(/positive life thought.*any day/s);
    expect(writingRules({ ...req, lineType: 'wish' }).join('\n')).toMatch(/morning wish/);
    expect(CRAFT.join('\n')).toMatch(/quote, not a scene/);
  });
});
