// End-to-end check in a real browser (headless Chrome, phone size). Start the server first (npm start), then run:
//   node tests/e2e/11-party-mode.cjs      (or npm run e2e for all of them)
// Party mode: one phone passed around, no internet. Names, a turn timer, hearts, the next letter from the
// song name (or picked), game over, Play again, saved names, and starting it with the internet off.
// Settings: URL (default http://localhost:5090), CHROME (path to Chrome).
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.URL || 'http://localhost:5090';
const puppeteer = require('./quiet.cjs');
const wait = ms => new Promise(r => setTimeout(r, ms));
const check = (name, ok, detail = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const errors = [];
  try {
    const ctx = await browser.createBrowserContext();
    const A = await ctx.newPage();
    await A.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    A.on('pageerror', e => errors.push(e.message));
    A.on('dialog', d => d.accept());
    const text = sel => A.$eval(sel, e => e.innerText).catch(() => '');
    const tap = sel => A.$eval(sel, e => e.click());
    const toasts = () => A.$eval('#toasts', e => e.innerText).catch(() => '');
    const wide = () => A.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || [...document.querySelectorAll('#party *')].some(e => e.getBoundingClientRect().right > innerWidth + 1));

    // 1. From the first screen, no sign-up needed
    await A.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await A.waitForSelector('#screen-join:not([hidden])');
    await tap('#screen-join [data-act=party]');
    await A.waitForSelector('#party');
    check('Party mode opens from the first screen, before any sign-up', (await text('#party')).includes('Party mode'));
    await A.type('#party [data-pn="0"]', 'Asha');
    await A.type('#party [data-pn="1"]', 'Ravi');
    await tap('#party [data-act=party-add]');
    await A.type('#party [data-pn="2"]', 'Meera');
    await tap('#party [data-act=party-secs][data-arg="30"]');
    check('3 singers and 30 s chosen', (await A.$$('#party [data-pn]')).length === 3 && !!(await A.$('#party [data-arg="30"].on')));
    check('setup fits a phone (no sideways scroll)', !(await wide()));
    await A.screenshot({ path: __dirname + '/out/p1-party-setup.png' });
    await tap('#party [data-act=party-go]');
    await wait(150);
    const pass1 = await text('#party');
    check('"Pass the phone to Asha" first', /pass the phone to/i.test(pass1) && pass1.includes('Asha'), pass1.split('\n').slice(0, 3).join(' | '));

    // 2. Asha sings a song with its name: the next letter comes from the last word
    await tap('#party [data-act=party-ready]');
    await A.waitForSelector('#psong');
    await wait(450);
    const L = (await A.$eval('#party .pletter', e => e.firstChild.textContent)).trim();
    const secs = await text('#psecs');
    check('turn shows the letter and the time left', /^[A-Z]$/.test(L) && /^(30|29)s left$/.test(secs), `${L} · ${secs}`);
    await A.screenshot({ path: __dirname + '/out/p2-party-turn.png' });
    await A.type('#psong', (L === 'Q' ? 'A' : 'Q') + 'ueen song');
    await tap('#party [data-act=party-sang]');
    await wait(150);
    check('a song on the wrong letter is refused', (await toasts()).includes('has to start with'));
    await A.$eval('#psong', e => { e.value = ''; });
    await A.type('#psong', L + 'ana tera pyaar');
    await A.keyboard.press('Enter');
    await wait(200);
    const pass2 = await text('#party');
    check('Enter sends it; +15 for a fast song; Ravi is next with R (from "pyaar")',
      pass2.includes('Ravi') && (await A.$eval('#party .pletter', e => e.firstChild.textContent.trim())) === 'R' && pass2.includes('Asha · 15'), pass2.replace(/\n/g, ' | ').slice(0, 120));

    // 3. Ravi can't think of one: loses a heart, the letter stays
    await tap('#party [data-act=party-ready]');
    await A.waitForSelector('#psong');
    await tap('#party [data-act=party-miss]');
    await wait(150);
    check('"Couldn\'t" costs a heart and passes to Meera on the same letter', (await text('#party')).includes('Meera') && (await A.$eval('#party .pletter', e => e.firstChild.textContent.trim())) === 'R' && (await text('#party .pres')).includes('Ravi loses a ❤'));
    check('the turn result shows on the pass screen, not as pop-ups over it', !(await toasts()).includes('loses a'));

    // 4. Meera sings without typing: she picks the letter it ended on
    await tap('#party [data-act=party-ready]');
    await A.waitForSelector('#psong');
    await tap('#party [data-act=party-sang]');
    await A.waitForSelector('#party [data-act=party-letter]');
    check('no song name: asks which letter it ended on', (await text('#party')).includes('Which letter'));
    await tap('#party [data-act=party-letter][data-arg=M]');
    await wait(150);
    check('picked M; Asha is next', (await A.$eval('#party .pletter', e => e.firstChild.textContent.trim())) === 'M' && (await text('#party')).includes('Asha'));

    // 5. Change the letter, then end the game
    await tap('#party [data-act=party-fix]');
    await tap('#party [data-act=party-letter][data-arg=K]');
    await wait(100);
    check('"Change the letter" sets K without scoring', (await A.$eval('#party .pletter', e => e.firstChild.textContent.trim())) === 'K');
    await tap('#party [data-act=party-end]');
    await wait(150);
    const over = await text('#party');
    check('game over: a winner, songs sung, Play again', over.includes('wins!') && over.includes('2 songs sung') && over.includes('Play again'), over.split('\n').slice(0, 3).join(' | '));
    check('one primary button on the game-over screen', (await A.$$('#party .btn-primary')).length === 1);
    await A.screenshot({ path: __dirname + '/out/p3-party-over.png' });
    await tap('#party [data-act=party-again]');
    await wait(150);
    check('Play again: everyone back to 0', (await text('#party .pscores')).match(/· 0/g)?.length === 3);

    // 6. Close, then reopen: the names are remembered
    await tap('#party [data-act=party-close]');
    await wait(150);
    check('✕ closes Party mode', !(await A.$('#party')));
    await A.evaluate(() => { document.querySelector('#screen-join [data-act=party]').click(); });
    await A.waitForSelector('#party [data-pn]');
    const names = await A.$$eval('#party [data-pn]', els => els.map(e => e.value).join(','));
    check('names are remembered on this phone', names === 'Asha,Ravi,Meera', names);
    await A.keyboard.press('Escape');
    await wait(100);
    check('Escape closes it too', !(await A.$('#party')));

    // 7. No internet: the saved app opens and Party mode still works
    await wait(1500); // let the offline copy finish saving
    await A.setOfflineMode(true);
    await A.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    await wait(600);
    const way = await A.evaluate(() => {
      const b = document.querySelector('#boot-party'), j = document.querySelector('#screen-join [data-act=party]');
      if (b && !b.hidden && b.offsetParent) return '#boot-party';
      if (j && j.offsetParent) return '#screen-join [data-act=party]';
      const h = document.querySelector('.hometabs [data-act=party]');
      return h && h.offsetParent ? '.hometabs [data-act=party]' : '';
    });
    check('offline: a way into Party mode is on screen', !!way, way || 'none');
    if (way) {
      await tap(way);
      await A.waitForSelector('#party [data-act=party-go]');
      await tap('#party [data-act=party-go]');
      await tap('#party [data-act=party-ready]');
      await A.waitForSelector('#psong');
      check('offline: a party game starts and the timer runs', /s left$/.test(await text('#psecs')));
    }
    await A.setOfflineMode(false);
  } catch (e) {
    console.log('FAIL  party walk: ' + (e && e.message));
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
})();
