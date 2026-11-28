import { describe, expect, it } from 'vitest';
import { FORMULAS, scoreHook } from './hooks';

describe('scoreHook (tuned to a calm good-morning page)', () => {
  it("rates this page's real first lines OK or better (the plugin's original rated all of them WEAK)", () => {
    const real = [
      "If it's out of your control, let it be out of your mind too.",
      "Being sensitive isn't a flaw. It's how you notice the little things.",
      'Slow mornings are a quiet kind of luck.',
      'What is meant for you will find its way.',
      'Smile. The little things are waiting for you today.',
    ];
    for (const line of real) expect(scoreHook(line).verdict, line).not.toBe('WEAK');
  });

  it('still catches the things that waste the first second', () => {
    const bad = scoreHook("Hey guys, in this video I'll show you my morning routine #morning");
    expect(bad.verdict).toBe('WEAK');
    expect(bad.flags).toHaveLength(3);
    expect(scoreHook('So basically there is a thing about mornings that I want to talk about for a while today').verdict).toBe('WEAK');
  });

  it('names the weakest property', () => {
    const s = scoreHook('Slow mornings are a quiet kind of luck.');
    expect(s.weakest).toBe('Speaks to you');
    expect(s.checks.find((c) => c.name === 'Picture')!.detail).toContain('mornings');
  });

  it('matches filler openers as whole words only', () => {
    expect(scoreHook('Some mornings ask for less from you.').checks.find((c) => c.name === 'Opening')!.score).toBe(100);
    expect(scoreHook('There is a softer way to start your day.').checks.find((c) => c.name === 'Opening')!.score).toBe(40);
  });

  it('does not treat "Let" or "Today" as filler openers', () => {
    expect(scoreHook('Let today be gentle with you.').checks.find((c) => c.name === 'Opening')!.score).toBe(100);
    expect(scoreHook('Today is allowed to be slow for you.').checks.find((c) => c.name === 'Opening')!.score).toBe(100);
  });

  it("every formula's own example scores OK or better", () => {
    for (const f of FORMULAS) expect(scoreHook(f.example).verdict, f.name).not.toBe('WEAK');
  });
});
