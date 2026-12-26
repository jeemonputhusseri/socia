import { describe, expect, it } from 'vitest';
import { describesSymbols, forAi, needsRedo } from './drafts';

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

describe('answering the feeling, not the emoji', () => {
  it('sends back replies that describe the hearts or the sticker', () => {
    const r = needsRedo([
      d('1', 'Three yellow hearts to start the day, lovely'),
      d('2', 'That sticker made my morning'),
      d('3', 'Those 3 hearts say it all'),
      d('4', 'The hearts you sent are so bright'),
      d('5', 'Keep a soft heart today. It is your strength 🤍'),
    ]);
    expect([...r.keys()]).toEqual(['1', '2', '3', '4']);
    expect(r.get('1')).toMatch(/emoji or sticker/);
    expect(describesSymbols('Kind words can touch many hearts')).toBe(false);
  });

  it('shows the AI the mood of a wordless comment, with nothing to count', () => {
    expect(forAi('💛💛💛')).toBe('[no words, a warm reaction]');
    expect(forAi('❤️ 🙏🏽 🌸')).toBe('[no words, a warm reaction]');
    expect(forAi('[sent a GIF or sticker, no words]')).toBe('[no words, a warm reaction]');
    expect(forAi('💔😢')).toBe('[no words, a sad or deeply moved reaction]');
    expect(forAi('👎👎')).toContain('👎'); // unkind: left as it is
  });

  it('keeps the words, with one emoji for the tone', () => {
    expect(forAi('So true ❤️❤️❤️')).toBe('So true ❤️');
    expect(forAi('Needed this 🙏🏽🙏🏽 today')).toBe('Needed this 🙏🏽 today');
    expect(forAi('Good morning, 10 out of 10')).toBe('Good morning, 10 out of 10');
  });
});
