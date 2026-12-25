/**
 * Nur noch zum Abmelden – der Service Worker ist sw-app.js. Diese Datei meldete WMap bis 3.2.0 in Browsern an, die keinen
 * Service Worker als Modul können (Firefox vor 147). Dort fragt der Browser weiter nach ihr und bekäme ohne sie nie
 * wieder ein Update. So räumt sie die gespeicherte Fassung weg und meldet sich ab; danach kommt WMap dort immer aus
 * dem Netz. Gespeicherte Touren, Lesezeichen und Einstellungen liegen woanders und bleiben.
 */
self.addEventListener('message', (e) => { if (e.data?.type === 'skip-waiting') self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('wmap-app-') || k === 'wmap-state') await caches.delete(k);
  await self.clients.claim();
  await self.registration.unregister();
})()));
