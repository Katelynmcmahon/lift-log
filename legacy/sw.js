const CACHE = 'lift-log-v4';
const ASSETS = ['./', 'index.html', 'sync.js', 'firebase-bundle.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

// Fetch every asset fresh (bypassing the browser's HTTP cache; cheap 304s when unchanged).
// All-or-nothing, so the cache never holds a mix of old and new files.
async function fetchAll() {
  const res = await Promise.all(ASSETS.map(a => fetch(a, { cache: 'no-cache' })));
  if (!res.every(r => r.ok)) throw new Error('bad response');
  return res;
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const res = await fetchAll();
    const cache = await caches.open(CACHE);
    await Promise.all(res.map((r, i) => cache.put(ASSETS[i], r)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function same(a, b) {
  if (!a) return false;
  const ea = a.headers.get('etag'), eb = b.headers.get('etag');
  if (ea && eb) return ea === eb;
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  if (x.byteLength !== y.byteLength) return false;
  const u = new Uint8Array(x), v = new Uint8Array(y);
  for (let i = 0; i < u.length; i++) if (u[i] !== v[i]) return false;
  return true;
}

// Background update check: if anything changed, store the new set and tell open pages to reload.
async function revalidate() {
  try {
    const cache = await caches.open(CACHE);
    const res = await fetchAll();
    let changed = false;
    for (let i = 0; i < ASSETS.length; i++) {
      const old = await cache.match(ASSETS[i]);
      if (!(await same(old && old.clone(), res[i].clone()))) { changed = true; break; }
    }
    if (!changed) return;
    await Promise.all(res.map((r, i) => cache.put(ASSETS[i], r)));
    for (const c of await self.clients.matchAll()) c.postMessage({ type: 'updated' });
  } catch (err) { /* offline or flaky: keep using the cached copy */ }
}

// Cache-first: the app opens instantly from the saved copy (works offline / on bad signal).
// Each page load also checks for a new version in the background.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') e.waitUntil(revalidate());
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    return hit || fetch(req);
  })());
});
