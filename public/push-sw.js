/* Socia push handler, loaded into the app's service worker (see vite.config.ts importScripts). */

self.addEventListener('push', (event) => {
  let msg = { title: 'Socia', body: '' };
  try {
    msg = event.data ? event.data.json() : msg;
  } catch {
    msg = { title: 'Socia', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(msg.title || 'Socia', {
      body: msg.body || '',
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      tag: msg.tag || undefined,
      renotify: !!msg.tag,
      data: { url: msg.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  event.waitUntil(
    (async () => {
      // An Instagram link opens Instagram; anything else opens (or focuses) Socia on that tab.
      if (target.origin !== self.location.origin) return self.clients.openWindow(target.href);
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const app = open.find((c) => new URL(c.url).origin === self.location.origin);
      if (app) {
        await app.focus();
        return app.navigate(target.href).catch(() => undefined);
      }
      return self.clients.openWindow(target.href);
    })(),
  );
});

/* Share → Socia: keep what was shared, then open Create, which turns it into an idea. */
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/share-target') return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const cache = await caches.open('socia-share');
        const meta = { title: form.get('title') || '', text: form.get('text') || '', url: form.get('url') || '', at: Date.now() };
        await cache.put('/shared/meta', new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }));
        const file = form.get('image');
        if (file && typeof file === 'object' && file.size) await cache.put('/shared/image', new Response(file, { headers: { 'content-type': file.type || 'image/jpeg' } }));
        else await cache.delete('/shared/image');
      } catch (e) {
        /* nothing kept; Create still opens */
      }
      return Response.redirect('/?tab=create&shared=1', 303);
    })(),
  );
});
