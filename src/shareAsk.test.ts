import { describe, expect, it } from 'vitest';
import { defaultSettings, isAskLine, withoutShareAsks } from './settings';
import { askLine } from './brief';

describe('no "send this" asks', () => {
  it('replaces saved "Send this to…" lines with the soft dedications', () => {
    const old = {
      ...defaultSettings,
      asks: { ...defaultSettings.asks, send: 'Send this to someone you want to say good morning to 🤍' },
      askVariants: { ...defaultSettings.askVariants!, send: ['Send this to someone 🤍', 'Share this with a friend ☀️', 'For my sister, always 🤍'] },
    };
    const out = withoutShareAsks(old);
    expect(out.asks.send).toBe(defaultSettings.asks.send);
    expect(out.askVariants!.send).toEqual(['For my sister, always 🤍']);
    expect(withoutShareAsks(defaultSettings)).toBe(defaultSettings);
  });

  it('never writes a share instruction, and still knows the closing line', () => {
    for (let d = 1; d <= 14; d++) {
      const line = askLine(defaultSettings, 'send', `2026-12-${String(d).padStart(2, '0')}`);
      expect(line).not.toMatch(/send this|share this|tag /i);
      expect(isAskLine(line, defaultSettings)).toBe(true);
    }
    expect(isAskLine('A warm cup and for once, nowhere to be.', defaultSettings)).toBe(false);
  });
});
