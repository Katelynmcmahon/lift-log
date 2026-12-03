// Service worker logic against a mocked caches/fetch/clients (no real browser needed).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const ASSETS = ['./', 'index.html', 'sync.js', 'firebase-bundle.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const files = tag => Object.fromEntries(ASSETS.map(a => [a, { body: tag + a, etag: tag + a }]));

function mk() {
  const store = {}, handlers = {}, msgs = [];
  let online = true, served = files('v1');
  const res = f => ({ ok: true, headers: { get: h => (h === 'etag' ? f.etag : null) }, clone: () => res(f), arrayBuffer: async () => Buffer.from(f.body) });
  const key = r => { const u = typeof r === 'string' ? r : new URL(r.url).pathname.split('/').pop(); return u || './'; };
  const cache = { put: async (k, r) => { store[k] = r; }, match: async r => store[key(r)] };
  const self = { addEventListener: (t, f) => (handlers[t] = f), skipWaiting: async () => {}, location: { origin: 'https://x.test' },
    clients: { claim: async () => {}, matchAll: async () => [{ postMessage: m => msgs.push(m) }] } };
  const ctx = { self, location: self.location, URL, Promise, Uint8Array, Buffer,
    caches: { open: async () => cache, keys: async () => [], delete: async () => {} },
    fetch: async a => { if (!online) throw new Error('offline'); const f = served[typeof a === 'string' ? a : key(a)]; return f ? res(f) : { ok: false, status: 404 }; } };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const nav = async () => {
    let wu, out;
    handlers.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x.test/lift-log/index.html' }, waitUntil: x => (wu = x), respondWith: x => (out = x) });
    const r = await out; await wu; return r;
  };
  return { handlers, store, msgs, nav, set: (o, f) => { online = o; if (f) served = f; } };
}
const install = async t => { let p; t.handlers.install({ waitUntil: x => (p = x) }); await p; };

test('install caches every asset', async () => {
  const t = mk(); await install(t);
  assert.deepEqual(Object.keys(t.store).sort(), [...ASSETS].sort());
});

test('offline launch is served from cache without errors or update messages', async () => {
  const t = mk(); await install(t); t.set(false);
  const r = await t.nav();
  assert.equal(r.headers.get('etag'), 'v1index.html');
  assert.equal(t.msgs.length, 0);
});

test('unchanged files: no message', async () => {
  const t = mk(); await install(t);
  await t.nav();
  assert.equal(t.msgs.length, 0);
});

test('changed file: whole set refreshed and pages told to reload', async () => {
  const t = mk(); await install(t);
  t.set(true, { ...files('v1'), 'index.html': { body: 'new', etag: 'new' } });
  await t.nav();
  assert.deepEqual(JSON.parse(JSON.stringify(t.msgs)), [{ type: 'updated' }]);
  assert.equal(t.store['index.html'].headers.get('etag'), 'new');
});

test('a failed refresh (one asset 404) leaves the cache untouched', async () => {
  const t = mk(); await install(t);
  const broken = files('v2'); delete broken['sync.js'];                                  // mock returns 404
  t.set(true, broken);
  await t.nav();
  assert.equal(t.msgs.length, 0);
  assert.equal(t.store['index.html'].headers.get('etag'), 'v1index.html');
});

test('every file the app loads is listed in ASSETS', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m => m[1]);
  for (const r of refs) assert.ok(ASSETS.includes(r), r + ' is not in sw.js ASSETS');
});
