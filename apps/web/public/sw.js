// Zahi Bazaar: shows notifications, and a plain page when there is no internet. It stores no shop pages, so nobody sees an old price.
const OFFLINE = '/offline.html';
self.addEventListener('install', (e) => { e.waitUntil(caches.open('zb-1').then((c) => c.addAll([OFFLINE, '/brand/icon-192.png']))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE))); });
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* empty message */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Zahi Bazaar', { body: m.body || '', icon: '/brand/icon-192.png', badge: '/brand/badge-96.png', tag: m.tag, renotify: !!m.tag, dir: 'auto',
    requireInteraction: !!m.urgent, vibrate: m.urgent ? [300, 120, 300, 120, 300] : [160], data: { url: m.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = new URL(e.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (all) => {
    for (const w of all) if ('navigate' in w) { try { await w.focus(); await w.navigate(url.href); return; } catch { /* try a new window */ } }
    await self.clients.openWindow(url.href);
  }));
});
