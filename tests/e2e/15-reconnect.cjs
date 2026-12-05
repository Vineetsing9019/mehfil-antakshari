// End-to-end check in a real browser (headless Chrome, phone size). Start the server first (npm start), then run:
//   node tests/e2e/15-reconnect.cjs      (or npm run e2e for all of them)
// The connection drops in the middle of a game (a tunnel, a lift, a weak signal) and comes back: you are still at the
// same table, in the same game, with your seat, points and hearts, and the game goes on (you can still sing your turn).
// The page talks to the server through a small relay in this test, which cuts every connection for 8 seconds, like a
// phone losing signal. (Chrome's offline switch keeps an open live connection, so it can't test this.)
// Settings: URL (default http://localhost:5090), CHROME (path to Chrome).
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SERVER = new URL(process.env.URL || 'http://localhost:5090');
const RELAY_PORT = Number(SERVER.port || 80) + 3;
const URL_ = `http://localhost:${RELAY_PORT}`;
const net = require('net');
const puppeteer = require('./quiet.cjs');
const OUT = __dirname + '/out/';
const wait = ms => new Promise(r => setTimeout(r, ms));
const check = (name, ok, detail = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);

// The relay: passes everything through until drop(), then cuts every connection and refuses new ones until restore().
let open = true;
const conns = new Set();
const relay = net.createServer(c => {
  if (!open) { c.destroy(); return; }
  const s = net.connect(Number(SERVER.port || 80), SERVER.hostname);
  conns.add(c); conns.add(s);
  const end = () => { conns.delete(c); conns.delete(s); c.destroy(); s.destroy(); };
  c.on('error', end); s.on('error', end); c.on('close', end); s.on('close', end);
  c.pipe(s); s.pipe(c);
});
const drop = () => { open = false; for (const x of conns) x.destroy(); };
const restore = () => { open = true; };

(async () => {
  await new Promise(r => relay.listen(RELAY_PORT, r));
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  try {
    const A = await (await browser.createBrowserContext()).newPage();
    await A.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    A.on('pageerror', e => errors.push(e.message));
    A.on('dialog', d => d.accept());
    const state = () => A.evaluate(() => ({
      table: !document.querySelector('#screen-table').hidden,
      code: document.querySelector('#t-code')?.textContent || '',
      playing: !!document.querySelector('.center .letter'),
      seats: document.querySelectorAll('.seat').length,
      me: document.querySelector('.seat[data-tok] .meta')?.textContent || '',
      hearts: (document.querySelector('.seat[data-tok] .hearts')?.textContent.match(/❤/g) || []).length,
      net: document.querySelector('#netbar').hidden ? '' : document.querySelector('#netbar').textContent,
      myturn: document.body.classList.contains('myturn'),
    }));

    await A.goto(URL_ + '/', { waitUntil: 'networkidle0' });
    await A.waitForSelector('#screen-join:not([hidden])');
    await A.type('#form-join [data-f=name]', 'Ravi Reconnect');
    await A.keyboard.press('Enter');
    await A.waitForSelector('#screen-lobby:not([hidden])');
    await A.$eval('.hometabs [data-act=practice]', e => e.click()); // one AI singer, 90 s turns
    await A.waitForSelector('#screen-table:not([hidden])');
    for (let i = 0; i < 40 && !(await state()).playing; i++) await wait(250);
    await wait(3300); // past the 3-2-1
    const before = await state();
    check('a game is on', before.table && before.playing && before.seats === 2, JSON.stringify(before));

    // The connection drops for 8 seconds
    drop();
    let during = await state();
    for (let i = 0; i < 20 && !during.net; i++) { await wait(250); during = await state(); }
    await wait(8000);
    during = await state();
    check('while the connection is down, the table stays with "Reconnecting… your seat is kept"', during.table && /Reconnecting/.test(during.net), during.net);
    await A.screenshot({ path: OUT + '50-reconnect-down.png' });

    // …and comes back
    restore();
    let after = await state(), sawBack = false;
    for (let i = 0; i < 100; i++) {
      await wait(200);
      after = await state();
      if (/Back online/.test(after.net)) sawBack = true;
      if (sawBack && !after.net) break;
    }
    check('it reconnects by itself ("Back online ✓", then the message clears)', sawBack && !after.net, after.net);
    check('…at the same table, still in the game', after.table && after.code === before.code && after.playing && after.seats === 2, `${before.code} → ${after.code}`);
    check('…with your seat, points and hearts kept', !!after.me && parseInt(after.me, 10) >= parseInt(before.me, 10) && after.hearts >= 1, `${before.me}, ${before.hearts}❤ → ${after.me}, ${after.hearts}❤`);

    // The game goes on: your turn comes and a song still counts
    for (let i = 0; i < 200 && !(await state()).myturn; i++) {
      if (await A.$('[data-act=vote][data-arg=up]')) await A.$eval('[data-act=vote][data-arg=up]', e => e.click()).catch(() => {});
      await wait(500);
    }
    await wait(3300);
    const L = await A.$eval('#in-song', e => e.placeholder.trim().slice(-1)).catch(() => '');
    check('your turn still comes after the drop', (await state()).myturn && /[A-Z]/.test(L), L);
    const pts0 = parseInt((await state()).me, 10) || 0;
    await A.type('#in-song', L + 'ana tera pyaar');
    await A.$eval('[data-act=song-done]', e => e.click());
    await wait(300);
    if (await A.$('#modal-root [data-act=fix-keep]')) await A.$eval('#modal-root [data-act=fix-keep]', e => e.click());
    let pts = pts0;
    for (let i = 0; i < 30 && pts < pts0 + 10; i++) { await wait(400); pts = parseInt((await state()).me, 10) || 0; }
    check('…and a song still counts (the AI votes it in)', pts >= pts0 + 10, `${pts0} → ${pts} pts`);
    await A.screenshot({ path: OUT + '51-reconnect-after.png' });

    // When Mehfil itself breaks: one calm note with Reload (an error from another script is left alone)
    await A.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'a browser add-on broke', filename: 'chrome-extension://x/y.js' })));
    await wait(300);
    check('an error from another script shows nothing', !(await A.$('.oopsbar')));
    await A.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'test: something broke', filename: location.origin + '/app.js', lineno: 1, colno: 1 })));
    await wait(300);
    const note = await A.$eval('.oopsbar', e => e.innerText.replace(/\n/g, ' ')).catch(() => '');
    check('an error in Mehfil shows one calm note with Reload', note.includes('Something went wrong') && note.includes('Reload'), note);
    await A.screenshot({ path: OUT + '52-oops-note.png' });
    await A.$eval('.oopsbar [aria-label=Close]', e => e.click());
    check('✕ closes the note', !(await A.$('.oopsbar')));
  } catch (e) {
    console.log('FAIL  walk: ' + (e && e.message));
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  relay.close();
  for (const x of conns) x.destroy();
})();
