import { db } from './db';
import { itemId, legacyItems, newerItems, nextStamp, serverItems, type Item, type ItemKind, type ItemStore, type Lists } from './items';

/** Saves and reads the items (items.ts) on this device. */

const mapOf = (items: (Item | undefined)[]) => new Map(items.filter((i): i is Item => !!i).map((i) => [i.id, i]));

/** Changes one item, from its latest saved version. Give null to leave it as it is. */
export async function editItem<T extends Item['data'] & { deletedAt?: string | null }>(kind: ItemKind, id: string, fn: (prev: T | undefined) => T | null): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    const prev = await db.items.get(itemId(kind, id));
    const data = fn(prev?.data as T | undefined);
    if (!data) return;
    await db.items.put({ id: itemId(kind, id), kind, data, updated_at: nextStamp(prev?.updated_at), deleted_at: data.deletedAt || null, dirty: 1 });
  });
}

/** Takes in lists from Settings (an older version of the app, or a ready-made pack): only what is new or newer. */
export async function absorbLists(lists: Lists): Promise<void> {
  const incoming = legacyItems(lists);
  if (!incoming.length) return;
  await db.transaction('rw', db.items, async () => {
    const take = newerItems(mapOf(await db.items.bulkGet(incoming.map((i) => i.id))), incoming);
    if (take.length) await db.items.bulkPut(take);
  });
}

export const deviceItems: ItemStore = {
  all: () => db.items.toArray(),
  dirty: () => db.items.where('dirty').equals(1).toArray(),
  sent: (items) =>
    db.transaction('rw', db.items, async () => {
      const now = mapOf(await db.items.bulkGet(items.map((i) => i.id)));
      const same = items.filter((i) => now.get(i.id)?.updated_at === i.updated_at);
      await db.items.bulkPut(same.map((i) => ({ ...i, dirty: 0 as const })));
    }),
  take: (rows) =>
    db.transaction('rw', db.items, async () => {
      const have = mapOf(await db.items.bulkGet(rows.map((r) => r.id)));
      await db.items.bulkPut(serverItems(have, rows));
      return newerItems(have, rows).length;
    }),
};
