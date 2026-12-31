import { useState } from 'react';

/** Text you typed and did not save or send yet, kept on this device so leaving a screen never loses it. */
const PREFIX = 'socia.typed.';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readKept<T>(name: string, first: T, store: Store = localStorage): T {
  try {
    const found = store.getItem(PREFIX + name);
    return found == null ? first : (JSON.parse(found) as T);
  } catch {
    return first;
  }
}

/** Writes it, or clears it once it is back to what it started as (sent, saved or emptied). */
export function writeKept<T>(name: string, value: T, first: T, store: Store = localStorage): void {
  try {
    const text = JSON.stringify(value);
    if (text === JSON.stringify(first)) store.removeItem(PREFIX + name);
    else store.setItem(PREFIX + name, text);
  } catch {
    /* no room, or storage is off: it still works while the screen is open */
  }
}

/** Like useState, and what was typed is there again when the screen opens next, also after a reload. */
export function useKept<T>(name: string, first: T): [T, (next: T | ((now: T) => T)) => void] {
  const [start] = useState(first);
  const [value, setValue] = useState<T>(() => readKept(name, first));
  const set = (next: T | ((now: T) => T)) =>
    setValue((now) => {
      const out = typeof next === 'function' ? (next as (now: T) => T)(now) : next;
      writeKept(name, out, start);
      return out;
    });
  return [value, set];
}
