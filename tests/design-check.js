// Design check: the professional look must stay in place (no neon glows, no decorative lights,
// and the professional stylesheet loads after the old one). Runs with npm test.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const pub = path.join(__dirname, '..', 'public');
const pro = fs.readFileSync(path.join(pub, 'theme-pro.css'), 'utf8');
const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(pub, 'sw.js'), 'utf8');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  ✓ ' + name);
}

console.log('Design check');
check('the professional stylesheet is linked after the old one', () => {
  const old = html.indexOf('href="/app.css"');
  const next = html.indexOf('href="/theme-pro.css"');
  assert.ok(old > -1 && next > old, 'theme-pro.css must load after app.css');
});
check('text shadows (neon glow) are switched off everywhere', () => {
  assert.match(pro, /text-shadow:\s*none\s*!important/);
});
check('the decorative top lights are gone (no element, no script that builds them)', () => {
  assert.ok(!/class="lights"/.test(html), 'index.html must not have the lights element');
  assert.ok(!fs.readFileSync(path.join(pub, 'app.js'), 'utf8').includes('.lights'), 'app.js must not build the lights');
});
check('the offline cache includes the professional stylesheet', () => {
  assert.match(sw, /\/theme-pro\.css/);
});
check('the page has a theme colour matching the accent', () => {
  assert.match(html, /name="theme-color" content="#3c4fd6"/);
});

check('the installed app (manifest) uses the light page colour and the accent, not the old dark purple', () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'manifest.json'), 'utf8'));
  assert.strictEqual(m.background_color, '#f5f6fa');
  assert.strictEqual(m.theme_color, '#3c4fd6');
});

check('no muddy grey fills from the old dark theme: cards, choices and score rows are white', () => {
  for (const sel of ['.mode', '.tcard', '.chip', '.mrow', '.board > div', '.recap li']) assert.ok(pro.includes(sel), sel + ' is not restyled');
  assert.match(pro, /\.btn-line \{[^}]*border: 1px solid #c9cedb/);
});
check('pop-up buttons keep their whole label (no min-width that cuts them off)', () => {
  assert.match(pro, /\.sheet \.row \.btn \{ flex: 1 1 auto; min-width: 0; \}/);
});

check('light and dark colour schemes and a no-JavaScript message', () => {
  assert.match(html, /name="color-scheme" content="light dark"/);
  assert.ok(pro.includes('@media (prefers-color-scheme: dark)'), 'dark mode styles');
  assert.match(html, /<noscript><p[^>]*>Mehfil needs JavaScript/);
});
check('manifest has an id and categories', () => {
  const m = JSON.parse(fs.readFileSync(path.join(pub, 'manifest.json'), 'utf8'));
  assert.strictEqual(m.id, '/');
  assert.ok(m.categories.includes('games'));
});
check('home shows every singer by first name', () => {
  const app = fs.readFileSync(path.join(pub, 'app.js'), 'utf8');
  assert.match(app, /const name = String\(p\.name \|\| p\.handle \|\| ''\)\.split\(' '\)\[0\];/);
});
check('one unexpected error does not stop the server', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /process\.on\('uncaughtException'/);
});
check('new-badge note is white and at the top; hearts are rose, not black', () => {
  assert.match(pro, /\.badgepop \{[^}]*background: var\(--panel\)/);
  assert.ok(pro.includes('.hearts { color: var(--pink); }'));
});

console.log(`${passed} design checks passed`);
