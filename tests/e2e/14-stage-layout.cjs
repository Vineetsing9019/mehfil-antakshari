// End-to-end check in a real browser (headless Chrome). Start the server first (npm start), then run:
//   node tests/e2e/14-stage-layout.cjs      (or npm run e2e for all of them)
// The stage never overlaps, on another singer's turn and on yours, on a 390 px and a small 360 px phone:
// every seat stays inside the stage card, seats don't cover each other or the text in the middle, and every line
// in the middle (Start with, the letter, the time, who is singing, the sound bars at their tallest) sits inside the ring.
// Settings: URL (default http://localhost:5090), CHROME (path to Chrome).
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = process.env.URL || 'http://localhost:5090';
const puppeteer = require('./quiet.cjs');
const OUT = __dirname + '/out/';
const wait = ms => new Promise(r => setTimeout(r, ms));
const check = (name, ok, detail = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);

// Runs in the page: lists every overlap on the stage.
const MEASURE = () => {
  document.querySelectorAll('#eq i').forEach(i => { i.style.transform = 'none'; }); // the tallest the bars get
  const R = e => e.getBoundingClientRect();
  const textBox = el => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return b.width ? b : null; };
  const union = els => { const r = els.map(R).filter(x => x.height); return r.length ? { left: Math.min(...r.map(x => x.left)), right: Math.max(...r.map(x => x.right)), top: Math.min(...r.map(x => x.top)), bottom: Math.max(...r.map(x => x.bottom)), height: 1 } : null; };
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const card = R(document.querySelector('#t-stage'));
  const ring = R(document.querySelector('.ring'));
  const cx = ring.left + ring.width / 2, cy = ring.top + ring.height / 2, rad = ring.width / 2 - 7;
  const seats = [...document.querySelectorAll('.seat')].map(s => ({ name: s.querySelector('.nm')?.textContent.trim(), box: R(s), parts: [...s.querySelectorAll('.seatav, .nm, .hearts, .meta')].map(R) }));
  const lines = [...document.querySelectorAll('.center > div > *:not(.lrow), .center .lrow > *')].filter(e => getComputedStyle(e).display !== 'none' && e.offsetParent)
    .map(e => ({ what: (e.className || e.tagName) + ' "' + e.textContent.trim().slice(0, 18) + '"', box: e.id === 'eq' ? union([...e.children]) : e.classList.contains('clapbar') ? R(e) : textBox(e) }))
    .filter(l => l.box && l.box.height);
  const bad = [];
  for (const s of seats) {
    if (s.box.top < card.top - 1 || s.box.bottom > card.bottom + 1 || s.box.left < card.left - 1 || s.box.right > card.right + 1) bad.push(`seat ${s.name} sticks out of the stage card`);
    for (const l of lines) if (s.parts.some(p => hit(p, l.box))) bad.push(`seat ${s.name} covers ${l.what}`);
    for (const t of seats) if (t !== s && s.parts.some(p => t.parts.some(q => hit(p, q)))) bad.push(`seats ${s.name} and ${t.name} overlap`);
  }
  for (const l of lines) {
    const b = l.box, far = Math.max(...[[b.left, b.top], [b.right, b.top], [b.left, b.bottom], [b.right, b.bottom]].map(([x, y]) => Math.hypot(x - cx, y - cy)));
    if (far > rad) bad.push(`${l.what} reaches the ring line (${Math.round(far - rad)}px over)`);
  }
  return [...new Set(bad)];
};

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  try {
    for (const [w, h] of [[390, 844], [360, 740]]) {
      const A = await (await browser.createBrowserContext()).newPage();
      await A.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
      A.on('pageerror', e => errors.push(e.message));
      A.on('dialog', d => d.accept());
      await A.goto(URL + '/', { waitUntil: 'networkidle0' });
      await A.waitForSelector('#screen-join:not([hidden])');
      await A.type('#form-join [data-f=name]', 'Layout ' + w);
      await A.keyboard.press('Enter');
      await A.waitForSelector('#screen-lobby:not([hidden])');
      await A.evaluate(() => { const b = document.createElement('button'); b.dataset.act = 'quick-play'; document.body.append(b); b.click(); b.remove(); }); // three AI singers: a seat on every side
      await A.waitForSelector('#screen-table:not([hidden])');
      let others = null, mine = null;
      for (let i = 0; i < 150 && !(others && mine); i++) {
        const st = await A.evaluate(() => ({ playing: !!document.querySelector('.center .letter'), my: document.body.classList.contains('myturn'), busy: !!document.querySelector('.verify, .cd321') }));
        if (st.playing && !st.busy) {
          if (!st.my && !others) { await wait(700); others = await A.evaluate(MEASURE); await A.screenshot({ path: `${OUT}48-stage-${w}-others.png` }); }
          if (st.my && !mine) { await wait(3400); mine = await A.evaluate(MEASURE); await A.screenshot({ path: `${OUT}49-stage-${w}-mine.png` }); }
          if (st.my && mine && !others) { // pass, so another singer's turn comes
            await A.$eval('[data-act=turn-more]', e => e.click()).catch(() => {});
            await wait(300);
            await A.$eval('#modal-root [data-act=pass]', e => e.click()).catch(() => {});
            await wait(600);
          }
        }
        if (await A.$('[data-act=vote][data-arg=up]')) await A.$eval('[data-act=vote][data-arg=up]', e => e.click()).catch(() => {});
        await wait(400);
      }
      check(`${w}px, another singer's turn: nothing on the stage overlaps`, !!others && others.length === 0, others ? others.join(' | ') : 'their turn never came');
      check(`${w}px, your turn: nothing on the stage overlaps`, !!mine && mine.length === 0, mine ? mine.join(' | ') : 'your turn never came');
      await A.close();
    }
  } catch (e) {
    console.log('FAIL  walk: ' + (e && e.message));
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
})();
