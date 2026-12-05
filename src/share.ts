import { addIdea } from './ideas';
import { addImageIdea } from './components/IdeaBank';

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
  await addIdea({
    text: words || 'A link you saved (open it, then add a note on what you liked)',
    link,
    source: 'share',
  });
  return link && /instagram\.com/.test(link)
    ? 'Saved the link to your idea bank. Instagram doesn’t let apps read other posts, so share a screenshot to capture the words.'
    : 'Saved to your idea bank.';
}

/** True when this page was opened by Share → Socia. */
export function wasShared(): boolean {
  try {
    return new URL(window.location.href).searchParams.get('shared') === '1';
  } catch {
    return false;
  }
}
