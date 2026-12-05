/**
 * What a public web page shows in a link preview (its title, description and picture), fetched the
 * way any link preview is, under Socia's own name. Instagram and Facebook pages are never fetched:
 * Instagram doesn't allow apps to collect its content that way, so for those use a screenshot.
 * Only https links to public hosts; nothing is stored.
 */
export interface LinkPreview {
  title: string;
  description: string;
  /** The caption, pulled out of an Instagram description ("... on 1 December 2026: "caption""). */
  caption: string;
  image?: { mime: string; data: string };
}

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** Pure: an og: meta value from a page, decoded. */
export function metaContent(html: string, property: string): string {
  const tag = new RegExp(`<meta[^>]+(?:property|name)=["']${property}["'][^>]*>`, 'i').exec(html)?.[0];
  const content = tag && /content=["']([^"']*)["']/i.exec(tag)?.[1];
  return content ? decode(content).trim() : '';
}

/** Pure: the caption inside an Instagram og:description, or the description itself. */
export function captionFrom(description: string): string {
  const m = /:\s*["“]([\s\S]+?)["”]\s*\.?\s*$/.exec(description);
  return (m ? m[1] : description).trim();
}

/** Pure: Instagram, Facebook and Threads pages, which Socia must not read itself. */
export function isMetaSite(link: string): boolean {
  try {
    return /(^|\.)(instagram\.com|instagr\.am|facebook\.com|fb\.com|threads\.net)$/i.test(new URL(link).hostname);
  } catch {
    return false;
  }
}

/** Pure: only https links to named public hosts (no localhost, no bare IP addresses). */
export function allowedLink(link: string): URL | null {
  try {
    const u = new URL(link);
    if (u.protocol !== 'https:') return null;
    if (/^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname) || /^[\d.]+$/.test(u.hostname) || u.hostname.includes(':')) return null;
    return u;
  } catch {
    return null;
  }
}

export async function fetchPreview(link: string): Promise<LinkPreview | null> {
  const url = allowedLink(link);
  if (!url || isMetaSite(link)) return null;
  // Socia's own name, like any app showing a link preview.
  const headers = { 'user-agent': 'SociaLinkPreview/1.0 (+https://socia-jp.netlify.app/privacy.html)', accept: 'text/html' };
  let html = '';
  try {
    const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    html = (await res.text()).slice(0, 500_000);
  } catch {
    return null;
  }
  const title = metaContent(html, 'og:title');
  const description = metaContent(html, 'og:description');
  if (!title && !description) return null;

  let image: LinkPreview['image'];
  const imageUrl = metaContent(html, 'og:image');
  if (imageUrl && allowedLink(imageUrl)) {
    try {
      const img = await fetch(imageUrl, { headers: { 'user-agent': headers['user-agent'] }, signal: AbortSignal.timeout(6000) });
      const type = img.headers.get('content-type') ?? '';
      const bytes = new Uint8Array(await img.arrayBuffer());
      if (img.ok && /^image\/(jpeg|png|webp)/.test(type) && bytes.length < 1_500_000) {
        image = { mime: type.split(';')[0], data: Buffer.from(bytes).toString('base64') };
      }
    } catch {
      /* text only */
    }
  }
  return { title, description, caption: captionFrom(description), image };
}
