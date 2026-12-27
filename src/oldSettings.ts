import { db, OLDEST } from './db';
import { mergeIdeas, type Idea } from './ideas';
import { absorbLists } from './itemStore';
import { myIdeas } from './myIdeas';
import { viralThemeIdeas } from './viralBank';
import { famousQuoteIdeas, RETIRED_QUOTES, SEARCH_WORDS, TOP_ENGAGE_PAGES } from './quoteBank';
import { OLD_SCENE_KEYS, SCENE_BANK } from './scenes';
import {
  CAPTION_BODY,
  defaultSettings,
  FOLLOW_LINE,
  MORE_REMAKES,
  OLD_CAPTION_BODY,
  OLD_FOLLOW_LINES,
  OLD_PROMPT_COLOUR,
  OLD_PROMPT_LIGHT,
  OLD_PROMPT_TEXT_SPACE,
  ownSettings,
  PROMPT_COLOUR,
  PROMPT_LIGHT,
  PROMPT_TEXT_SPACE,
  withDefaults,
  type Settings,
} from './settings';

/**
 * The last one-time update. Until 27 Dec 2026 a device kept a full copy of the settings, so each new
 * default needed an update here (19 of them). Now only what you changed is saved (ownSettings) and
 * the rest comes from the app. To change a default, change it in settings.ts: nothing to add here.
 */
export const SETTINGS_VERSION = 20;

/** Pure: full settings saved before version 20, with the defaults of that day brought up to today's. Your own edits stay. */
export function bringUpToDate(s: Settings): Settings {
  const v = s.settingsVersion ?? 1;
  // Reminders saved before the story one existed don't mention it: that is not an edit.
  const next = { ...s, settingsVersion: SETTINGS_VERSION, notify: { ...defaultSettings.notify, ...s.notify } };
  if (v >= 19) return next;
  if (v < 2 && next.askMode === 'alternate') next.askMode = 'send';
  if (v < 5 && next.imageThursday.everyWeeks === 2) next.imageThursday = { ...next.imageThursday, everyWeeks: 1 };
  if (v < 6) {
    next.searchWords = [...new Set([...next.searchWords, ...SEARCH_WORDS])];
    next.engagePages = [...new Set([...TOP_ENGAGE_PAGES, ...(next.engagePages ?? [])])];
  }
  if (v < 12) {
    if ((next.sceneBank ?? []).every((x) => OLD_SCENE_KEYS.includes(x.key))) next.sceneBank = SCENE_BANK;
    const have = new Set((next.remakeBank ?? []).map((r) => r.line.trim().toLowerCase()));
    next.remakeBank = [...(next.remakeBank ?? []), ...MORE_REMAKES.filter((r) => !have.has(r.line.toLowerCase()))];
  }
  if (next.followLine && OLD_FOLLOW_LINES.includes(next.followLine.trim())) next.followLine = FOLLOW_LINE;
  next.promptTemplate = next.promptTemplate
    .replace('Soft golden sunlight {light detail}.', OLD_PROMPT_LIGHT)
    .replace(OLD_PROMPT_LIGHT, PROMPT_LIGHT)
    .replace(OLD_PROMPT_COLOUR, PROMPT_COLOUR)
    .replace(OLD_PROMPT_TEXT_SPACE, PROMPT_TEXT_SPACE);
  next.captionTemplate = next.captionTemplate.replace(OLD_CAPTION_BODY, CAPTION_BODY);
  // The old three-line sign-off becomes one line, only if it was never edited.
  if (next.signOff.length === 3 && next.signOff[2].startsWith('©') && next.signOff[1] === '@life.is.beautiful_._') next.signOff = [next.signOff[0]];
  return next;
}

/** Pure: the idea bank with the ready-made packs a device of this version doesn't have yet. */
export function withPacks(ideas: Idea[], v: number): Idea[] {
  if (v < 6) ideas = mergeIdeas(ideas, famousQuoteIdeas());
  if (v < 7) {
    const at = new Date().toISOString();
    // Dated just after the pack, not now, so a new device never overrules what another did with one since.
    const after = (iso: string) => new Date(Date.parse(iso) + 1).toISOString();
    ideas = ideas.map((i) => (RETIRED_QUOTES.includes(i.id) && !i.usedAt && !i.deletedAt ? { ...i, deletedAt: at, updatedAt: after(i.updatedAt) } : i));
  }
  if (v < 8) ideas = mergeIdeas(ideas, viralThemeIdeas());
  if (v < 10) ideas = mergeIdeas(ideas, myIdeas());
  return ideas;
}

/**
 * Runs the update on this device, once. The full copy as it was is kept beside it (key "before", also
 * in Export backup). The edit time stays, so this never counts as an edit: each device does its own.
 */
export async function updateOldSettings(settings: Settings): Promise<void> {
  const from = settings.settingsVersion ?? 1;
  if (from >= SETTINGS_VERSION) return;
  if (from < 10) await absorbLists({ ideas: withPacks(settings.ideas ?? [], from) });
  await db.transaction('rw', db.settings, async () => {
    const row = await db.settings.get('main');
    if ((row?.value.settingsVersion ?? 1) >= SETTINGS_VERSION) return;
    if (row && row.updated_at !== OLDEST && !(await db.settings.get('before'))) await db.settings.put({ ...row, key: 'before' });
    await db.settings.put({ key: 'main', value: ownSettings(bringUpToDate(withDefaults(row?.value))), updated_at: row?.updated_at ?? OLDEST });
  });
}
