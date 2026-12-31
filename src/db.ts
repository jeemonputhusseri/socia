import Dexie, { type Table } from 'dexie';
import type { CreateResponse } from './contracts';
import { legacyItems, listsFrom, type Item } from './items';
import { defaultSettings, ownSettings, withDefaults, withoutShareAsks, type Settings } from './settings';

export type PostStatus = 'empty' | 'idea' | 'ready' | 'posted';

export interface PostStats {
  views?: number | null;
  reach?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
  /** Reels: average watch time, milliseconds. */
  watchMs?: number | null;
  /** People who followed from this post. */
  follows?: number | null;
  /** When Instagram's numbers were fetched. */
  at?: string | null;
}
export type StoryTier = 'minimum' | 'normal' | 'bonus';

export interface Post {
  id: string;
  date: string; // YYYY-MM-DD, IST
  time: string; // HH:MM
  format: 'reel' | 'image' | 'carousel' | 'story';
  theme: string;
  status: PostStatus;
  idea?: string;
  firstLine?: string;
  /** The words on the posted picture or video cover, read by Gemini ('' when it has none). */
  screenText?: string;
  caption?: string; // full caption incl. sign-off and hashtags
  /** The caption as it is on Instagram (edits made there included), from the pull. */
  postedCaption?: string;
  /** The status before the pull marked it posted, so a wrong link can be undone exactly. */
  prePostStatus?: PostStatus;
  ask?: 'send' | 'save' | 'other';
  hashtags?: string[];
  pkg?: CreateResponse;
  /** The words on the video or picture when it was made (made.ts). Other words since: it has to be made again. */
  made?: string;
  storyTier?: StoryTier;
  storyDone?: boolean;
  note?: string;
  /** Set once the morning pull finds this post on Instagram. */
  igId?: string;
  permalink?: string;
  stats?: PostStats;
  /** The caption test (creative.ts CAPTION_TEST): did the caption open with the quote or a lead line? */
  captionOpen?: 'quote' | 'lead';
  /** The past winner this post remakes (a remake-bank line), if any. */
  remakeOf?: string;
  // shared sync columns (see the Life Orbit blueprint)
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SettingsRow {
  /** "before" is the full copy from before 27 Dec 2026, kept to be safe (oldSettings.ts). */
  key: 'main' | 'before';
  /** Only what differs from the app's own settings. */
  value: Partial<Settings>;
  updated_at: string;
}

class SocialDB extends Dexie {
  posts!: Table<Post, string>;
  settings!: Table<SettingsRow, string>;
  /** Ideas, to-dos and skipped comments, one row each (items.ts). */
  items!: Table<Item, string>;

  constructor() {
    super('socia');
    this.version(1).stores({
      posts: 'id, date, status, updated_at',
      settings: 'key',
    });
    // v2, for sync: seed rows get fixed ids so two devices don't each add their own copy, and
    // untouched defaults are stamped "oldest" so a new device's defaults never beat real edits.
    this.version(2)
      .stores({ posts: 'id, date, status, updated_at', settings: 'key' })
      .upgrade(async (tx) => {
        const posts = tx.table<Post, string>('posts');
        const seeds = await posts.filter((p) => !!p.note?.startsWith('Imported from log.md') && !p.id.startsWith('seed-')).toArray();
        for (const p of seeds) {
          await posts.delete(p.id);
          await posts.put({ ...p, id: seedId(p.date) });
        }
        const settings = tx.table<SettingsRow, string>('settings');
        const row = await settings.get('main');
        if (row && JSON.stringify(row.value) === JSON.stringify(defaultSettings)) await settings.put({ ...row, updated_at: OLDEST });
      });
    // v3: posts remember which remake-bank line they remake; log.md's "Remake #N" notes are linked.
    this.version(3)
      .stores({ posts: 'id, date, status, updated_at', settings: 'key' })
      .upgrade(async (tx) => {
        const posts = tx.table<Post, string>('posts');
        for (const p of await posts.filter((x) => !x.remakeOf && /Remake #\d/.test(x.note ?? '')).toArray()) {
          const n = Number(/Remake #(\d)/.exec(p.note!)![1]);
          const line = defaultSettings.remakeBank[n - 1]?.line;
          if (line) await posts.put({ ...p, remakeOf: line });
        }
      });
    // v4: ideas, to-dos and skipped comments get a row each. The lists in Settings stay as they were.
    this.version(4)
      .stores({ posts: 'id, date, status, updated_at', settings: 'key', items: 'id, kind, dirty' })
      .upgrade(async (tx) => {
        const row = await tx.table<SettingsRow, string>('settings').get('main');
        if (row) await tx.table<Item, string>('items').bulkPut(legacyItems(row.value));
      });
    this.on('populate', (tx) => {
      tx.table('settings').add({ key: 'main', value: {}, updated_at: OLDEST });
      // The two posts already in ~/.claude/instagram/log.md
      tx.table('posts').bulkAdd(seedPosts(new Date().toISOString()));
    });
  }
}

/** Older than any real edit, so synced data always wins over first-run defaults. */
export const OLDEST = '1970-01-01T00:00:00.000Z';
const seedId = (date: string) => `seed-${date}`;

export const db = new SocialDB();

export function newId(): string {
  return crypto.randomUUID();
}

/** The settings, with the ideas and to-dos from their own rows (to change those, see itemStore.ts). */
export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('main');
  const items = await db.items.where('kind').anyOf('idea', 'todo').toArray();
  return withoutShareAsks({ ...withDefaults(row?.value), ...listsFrom(items) });
}

/** Saves what you changed: a setting equal to the app's own is left out. The old lists stay as stored, never written. */
export async function saveSettings(value: Settings): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const row = await db.settings.get('main');
    const { ideas, todos, commentSkips } = row?.value ?? {};
    await db.settings.put({ key: 'main', value: ownSettings({ ...value, ideas, todos, commentSkips }), updated_at: new Date().toISOString() });
  });
}

export async function upsertPost(post: Omit<Post, 'created_at' | 'updated_at' | 'deleted_at'> & Partial<Post>): Promise<void> {
  const now = new Date().toISOString();
  const existing = await db.posts.get(post.id);
  await db.posts.put({
    deleted_at: null,
    ...existing,
    ...post,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  } as Post);
}

function seedPosts(now: string): Post[] {
  const base = { created_at: now, updated_at: OLDEST, deleted_at: null };
  return [
    {
      ...base,
      id: seedId('2026-11-27'),
      date: '2026-11-27',
      time: '19:30',
      format: 'reel',
      theme: 'Reframe a weakness (evening test)',
      status: 'posted',
      firstLine: "Being sensitive isn't a flaw. It's how you notice the little things.",
      ask: 'send',
      hashtags: ['#highlysensitive', '#gentlereminders', '#softthoughts', '#calmcontent', '#lifeisbeautiful'],
      note: 'Imported from log.md. Evening-slot test.',
    },
    {
      ...base,
      id: seedId('2026-11-28'),
      date: '2026-11-28',
      time: '07:00',
      format: 'reel',
      theme: 'Calm slow morning',
      status: 'ready',
      firstLine: "If it's out of your control, let it be out of your mind too.",
      ask: 'send',
      hashtags: ['#goodmorning', '#weekendvibes', '#riseandshine', '#morningcoffee', '#lifeisbeautiful'],
      note: 'Imported from log.md. Remake #1.',
      remakeOf: defaultSettings.remakeBank[0].line,
    },
  ];
}
