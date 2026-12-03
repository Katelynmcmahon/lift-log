/* One-time bridge from the ORIGINAL (plain HTML) Lift Log service worker.
   Imported into the generated service worker (see vite.config.ts).
   If the old app's caches exist, this is the first React version on this device: take over immediately so the old
   page (which reloads itself when a new service worker takes control, but only when you're idle) moves to the new
   app without needing the app to be fully closed. Afterwards the old caches are deleted, so later updates use the
   normal "wait until you're idle" flow. */
const LEGACY_CACHES = ['lift-log-v3', 'lift-log-v4'];

self.addEventListener('install', event => {
  event.waitUntil(caches.keys().then(keys => {
    if (keys.some(k => LEGACY_CACHES.includes(k))) return self.skipWaiting();
  }));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => LEGACY_CACHES.includes(k)).map(k => caches.delete(k)))));
});
