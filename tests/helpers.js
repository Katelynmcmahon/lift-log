// Shared test helpers: boot index.html in jsdom without the external scripts (firebase bundle / sync.js).
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script src=[^>]*><\/script>/g, '');

function boot(data, opts = {}) {
  const confirms = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', url: 'https://x.test/',
    beforeParse(w) {
      if (data) w.localStorage.setItem('liftlog.v1', JSON.stringify(data));
      w.confirm = m => { confirms.push(m); return opts.confirm !== false; };
      w.alert = () => {};
      w.scrollTo = () => {};
    }
  });
  const w = dom.window;
  // top-level let/const in index.html are not window properties: reach them through eval
  const E = s => { const r = w.eval(s); return r && typeof r === 'object' ? JSON.parse(JSON.stringify(r)) : r; };   // plain clone: avoids cross-realm deepEqual failures
  return { w, E, raw: s => w.eval(s), app: () => w.document.getElementById('app'), confirms };
}
const crashed = t => /Something went wrong/.test(t.app().innerHTML);
module.exports = { boot, crashed, root };
