import type { Post } from './db';
import type { ReelDraft } from './reelDraft';
import { readKept, writeKept } from './kept';

/**
 * Which videos and pictures are made, so Plan knows that only posting is left. A post carries it along to your
 * other devices (Post.made); a reel draft is noted on this phone. It goes by the words on them: change those, and it has to be made again.
 */
const NAME = 'made';
const MOST = 60;
type Made = [id: string, words: string][];

/** Short, and different for different words. */
function short(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}.${h.toString(36)}`;
}

export function madeKey(of: Pick<Post, 'id' | 'pkg'> | ReelDraft): [string, string] {
  if ('parts' in of) return [`reel:${of.id}`, short(JSON.stringify([of.parts, of.ink, of.melt, of.mark, of.soundOn && of.sound, ...(of.markEach ? ['each'] : [])]))];
  const { pkg } = of;
  const words = pkg?.kind === 'reel' ? [pkg.cards.map((c) => c.text), pkg.greeting] : pkg?.kind === 'image' ? [pkg.textOnImage] : pkg?.kind === 'carousel' ? pkg.slides.map((s) => s.text) : [];
  return [of.id, short(JSON.stringify(words))];
}

export function markMade(of: Parameters<typeof madeKey>[0]): void {
  const key = madeKey(of);
  writeKept<Made>(NAME, [key, ...readKept<Made>(NAME, []).filter(([id]) => id !== key[0])].slice(0, MOST), []);
}

/** Reads the list once; the answer is a check for one post or draft. */
export function madeOnes(): (of: Pick<Post, 'id' | 'pkg' | 'made'> | ReelDraft) => boolean {
  const all = new Map(readKept<Made>(NAME, []));
  return (of) => {
    const [id, words] = madeKey(of);
    return all.get(id) === words || ('made' in of && of.made === words);
  };
}
