import { useEffect, useRef, useState } from 'react';
import { apiFetch, canCallServer } from './api';

/** What comments in other languages say in English, kept on this device so each is asked for once. */
const KEY = 'socia.english.2'; // the first one could hold two meanings for one comment
const MOST = 300;

/** Words that show a comment is in English. None of them is a common word in the other languages readers write in. */
const ENGLISH = new Set(
  (
    'the and you your yours thank thanks this that these with beautiful happy good morning evening night love loved have has had wish wishing ' +
    'was were very much true needed need today day what from same too yes lovely nice great new year years it its is are be for of to my we our ' +
    'they not just like so when will can because every life know words happiest happier blessed blessings always everyone perfect perfectly'
  ).split(' '),
);
/** Words people write in any language: nothing to translate. */
const ANYWHERE = new Set('amen namaste wow ok okay haha hahaha bravo hallelujah halleluja'.split(' '));

/** Pure: whether a comment may be in another language. Leans to yes: the server leaves out English ones. */
export function maybeForeign(text: string): boolean {
  const words = text
    .toLowerCase()
    .replace(/https?:\S+|[@#][\p{L}\p{N}._]+/gu, ' ')
    .replace(/[’']\p{L}+/gu, ' ')
    .split(/[^\p{L}\p{M}]+/u)
    .filter((w) => w.length > 1 && !ANYWHERE.has(w));
  if (!words.length) return false;
  return words.filter((w) => ENGLISH.has(w)).length / words.length < 0.3;
}

/** Pure: one key for these exact words, so a changed reply is asked for again. */
export function replyKey(id: string, text: string): string {
  let h = 5381;
  for (const ch of text.trim()) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0;
  return `re-${id}-${h.toString(36)}`;
}

/** Pure: whether a reply needs its English shown. A reply to an English or wordless comment only when it has foreign letters. */
export function replyIsForeign(reply: string, toForeign: boolean): boolean {
  return maybeForeign(reply) && (toForeign || /[^\p{ASCII}\p{P}\p{S}\p{M}\p{Z}\p{Cf}]/u.test(reply));
}

export interface ToRead {
  key: string;
  text: string;
  /** The post it is on, so a greeting gets the right meaning. */
  post?: string;
}

type Known = Record<string, string>; // '' = it is in English already

function kept(): Known {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Known | null) ?? {};
  } catch {
    return {};
  }
}
function keep(known: Known): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(known).slice(-MOST))));
  } catch {
    /* it is asked for again next time */
  }
}

/** A value as it was a moment after its last change, so typing does not ask at every key. */
export function useSettled<T>(value: T, ms = 1200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/** The English for each comment that needs it, by its key. Fills in by itself; if it fails the comment stays as it was. */
export function useEnglish(items: ToRead[]): Known {
  const [known, setKnown] = useState<Known>(kept);
  const asked = useRef(new Set<string>());
  const wanted = items.filter((i) => known[i.key] === undefined && !asked.current.has(i.key) && maybeForeign(i.text)).slice(0, 30);
  const list = wanted.map((i) => i.key).join(' ');
  useEffect(() => {
    if (!wanted.length || !canCallServer() || wanted.every((i) => asked.current.has(i.key))) return;
    wanted.forEach((i) => asked.current.add(i.key)); // once per visit, also when it fails
    void (async () => {
      const res = await apiFetch('/api/comments', { method: 'POST', body: JSON.stringify({ action: 'english', items: wanted.map((i) => ({ id: i.key, text: i.text, post: i.post?.slice(0, 300) })) }) }).catch(() => null);
      const body = res?.ok ? ((await res.json().catch(() => null)) as { comments?: { id: string; english: string }[] } | null) : null;
      if (!body?.comments) return;
      const now: Known = { ...kept(), ...Object.fromEntries(wanted.map((i) => [i.key, ''])), ...Object.fromEntries(body.comments.map((c) => [c.id, c.english])) };
      keep(now);
      setKnown(now);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list]);
  return known;
}
