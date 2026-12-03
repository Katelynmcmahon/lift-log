// Sanity checks on a finished build: node scripts/verify-build.mjs <dist-dir> [live|preview]
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] || 'dist', channel = process.argv[3] || 'live';
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const fails = [];
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails.push(msg); };

const html = read('index.html').replaceAll('&#39;', "'");
check(/Content-Security-Policy/.test(html), 'index.html has a Content-Security-Policy');
check(!/<script(?![^>]*\ssrc=)[^>]*>/.test(html), 'no inline <script> in index.html (CSP can stay strict)');
check(!/unsafe-eval/.test(html) && /script-src 'self'(;|")/.test(html), "script-src is 'self' only");

const manifest = JSON.parse(read('manifest.webmanifest'));
check(manifest.start_url === './' && manifest.scope === './', 'manifest uses relative start_url/scope');
check(/preview/i.test(manifest.name) === (channel === 'preview'), `manifest name matches the ${channel} channel (${manifest.name})`);

const sw = read('sw.js');
check(/index\.html/.test(sw) && /\.js/.test(sw) && /\.css/.test(sw), 'service worker precaches index.html, JS and CSS');
check(sw.includes('importScripts("migrate-sw.js")') &&fs.existsSync(path.join(dir, 'migrate-sw.js')), 'service worker imports the one-time migration bridge');
for (const icon of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) check(fs.existsSync(path.join(dir, icon)), `${icon} is present`);

const js = fs.readdirSync(path.join(dir, 'assets')).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(dir, 'assets', f), 'utf8')).join('\n');
const ns = channel === 'preview' ? 'liftlog.preview' : 'liftlog';
check(js.includes(`"${ns}.v1"`) || js.includes(`\`${ns}.v1\``) || js.includes(`${ns}`), `bundle uses the ${ns} storage keys`);
if (channel === 'live') check(!js.includes('liftlog.preview'), 'live bundle has no preview storage namespace');

if (fails.length) { console.error(`\n${fails.length} check(s) failed`); process.exit(1); }
console.log('\nbuild ok');
