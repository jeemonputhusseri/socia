import { addIdea } from './ideas';
import { addImageIdea, addLinkIdea } from './components/IdeaBank';

/**
 * Picks up something shared to Socia from another app (the service worker kept it), and turns it
 * into an idea. Returns a short message for the screen, or null when nothing was shared.
 */
export async function takeShared(): Promise<string | null> {
  if (!('caches' in window)) return null;
  const cache = await caches.open('socia-share');
  const metaRes = await cache.match('/shared/meta');
  if (!metaRes) return null;
  const meta = (await metaRes.json()) as { title?: string; text?: string; url?: string };
  const imageRes = await cache.match('/shared/image');
  await cache.delete('/shared/meta');
  await cache.delete('/shared/image');

  // Instagram shares a link inside the text ("Check out this reel… https://www.instagram.com/…").
  const all = [meta.title, meta.text, meta.url].filter(Boolean).join(' ').trim();
  const link = meta.url || all.match(/https?:\/\/\S+/)?.[0];
  const words = all.replace(link ?? '', '').replace(/\s+/g, ' ').trim();

  if (imageRes) {
    try {
      await addImageIdea(await imageRes.blob(), words, link);
      return 'Saved the image to your idea bank.';
    } catch (e) {
      return (e as Error).message;
    }
  }
  if (!all) return null;
  if (!link) {
    await addIdea({ text: words, source: 'share' });
    return 'Saved to your idea bank.';
  }
  const { read } = await addLinkIdea(link, words);
  return read
    ? 'Saved to your idea bank: Socia read the post’s caption and picture.'
    : 'Saved the link to your idea bank. Socia couldn’t read this one, so open it and tap Add note, or share a screenshot instead.';
}

/** True when this page was opened by Share → Socia. */
export function wasShared(): boolean {
  try {
    return new URL(window.location.href).searchParams.get('shared') === '1';
  } catch {
    return false;
  }
}
