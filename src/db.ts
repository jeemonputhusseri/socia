import Dexie, { type Table } from 'dexie';
import type { CreateResponse } from './contracts';
import { defaultSettings, type Settings } from './settings';

export type PostStatus = 'empty' | 'idea' | 'ready' | 'posted';

export interface PostStats {
  views?: number | null;
  reach?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
  /** When Instagram's numbers were fetched. */
  at?: string | null;
}
export type StoryTier = 'minimum' | 'normal' | 'bonus';

export interface Post {
  id: string;
  date: string; // YYYY-MM-DD, IST
  time: string; // HH:MM
  format: 'reel' | 'story' | 'image';
  theme: string;
  status: PostStatus;
  idea?: string;
  firstLine?: string;
  caption?: string; // full caption incl. sign-off and hashtags
  ask?: 'send' | 'save' | 'other';
  hashtags?: string[];
  pkg?: CreateResponse;
  storyTier?: StoryTier;
  storyDone?: boolean;
  note?: string;
  /** Set once the morning pull finds this post on Instagram. */
  igId?: string;
  permalink?: string;
  stats?: PostStats;
  // shared sync columns (see the Life Orbit blueprint)
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SettingsRow {
  key: 'main';
  value: Settings;
  updated_at: string;
}

class SocialDB extends Dexie {
  posts!: Table<Post, string>;
  settings!: Table<SettingsRow, string>;

  constructor() {
    super('socia');
    this.version(1).stores({
      posts: 'id, date, status, updated_at',
      settings: 'key',
    });
    this.on('populate', (tx) => {
      const now = new Date().toISOString();
      tx.table('settings').add({ key: 'main', value: defaultSettings, updated_at: now });
      // The two posts already in ~/.claude/instagram/log.md
      tx.table('posts').bulkAdd(seedPosts(now));
    });
  }
}

export const db = new SocialDB();

export function newId(): string {
  return crypto.randomUUID();
}

export async function getSettings(): Promise<Settings> {
  const row = await db.settings.get('main');
  return { ...defaultSettings, ...(row?.value ?? {}) };
}

export async function saveSettings(value: Settings): Promise<void> {
  await db.settings.put({ key: 'main', value, updated_at: new Date().toISOString() });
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
  const base = { created_at: now, updated_at: now, deleted_at: null };
  return [
    {
      ...base,
      id: newId(),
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
      id: newId(),
      date: '2026-11-28',
      time: '07:00',
      format: 'reel',
      theme: 'Calm slow morning',
      status: 'ready',
      firstLine: "If it's out of your control, let it be out of your mind too.",
      ask: 'send',
      hashtags: ['#goodmorning', '#weekendvibes', '#riseandshine', '#morningcoffee', '#lifeisbeautiful'],
      note: 'Imported from log.md. Remake #1.',
    },
  ];
}
