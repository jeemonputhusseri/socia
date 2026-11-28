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
