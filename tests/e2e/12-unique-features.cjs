// End-to-end check in a real browser (headless Chrome, phone size). Start the server first (npm start), then run:
//   node tests/e2e/12-unique-features.cjs      (or npm run e2e for all of them)
// Two people at one table. Instant replay: the listener can hear the singer's turn again on the vote card, and it
// is gone once the vote is over.
// Settings: URL (default http://localhost:5090), CHROME (path to Chrome).
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = process.env.URL || 'http://localhost:5090';
const puppeteer = require('./quiet.cjs');
const OUT = __dirname + '/out/';
const wait = ms => new Promise(r => setTimeout(r, ms));
const check = (name, ok, detail = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const make = async name => {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
    page.on('dialog', d => d.dismiss());
    return page;
  };
  const signUp = async (p, name, path = '/') => {
    await p.goto(URL + path, { waitUntil: 'networkidle0' });
    await p.waitForSelector('#screen-join:not([hidden])');
    await p.type('#form-join [data-f=name]', name);
    await p.keyboard.press('Enter');
  };
  const myTurn = p => p.evaluate(() => document.body.classList.contains('myturn'));
  // The singer sings for a moment, then types a song on the letter and presses Done.
  const sing = async (p, words = 'tera pyaar') => {
    await wait(2500);
    const L = await p.$eval('#in-song', e => e.placeholder.trim().slice(-1));
    await p.type('#in-song', L + 'ana ' + words);
    await p.$eval('[data-act=song-done]', e => e.click());
    await wait(300);
    if (await p.$('#modal-root [data-act=fix-keep]')) await p.$eval('#modal-root [data-act=fix-keep]', e => e.click());
    return L;
  };

  try {
    const H = await make('H');
    await signUp(H, 'Harsh Vora');
    await H.waitForSelector('#screen-lobby:not([hidden])');
    await H.$eval('[data-act=start-game]', e => e.click());
    await H.waitForSelector('#screen-table:not([hidden])');
    await wait(600);
    const code = await H.$eval('#t-code', e => e.textContent.trim());
    const G = await make('G');
    await signUp(G, 'Gita Rao', `/?t=${code}`);
    await G.waitForSelector('#screen-table:not([hidden])');
    await wait(2500); // voices connect
    await H.$eval('#t-start', e => e.click());
    await wait(700);
    const op = await H.$eval('.cd321 .opener', e => e.innerText).catch(() => '');
    check('the game opens with "Baithe baithe kya karein…" over the 3-2-1', op.includes('Baithe baithe') && op.includes('prabhu ka naam'), op.slice(0, 40));
    await H.screenshot({ path: OUT + '41-opener.png' });
    await wait(2600); // the rest of the 3-2-1
    let singer = (await myTurn(H)) ? H : (await myTurn(G)) ? G : null;
    check('a turn starts', !!singer);
    const listener = singer === H ? G : H;

    // Instant replay
    await sing(singer);
    const btn = await listener.waitForSelector('.verify [data-act=replay]', { timeout: 8000 }).then(() => true).catch(() => false);
    check('the listener gets "Replay their turn" on the vote card', btn);
    if (btn) {
      await listener.$eval('.verify [data-act=replay]', e => e.click());
      await wait(500);
      const label = await listener.$eval('.verify [data-act=replay]', e => e.textContent).catch(() => '');
      check('tapping it plays the turn (the button becomes Stop)', label.includes('Stop'), label);
      await listener.screenshot({ path: OUT + '40-replay.png' });
    }
    await listener.$eval('[data-act=vote][data-arg=up]', e => e.click()).catch(() => {});
    await wait(800);
    check('after the vote the replay is gone', !(await listener.$('[data-act=replay]')));

    // Dedicate a song: the next singer sings for the first one
    const s2 = listener, l2 = singer;
    await s2.waitForFunction(() => document.body.classList.contains('myturn'), { timeout: 8000 });
    await s2.$eval('[data-act=turn-more]', e => e.click());
    await wait(200);
    await s2.$eval('#modal-root [data-act=dedicate]', e => e.click());
    await wait(200);
    await s2.$eval('#modal-root [data-act=dedic-to]', e => e.click());
    await wait(200);
    check('the singer is told who the song is for', (await s2.$eval('#toasts', e => e.innerText)).includes('💐 Your song is for'));
    // ...and gives the next singer a tough letter (Q)
    await s2.$eval('[data-act=turn-more]', e => e.click());
    await wait(200);
    await s2.$eval('#modal-root [data-act=pick-letter]', e => e.click());
    await wait(200);
    check('tough letters are marked +5 in the letter picker', (await s2.$$('#modal-root .az .chip.tough')).length === 6);
    await s2.$eval('#modal-root [data-act=set-letter][data-arg=Q]', e => e.click());
    await wait(200);
    await sing(s2, 'mera dil');
    const card = await l2.waitForSelector('.verify .dedic', { timeout: 6000 }).then(e => e.evaluate(x => x.textContent)).catch(() => '');
    check('the vote card says the song is for them', card.includes('💐 for you'), card);
    await l2.screenshot({ path: OUT + '42-dedicated.png' });
    await l2.$eval('[data-act=vote][data-arg=up]', e => e.click()).catch(() => {});
    await wait(900);
    check('they get a 💐 when it is accepted', (await l2.$eval('#toasts', e => e.innerText)).includes('for you'));
    check('the "Last:" line keeps the dedication', (await l2.$eval('.lastsong', e => e.textContent).catch(() => '')).includes('💐 for you'));

    // Tough letter: Q is worth 5 more points
    const tough = await l2.$eval('#t-stage .tough', e => e.textContent).catch(() => '');
    check('a tough letter (Q) shows "Tough letter · +5" on the stage', tough.includes('+5'), tough);
    await l2.screenshot({ path: OUT + '43-tough-letter.png' });
    await sing(l2, 'tera pyaar');
    await s2.waitForSelector('[data-act=vote][data-arg=up]', { timeout: 6000 });
    await s2.$eval('[data-act=vote][data-arg=up]', e => e.click());
    const pts = await l2.waitForSelector('#stage .points', { timeout: 4000 }).then(e => e.evaluate(x => x.textContent)).catch(() => '');
    check('a fast song on a tough letter earns +20 and says why', pts.startsWith('+20') && pts.includes('fast') && pts.includes('tough'), pts);

    // TV mode: a big stage for a TV, with the join code and QR in the corner
    await H.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    await wait(300);
    await H.$eval('[data-act=sheet][data-arg=settings]', e => e.click());
    await wait(300);
    await H.$eval('[data-act=tv]', e => e.click());
    await wait(500);
    const tvOn = await H.evaluate(() => document.documentElement.classList.contains('tv') && getComputedStyle(document.querySelector('.dock')).display === 'none' && getComputedStyle(document.querySelector('#t-action')).display === 'none');
    const bar = await H.$eval('#tvbar', e => e.innerText).catch(() => '');
    check('TV mode: big stage, no phone controls, the join code in the corner', tvOn && bar.includes(code), bar.replace(/\n/g, ' '));
    const big = await H.evaluate(() => document.querySelector('.stage').getBoundingClientRect().height);
    check('TV mode: the stage fills most of the screen height', big > 720 * 0.7, Math.round(big) + 'px');
    await H.screenshot({ path: OUT + '44-tv-mode.png' });
    await H.$eval('#tvbar [data-act=tv-off]', e => e.click());
    await wait(300);
    check('✕ leaves TV mode', !(await H.evaluate(() => document.documentElement.classList.contains('tv'))) && !(await H.$('#tvbar')));
  } catch (e) {
    console.log('FAIL  walk: ' + (e && e.message));
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
})();
