// Handles notifications sent from the server, and what happens when you tap one.
// This file is loaded by the app's service worker (see `importScripts` in vite.config.ts).

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { title: 'My Journal', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'My Journal';
  const options = {
    body: data.body || '',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.tag || undefined,
    data: { url: data.url || '/home' },
  };

  // a notification must always be shown when a push arrives (required by phones)
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/home';

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) {
          try { await client.navigate(url); } catch (error) { /* stay on the current page */ }
        }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
