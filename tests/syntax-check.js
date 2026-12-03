// node --check on the app's inline script and the other JS files.
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const tmp = path.join(os.tmpdir(), 'liftlog-inline.js');
fs.writeFileSync(tmp, html.match(/<script>([\s\S]*?)<\/script>/)[1]);
for (const f of [tmp, path.join(root, 'sync.js'), path.join(root, 'sw.js')]) execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
console.log('syntax ok');
