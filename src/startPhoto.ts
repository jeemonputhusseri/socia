/** A photo you added in Create waits on this phone until the post's pictures are made. Nothing is uploaded. */
const CACHE = 'socia-photos';
const KEEP = 5;
const urlOf = (id: string) => `/photo/${encodeURIComponent(id)}`;

/** Keeps it for that post, or lets it go (null). */
export async function keepPhoto(id: string, file: File | null): Promise<void> {
  try {
    const cache = await caches.open(CACHE);
    await cache.delete(urlOf(id));
    if (!file) return;
    await cache.put(urlOf(id), new Response(file, { headers: { 'content-type': file.type || 'image/jpeg', 'x-name': encodeURIComponent(file.name) } }));
    // They come back in the order they were added: the oldest go first.
    for (const old of (await cache.keys()).slice(0, -KEEP)) await cache.delete(old);
  } catch {
    /* no room: you can pick it again when you make the picture */
  }
}

export async function keptPhoto(id: string): Promise<File | null> {
  try {
    const found = await (await caches.open(CACHE)).match(urlOf(id));
    if (!found) return null;
    return new File([await found.blob()], decodeURIComponent(found.headers.get('x-name') ?? 'photo.jpg'), { type: found.headers.get('content-type') ?? 'image/jpeg' });
  } catch {
    return null;
  }
}
