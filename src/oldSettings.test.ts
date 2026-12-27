import { describe, expect, it } from 'vitest';
import { bringUpToDate, SETTINGS_VERSION, withPacks } from './oldSettings';
import { OLD_SCENE_KEYS } from './scenes';
import { changedNames, defaultSettings, MORE_REMAKES, OLD_CAPTION_BODY, OLD_FOLLOW_LINES, CAPTION_BODY, ownSettings, PROMPT_TEXT_SPACE, THIRD_PROMPT_TEXT_SPACE, withDefaults, type Settings } from './settings';

/** The settings a device saved in full in November 2026, never edited. */
const november: Settings = {
  ...defaultSettings,
  captionTemplate: defaultSettings.captionTemplate.replace(CAPTION_BODY, OLD_CAPTION_BODY),
  signOff: ['Find beauty in the little things 🌸', '@life.is.beautiful_._', '© Someone | life.is.beautiful_._ {year}'],
  followLine: OLD_FOLLOW_LINES[0],
  imageThursday: { ...defaultSettings.imageThursday, everyWeeks: 2 },
  searchWords: ['calm', 'peace', 'joy'],
  engagePages: undefined,
  askMode: 'alternate',
  notify: { today: true, tomorrow: true, sunday: true, comments: true } as Settings['notify'],
  remakeBank: defaultSettings.remakeBank.slice(0, -MORE_REMAKES.length),
  sceneBank: OLD_SCENE_KEYS.map((key) => ({ key, scene: `old ${key}` })),
};
const settle = (s: Partial<Settings>) => ownSettings(bringUpToDate(withDefaults(s)));

describe('saving only what you changed', () => {
  it('saves nothing when nothing was changed, and gives back the full settings', () => {
    expect(ownSettings(defaultSettings)).toEqual({});
    expect(withDefaults({})).toEqual(defaultSettings);
    expect(withDefaults(undefined)).toEqual(defaultSettings);
    expect(changedNames(defaultSettings)).toEqual([]);
  });

  it('corrects the room for the text in a video prompt saved before, and keeps the rest of it', () => {
    const before = defaultSettings.promptTemplate.replace(PROMPT_TEXT_SPACE, THIRD_PROMPT_TEXT_SPACE);
    expect(before).not.toBe(defaultSettings.promptTemplate);
    expect(ownSettings(withDefaults({ promptTemplate: before }))).toEqual({});
    expect(withDefaults({ promptTemplate: `Mine. ${THIRD_PROMPT_TEXT_SPACE} End.` }).promptTemplate).toBe(`Mine. ${PROMPT_TEXT_SPACE} End.`);
  });

  it('keeps an edit whole, and lets go of it when it is put back', () => {
    const slots = defaultSettings.slots.map((s) => (s.weekday === 1 ? { ...s, theme: 'Mine' } : s));
    const own = ownSettings({ ...defaultSettings, slots, voice: 'My voice' });
    expect(own).toEqual({ slots, voice: 'My voice' });
    expect(withDefaults(own)).toEqual({ ...defaultSettings, slots, voice: 'My voice' });
    expect(changedNames(withDefaults(own))).toEqual(['voice', 'posting days and themes']);
    expect(ownSettings({ ...withDefaults(own), voice: defaultSettings.voice })).toEqual({ slots });
  });

  it('keeps "none" as a choice: an empty follow line, no scenes, no pages', () => {
    const none = { followLine: '', sceneBank: [], engagePages: [] };
    expect(ownSettings({ ...defaultSettings, ...none })).toEqual(none);
    expect(withDefaults(none)).toMatchObject(none);
  });

  it('does not mind the order the server gives the keys in', () => {
    const { time, firstDate, everyWeeks } = defaultSettings.imageThursday;
    expect(ownSettings({ imageThursday: { everyWeeks, firstDate, time } })).toEqual({});
  });

  it('is read the same way by the server and by older versions of the app', () => {
    const own = ownSettings({ ...defaultSettings, notify: { ...defaultSettings.notify, story: false }, hashtagSets: { ...defaultSettings.hashtagSets, mon: ['#a'] } });
    const read = { ...defaultSettings, ...own };
    expect(read.notify).toEqual({ ...defaultSettings.notify, story: false });
    expect(read.hashtagSets.wed).toEqual(defaultSettings.hashtagSets.wed);
  });
});

describe('the last one-time update', () => {
  it('finds no edits in settings nobody edited, however old', () => {
    expect(settle(november)).toEqual({ settingsVersion: SETTINGS_VERSION });
    expect(settle({ ...defaultSettings, settingsVersion: 19 })).toEqual({ settingsVersion: SETTINGS_VERSION });
    expect(settle({})).toEqual({ settingsVersion: SETTINGS_VERSION });
  });

  it('keeps every edit, and choices that look like an old default but were made since', () => {
    const mine = { voice: 'Mine', signOff: ['Bye'], askMode: 'alternate' as const, imageThursday: { ...defaultSettings.imageThursday, everyWeeks: 2 }, lastReview: '2026-12-13', onboarded: true, profileSetup: { pinned: true, highlight: false } };
    expect(settle({ ...defaultSettings, ...mine, settingsVersion: 19 })).toEqual({ ...mine, settingsVersion: SETTINGS_VERSION });
  });

  it('keeps an edited video prompt, with only the old pieces replaced', () => {
    const s = settle({ ...november, promptTemplate: 'Mine. Soft golden sunlight {light detail}. End.' });
    expect(s.promptTemplate).toBe('Mine. Morning light: {light and colour for this post}. End.');
  });

  it('keeps the old lists of ideas and to-dos where they were', () => {
    const lists = { ideas: [{ id: 'a', text: 'a', source: 'text' as const, createdAt: 'x', updatedAt: 'x' }], todos: [{ id: 't', text: 't' }], commentSkips: ['1'] };
    expect(settle({ ...defaultSettings, ...lists, settingsVersion: 19 })).toEqual({ ...lists, settingsVersion: SETTINGS_VERSION });
  });

  it('gives a new device all the ready-made ideas, and an up-to-date one none', () => {
    expect(withPacks([], 1).length).toBeGreaterThan(200);
    expect(withPacks([], 19)).toEqual([]);
  });
});
