import { describe, expect, it } from 'vitest';
import { allowedLink, captionFrom, metaContent } from './linkPreview';

describe('reading a shared link', () => {
  it('pulls the caption out of an Instagram preview', () => {
    const html = '<meta property="og:description" content="1,204 likes, 33 comments - somepage on December 1, 2026: &quot;Some mornings ask for less.&quot;. " />';
    const d = metaContent(html, 'og:description');
    expect(d).toContain('Some mornings ask for less.');
    expect(captionFrom(d)).toBe('Some mornings ask for less.');
    expect(captionFrom('Just a plain description')).toBe('Just a plain description');
  });
  it('only fetches https links to public hosts', () => {
    expect(allowedLink('https://www.instagram.com/reel/abc/')).toBeTruthy();
    expect(allowedLink('http://www.instagram.com/reel/abc/')).toBeNull();
    expect(allowedLink('https://localhost/x')).toBeNull();
    expect(allowedLink('https://169.254.169.254/latest')).toBeNull();
    expect(allowedLink('not a link')).toBeNull();
  });
});

describe('Instagram pages are never read', () => {
  it('spots Instagram, Facebook and Threads links', async () => {
    const { isMetaSite, fetchPreview } = await import('./linkPreview');
    expect(isMetaSite('https://www.instagram.com/reel/abc/')).toBe(true);
    expect(isMetaSite('https://instagr.am/p/abc')).toBe(true);
    expect(isMetaSite('https://m.facebook.com/x')).toBe(true);
    expect(isMetaSite('https://www.threads.net/@x')).toBe(true);
    expect(isMetaSite('https://example.com/instagram.com')).toBe(false);
    expect(await fetchPreview('https://www.instagram.com/reel/abc/')).toBeNull();
  });
});
