import { describe, expect, it } from 'vitest';
import { needsRedo } from './drafts';

const d = (id: string, reply: string) => ({ id, reply });

describe('needsRedo', () => {
  it('sends back replies that sound like a brand', () => {
    const r = needsRedo([d('1', 'Thank you for your kind words 🤍'), d('2', 'We appreciate you so much!'), d('3', 'Morning to you too ☕')]);
    expect([...r.keys()]).toEqual(['1', '2']);
    expect(r.get('1')).toMatch(/brand/);
  });

  it('sends back a reply that opens or ends like another in the batch', () => {
    const r = needsRedo([
      d('1', 'Sending you a calm morning 🌸'),
      d('2', 'Sending you so much light today'),
      d('3', 'Coffee first, then everything else'),
      d('4', 'Same here, everything else can wait. Coffee first, then everything else ☕'),
    ]);
    expect(r.get('2')).toMatch(/opens like/);
    expect(r.get('4')).toMatch(/ends like/);
    expect(r.has('1')).toBe(false);
    expect(r.has('3')).toBe(false);
  });

  it('checks against your recent replies too, ignoring emoji and case', () => {
    const r = needsRedo([d('1', 'sending you a calm morning ☀️'), d('2', 'Good morning ☀️')], ['Sending you a calm morning 🌸', 'Good morning!']);
    expect(r.get('1')).toMatch(/same as/);
    expect(r.get('2')).toMatch(/same as/);
  });

  it('lets short different replies and empty (spam) ones through', () => {
    expect(needsRedo([d('1', 'Same here 🤍'), d('2', '🤍🤍'), d('3', ''), d('4', 'Morning! Coffee in hand ☕')]).size).toBe(0);
  });
});
