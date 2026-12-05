// End-to-end check in a real browser (headless Chrome, phone size). Start the server first (npm start), then run:
//   node tests/e2e/13-easy-play.cjs      (or npm run e2e for all of them)
// The easy-play pieces: Practice from the tab bar, the ⋯ More menu on your turn, 10 more seconds (once per game),
// Undo after Done, points counting up on the seat, the profile tabs (Photos · Songs · Badges) with the song just sung,
// and Edit profile with Cancel · Save at the top.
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
  try {
    const A = await (await browser.createBrowserContext()).newPage();
    await A.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    A.on('pageerror', e => errors.push(e.message));
    A.on('dialog', d => d.dismiss());
    // The other checks switch Undo off; this one keeps it on, as for real people.
    await A.evaluateOnNewDocument(() => { try { localStorage.setItem('ak-undo', 'on'); } catch { /* ignore */ } });
    const myTurn = () => A.evaluate(() => document.body.classList.contains('myturn'));
    const secsLeft = () => A.$eval('#secs', e => parseInt(e.textContent, 10)).catch(() => 0);
    const keepIfAsked = async () => { await wait(250); if (await A.$('#modal-root [data-act=fix-keep]')) { await A.$eval('#modal-root [data-act=fix-keep]', e => e.click()); await wait(250); } };

    await A.goto(URL + '/', { waitUntil: 'networkidle0' });
    await A.waitForSelector('#screen-join:not([hidden])');
    await A.type('#form-join [data-f=name]', 'Prakash Easy');
    await A.keyboard.press('Enter');
    await A.waitForSelector('#screen-lobby:not([hidden])');

    // 1. Practice from the tab bar: one AI singer, and the whole turn explained
    await A.$eval('.hometabs [data-act=practice]', e => e.click());
    await A.waitForSelector('#screen-table:not([hidden])');
    await wait(800);
    check('Practice opens a table with one AI singer', (await A.$$eval('.seat', s => s.length)) === 2);
    for (let i = 0; i < 60 && !(await myTurn()); i++) {
      if (await A.$('[data-act=vote][data-arg=up]')) await A.$eval('[data-act=vote][data-arg=up]', e => e.click()).catch(() => {});
      await wait(500);
    }
    await wait(3200); // the 3-2-1 and "Your turn"
    check('my turn comes', await myTurn());
    const lead = await A.$eval('#t-action .lead', e => e.innerText).catch(() => '');
    check('practice explains the whole turn', lead.includes('Sing out loud') && lead.includes('press Done'), lead.slice(0, 60));

    // 2. ⋯ More: the turn's extras in one calm menu; 10 more seconds once per game
    await A.$eval('[data-act=turn-more]', e => e.click());
    await wait(250);
    const items = await A.$$eval('#modal-root .menu-item', b => b.map(x => x.dataset.act));
    check('⋯ More lists the extras', ['pick-letter', 'hint', 'extra', 'dedicate', 'pass'].every(a => items.includes(a)), items.join(', '));
    await A.screenshot({ path: OUT + '45-more-menu.png' });
    const before = await secsLeft();
    await A.$eval('#modal-root [data-act=extra]', e => e.click());
    await wait(700);
    const after = await secsLeft();
    check('"10 more seconds" adds time', after >= before + 8, `${before}s → ${after}s`);
    await A.$eval('[data-act=turn-more]', e => e.click());
    await wait(250);
    check('…only once per game', !(await A.$('#modal-root [data-act=extra]')));
    await A.$eval('#modal-root [data-act=close]', e => e.click());
    await wait(200);

    // 3. Undo: a moment to take back a typo after Done
    const L = await A.$eval('#in-song', e => e.placeholder.trim().slice(-1));
    await A.type('#in-song', L + 'ana tera pyaar');
    await A.$eval('[data-act=song-done]', e => e.click());
    await keepIfAsked();
    const bar = await A.$eval('.undobar', e => e.innerText).catch(() => '');
    check('Done shows "Sending…" with Undo for a moment', bar.includes('Sending') && bar.includes('Undo'), bar.replace(/\n/g, ' '));
    await A.$eval('.undobar [data-act=undo-done]', e => e.click());
    await wait(2800);
    check('Undo keeps the song in the box and the turn', (await myTurn()) && (await A.$eval('#in-song', e => e.value)).startsWith(L) && !(await A.$('.undobar')));
    await A.$eval('[data-act=song-done]', e => e.click());
    await keepIfAsked();
    const seen = []; // every number the seat shows while the points arrive
    for (const end = Date.now() + 6000; Date.now() < end;) {
      const s = await A.$eval('.seat[data-tok] .meta', e => [parseInt(e.textContent, 10), Number(e.dataset.pts)]).catch(() => [-1, 0]);
      if (seen[seen.length - 1] !== s[0]) seen.push(s[0]);
      if (s[0] >= 10 && s[0] === s[1]) break;
      await wait(25);
    }
    const pts = await A.$eval('.seat[data-tok] .meta', e => parseInt(e.textContent, 10)).catch(() => 0);
    check('without Undo it goes after 2.5 s, and the AI votes it in', pts >= 10, pts + ' pts');
    check('the points count up on the seat instead of jumping', seen.some(n => n > 0 && n < pts), seen.join(' → '));

    // 4. Profile tabs: Photos · Songs · Badges, with the song just sung
    await A.$eval('.t-top [data-act=leave]', e => e.click());
    await wait(300);
    if (await A.$('#modal-root [data-act=leave-yes]')) await A.$eval('#modal-root [data-act=leave-yes]', e => e.click());
    await A.waitForSelector('#screen-lobby:not([hidden])');
    await wait(400);
    await A.$eval('.hometabs [data-act=profile-me]', e => e.click());
    await A.waitForSelector('#modal-root .ig .ptabs');
    const tabs = await A.$$eval('#modal-root .ptabs [role=tab]', b => b.map(x => x.textContent.trim()).join(' · '));
    check('the profile has Photos · Songs · Badges tabs', tabs === 'Photos · Songs · Badges', tabs);
    check('one main button on your profile (Edit profile)', (await A.$$eval('#modal-root .btn-primary', b => b.map(x => x.textContent.trim()))).join() === 'Edit profile');
    await A.$eval('#modal-root [data-act=ptab][data-arg^="songs|"]', e => e.click());
    await wait(400);
    const songs = await A.$eval('#modal-root .ptab-body', e => e.innerText).catch(() => '');
    check('Songs shows the song just sung', songs.includes(L + 'ana tera pyaar'), songs.split('\n')[0]);
    await A.screenshot({ path: OUT + '46-profile-songs.png' });

    // 5. Edit profile, like Instagram: Cancel · Edit profile · Save stay at the top while you scroll
    await A.$eval('#modal-root [data-act=edit-profile]', e => e.click());
    await A.waitForSelector('#modal-root .sheethead');
    await wait(400);
    const head = await A.$eval('#modal-root .sheethead', e => [...e.children].map(c => c.textContent.trim()).join(' · '));
    const saves = await A.$$eval('#modal-root [data-act=save-profile]', b => b.map(x => (x.closest('.sheethead') ? 'top' : 'bottom')));
    check('Edit profile: Cancel · Edit profile · Save at the top, no Save at the bottom', head === 'Cancel · Edit profile · Save' && saves.join() === 'top', head + ' | ' + saves.join());
    await A.$eval('#modal-root [data-f=bio]', e => e.scrollIntoView({ block: 'end' }));
    await wait(300);
    const inView = await A.$eval('#modal-root .sheethead [data-act=save-profile]', e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    check('…and Save stays in view after scrolling down the form', inView);
    await A.screenshot({ path: OUT + '47-edit-profile.png' });
    await A.type('#modal-root [data-f=bio]', 'Kishore fan');
    await A.$eval('#modal-root .sheethead [data-act=save-profile]', e => e.click());
    await wait(800);
    check('Save saves and closes Edit profile', !(await A.$('#modal-root .sheethead')) && (await A.$eval('#toasts', e => e.innerText).catch(() => '')).includes('Profile saved'));
  } catch (e) {
    console.log('FAIL  walk: ' + (e && e.message));
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
})();
