import { describe, expect, it } from 'vitest';
import { itemId, legacyItems, listsFrom, newerItems, nextStamp, serverItems, syncItems, wholePushes, type Item, type ItemKind, type ItemServer, type ItemStore, type Lists, type RemoteItem } from './items';
import type { Idea } from './ideas';
import type { Todo } from './todos';

const idea = (id: string, updatedAt = '2026-12-05T01:00:00.000Z', more: Partial<Idea> = {}): Idea => ({ id, text: id, source: 'text', createdAt: '2026-12-05T01:00:00.000Z', updatedAt, ...more });

/** The server as 0006_items.sql has it: a row is kept only if newer, and each push has one server time. */
class Server implements ItemServer {
  rows = new Map<string, RemoteItem>();
  clock = Date.parse('2026-12-27T00:00:00Z');
  async push(rows: Omit<Item, 'dirty'>[]) {
    const at = new Date((this.clock += 1000)).toISOString();
    let kept = 0;
    for (const r of rows) {
      const have = this.rows.get(r.id);
      if (have && Date.parse(have.updated_at) >= Date.parse(r.updated_at)) continue;
      this.rows.set(r.id, { ...r, server_updated_at: at });
      kept++;
    }
    return kept;
  }
  async pull(after: string, limit: number) {
    return [...this.rows.values()]
      .filter((r) => r.server_updated_at > after)
      .sort((a, b) => a.server_updated_at.localeCompare(b.server_updated_at))
      .slice(0, limit);
  }
}

/** A device, with the same rules as itemStore.ts, in memory. */
class Device implements ItemStore {
  rows = new Map<string, Item>();
  cursor?: string;
  constructor(old: Lists = {}) {
    this.absorb(old);
  }
  absorb(l: Lists) {
    for (const i of newerItems(this.rows, legacyItems(l))) this.rows.set(i.id, i);
  }
  edit(kind: ItemKind, data: Item['data'] & { deletedAt?: string | null }, now?: number) {
    const id = itemId(kind, data.id);
    this.rows.set(id, { id, kind, data, updated_at: nextStamp(this.rows.get(id)?.updated_at, now), deleted_at: data.deletedAt || null, dirty: 1 });
  }
  all = async () => [...this.rows.values()];
  dirty = async () => [...this.rows.values()].filter((i) => i.dirty);
  sent = async (items: Item[]) => {
    for (const i of items) if (this.rows.get(i.id)?.updated_at === i.updated_at) this.rows.set(i.id, { ...i, dirty: 0 });
  };
  take = async (rows: RemoteItem[]) => {
    const news = newerItems(this.rows, rows).length;
    for (const i of serverItems(this.rows, rows)) this.rows.set(i.id, i);
    return news;
  };
  async sync(s: ItemServer) {
    this.cursor = (await syncItems(this, s, this.cursor)).cursor;
  }
  get lists() {
    return listsFrom([...this.rows.values()]);
  }
  ideas = () => this.lists.ideas.map((i) => i.id).sort();
  todo = (id: string) => this.lists.todos.find((t) => t.id === id);
}

const old: Lists = { ideas: [idea('a'), idea('b')], todos: [{ id: 'own-1', text: 'One' }, { id: 'own-2', text: 'Two' }], commentSkips: ['c1'] };

describe('two devices changing things at once', () => {
  async function pair() {
    const server = new Server();
    const phone = new Device(old);
    const laptop = new Device(old);
    await phone.sync(server);
    await laptop.sync(server);
    return { server, phone, laptop, both: async () => (await phone.sync(server), await laptop.sync(server), await phone.sync(server)) };
  }

  it('moves the same old lists on both devices without doubling anything', async () => {
    const { server, phone, laptop } = await pair();
    expect(server.rows.size).toBe(5);
    expect(laptop.ideas()).toEqual(['a', 'b']);
    expect(laptop.lists).toEqual(phone.lists);
  });

  it('keeps every change: an idea on each, a tick on one, a new job and a skip on the other', async () => {
    const { server, phone, laptop, both } = await pair();
    phone.edit('idea', idea('phone'));
    phone.edit('todo', { id: 'own-1', text: 'One', doneAt: '2026-12-27T09:00:00Z' } as Todo);
    laptop.edit('idea', idea('laptop'));
    laptop.edit('todo', { id: 'own-3', text: 'Three' } as Todo);
    laptop.edit('skip', { id: 'c2' });
    await both();
    for (const d of [phone, laptop]) {
      expect(d.ideas()).toEqual(['a', 'b', 'laptop', 'phone']);
      expect(d.todo('own-1')?.doneAt).toBeTruthy();
      expect(d.todo('own-2')?.doneAt).toBeFalsy();
      expect(d.todo('own-3')).toBeTruthy();
      expect(d.rows.has('skip:c2')).toBe(true);
      expect(await d.dirty()).toHaveLength(0);
    }
    expect(server.rows.size).toBe(9);
  });

  it('settles two edits of the same idea on the later one, on both', async () => {
    const { phone, laptop, both } = await pair();
    phone.edit('idea', idea('a', undefined, { text: 'first' }), Date.parse('2026-12-27T08:00:00Z'));
    laptop.edit('idea', idea('a', undefined, { text: 'second' }), Date.parse('2026-12-27T08:05:00Z'));
    await both();
    expect([phone, laptop].map((d) => d.lists.ideas.find((i) => i.id === 'a')?.text)).toEqual(['second', 'second']);
  });

  it('a removed idea stays removed, even when an older version of the app sends its old list again', async () => {
    const { phone, laptop, both } = await pair();
    phone.edit('idea', idea('b', undefined, { deletedAt: '2026-12-27T08:00:00.000Z' }));
    await both();
    laptop.absorb(old);
    await both();
    expect(phone.ideas()).toEqual(['a']);
    expect(laptop.ideas()).toEqual(['a']);
  });

  it('takes in what an older version added inside Settings', async () => {
    const { phone, laptop, both } = await pair();
    laptop.absorb({ ideas: [...old.ideas!, idea('new', '2026-12-28T01:00:00.000Z')], todos: [{ id: 'own-2', text: 'Two', doneAt: '2026-12-28T01:00:00.000Z' }] });
    await both();
    expect(phone.ideas()).toEqual(['a', 'b', 'new']);
    expect(phone.todo('own-2')?.doneAt).toBeTruthy();
  });

  it('a brand-new device brings back everything and overrules nothing', async () => {
    const { server, phone, both } = await pair();
    phone.edit('idea', idea('a', undefined, { usedAt: '2026-12-27T08:00:00.000Z' }));
    phone.edit('todo', { id: 'study-bio', text: 'Bio', doneAt: '2026-12-27T08:00:00Z' } as Todo);
    await both();
    const fresh = new Device({ ideas: [idea('a')] });
    await fresh.sync(server);
    await phone.sync(server);
    expect(fresh.lists).toEqual(phone.lists);
    expect(fresh.lists.ideas.find((i) => i.id === 'a')?.usedAt).toBeTruthy();
    expect(fresh.todo('study-bio')?.doneAt).toBeTruthy();
  });

  it('sends an edit made while the last one was on its way', async () => {
    const { server, phone, laptop } = await pair();
    phone.edit('idea', idea('a', undefined, { text: 'one' }));
    const push = server.push.bind(server);
    server.push = async (rows) => {
      const n = await push(rows);
      server.push = push;
      phone.edit('idea', idea('a', undefined, { text: 'two' }));
      return n;
    };
    await phone.sync(server);
    expect(await phone.dirty()).toHaveLength(1);
    await phone.sync(server);
    await laptop.sync(server);
    expect(laptop.lists.ideas.find((i) => i.id === 'a')?.text).toBe('two');
  });

  it('keeps edits for later when the server refuses (its table is not there yet)', async () => {
    const phone = new Device(old);
    const refuse: ItemServer = { push: async () => Promise.reject(new Error('no table')), pull: async () => [] };
    await expect(phone.sync(refuse)).rejects.toThrow('no table');
    const server = new Server();
    await phone.sync(server);
    expect(server.rows.size).toBe(5);
  });

  it('moves 1,300 items without skipping any at the page ends', async () => {
    const server = new Server();
    const phone = new Device({ ideas: Array.from({ length: 1300 }, (_, n) => idea(`i${n}`)) });
    const laptop = new Device();
    await phone.sync(server);
    await laptop.sync(server);
    expect(laptop.rows.size).toBe(1300);
  });
});

describe('the rules underneath', () => {
  it('an edit beats the version it was made on, even with a slow clock', () => {
    expect(nextStamp('2026-12-27T10:00:00.000Z', Date.parse('2026-12-27T09:00:00Z'))).toBe('2026-12-27T10:00:00.001Z');
  });
  it('leaves a push cut by the page end for the next page', () => {
    const r = (n: number) => ({ server_updated_at: `t${n}` });
    expect(wholePushes([r(1), r(1), r(2)], 3)).toHaveLength(2);
    expect(wholePushes([r(1), r(1), r(2)], 4)).toHaveLength(3);
  });
  it('shows ideas newest first, to-dos in the order added, and the built-in jobs without storing them', () => {
    const { ideas, todos } = listsFrom(legacyItems({ ideas: [idea('x', undefined, { createdAt: '2026-12-01T00:00:00Z' }), idea('y', undefined, { createdAt: '2026-12-02T00:00:00Z' })], todos: old.todos }));
    expect(ideas.map((i) => i.id)).toEqual(['y', 'x']);
    expect(todos.slice(0, 2).map((t) => t.id)).toEqual(['own-1', 'own-2']);
    expect(todos.some((t) => t.id === 'house-discovery')).toBe(true);
  });
});
