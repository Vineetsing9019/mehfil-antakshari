/* Mehfil: browser app. Talks to server.js over Socket.IO; voices are WebRTC with the table. */
(() => {
'use strict';

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* ---------- when something breaks ---------- */
// An unexpected error in Mehfil's own code: the server log gets what broke and where (never who you are), so it can be
// fixed, and you get one calm note with Reload in case a screen is stuck. Errors from other scripts (browser add-ons)
// and promises that are not Mehfil's (a phone blocking autoplay) are left alone. The note's buttons work on their own,
// so they still work if the error broke the rest of the page.
(() => {
  let sent = 0, noted = false;
  const report = (msg, where) => {
    if (sent >= 5) return;
    sent++;
    const screen = ['boot', 'join', 'lobby', 'table'].find(s => document.getElementById('screen-' + s)?.hidden === false) || '';
    const body = JSON.stringify({ msg: String(msg || '').slice(0, 300), where: String(where || '').slice(0, 200), screen, ua: navigator.userAgent.slice(0, 160) });
    try {
      if (!navigator.sendBeacon?.('/client-error', new Blob([body], { type: 'application/json' }))) {
        fetch('/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
      }
    } catch { /* nothing more to do */ }
  };
  const note = () => {
    if (noted || !document.body) return;
    noted = true;
    const bar = document.createElement('div');
    bar.className = 'oopsbar';
    bar.setAttribute('role', 'alert');
    bar.innerHTML = '<span>Something went wrong on this screen.</span><button class="btn btn-line btn-sm" type="button">Reload</button><button class="ico" type="button" aria-label="Close">✕</button>';
    const [reload, close] = bar.querySelectorAll('button');
    reload.onclick = () => location.reload();
    close.onclick = () => bar.remove();
    document.body.appendChild(bar);
  };
  window.addEventListener('error', e => {
    if (!String(e.filename || '').startsWith(location.origin + '/app.js')) return;
    report(e.message, `app.js:${e.lineno}:${e.colno}`);
    note();
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason, stack = String(r?.stack || '');
    if (!stack.includes('/app.js')) return;
    report(r?.message || r, stack.split('\n').find(l => l.includes('/app.js'))?.trim());
  });
})();
const DEFAULT_SEEDS = ['Mehfil', 'Sargam', 'Taal', 'Raag', 'Dhun', 'Geet', 'Sur', 'Lehar', 'Jhankaar', 'Tarana', 'Ghazal', 'Qawwali'];
// Classic default avatar: the person's initials on a rich colour, drawn here in the browser.
// Nothing is loaded from another site, so names are never sent anywhere.
const AV_COLORS = ['#5b6ee1', '#c2557a', '#d9822b', '#2f9e8f', '#4a7fd4', '#9c5bc9', '#b07d3a', '#6366d1'];
const dice = seed => {
  const s = String(seed || 'Mehfil');
  const words = s.trim().split(/\s+/).filter(Boolean);
  const ini = ((words[0]?.[0] || 'M') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  const h = [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${AV_COLORS[h % AV_COLORS.length]}"/>`
    + `<text x="50" y="50" dy=".36em" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif" font-size="40" font-weight="600" fill="#fff">${esc(ini)}</text></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
};
const THEMES = [['classic', 'Classic'], ['rapid', 'Rapid Fire'], ['dhun', 'Dhun round'], ['decade', 'Decade 90s'], ['actor', 'Actor round']];
const TURNS = [20, 30, 60, 90];
const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी']];
const REACTIONS = ['👏', '🔥', '🎶', '😂', '❤️', '🙌', '🥹', '🤩'];
const MAX_POSTS = 9;
// 4. Everyday Hindi words for each letter, to jog the memory (words only, never song names).
const WORDS = { A: 'Aaj Aankhen Aasman Apna Aaja', B: 'Baarish Badal Bahar Baat Bheegi', C: 'Chand Chaandni Chal Chehra Chupke',
  D: 'Dil Dekha Duniya Dost Dhadkan', E: 'Ek Ehsaas Ek_pal Ek_din Ek_baat', F: 'Phool Fiza Fasana Fikar Farishta', G: 'Gaana Gulabi Gali Geet Gham',
  H: 'Hawa Humsafar Haan Hoth Hamesha', I: 'Ishq Intezaar Is_pyaar Ijazat Itna', J: 'Jaana Jeena Jaadu Jawani Jab', K: 'Kabhi Kahin Khwab Kal Kaun',
  L: 'Lag_ja Laal Lamhe Log Lehra', M: 'Mera Mausam Mohabbat Main Mann', N: 'Naina Nadiya Neend Nazar Naach', O: 'O_saathi O_mere Odhni Om Oh',
  P: 'Pyaar Pal Pardes Pehli Pagal', Q: 'Qasam Qismat Qareeb Qatra Qadam', R: 'Raat Rang Raah Roshni Rimjhim', S: 'Sapna Saathi Suraj Sawan Sun',
  T: 'Tum Tere Tujhe Taare Tanha', U: 'Ude Ummeed Uljhan Us_din Ujala', V: 'Vaada Vo Vande Vaadiyon Vishwas', W: 'Waqt Woh Wafa Wada Wahan',
  Y: 'Yeh Yaad Yaara Yun Yahan', Z: 'Zindagi Zara Zameen Zulf Zubaan' };
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const S = {
  token: null, me: null, named: false, ice: [{ urls: 'stun:stun.l.google.com:19302' }],
  lobby: { people: [], tables: [] }, board: [], sent: new Set(), invites: [],
  table: null, singId: 0, utter: null, lastTurnKey: '', offset: 0, hints: null, draft: {}, overShown: '',
  peers: new Map(), local: null, micPromise: null, micDenied: false, micOn: false,
  actx: null, amb: null, analysers: new Map(), form: null, modalDismiss: true,
  pendingCode: null, pendingHandle: null, sheet: null, unread: 0,
  lyricIdx: -1, pickedLetter: null, saidTurn: '',
};
S.sfx = store.get('ak-sfx') !== 'off';
// 19. App text in English, हिन्दी or मराठी: main labels are swapped as the screen draws (game letters have their own setting).
const UI = {
  hi: { 'Play now': 'अभी खेलें', 'Invite on WhatsApp': 'WhatsApp पर बुलाएँ', 'Play with friends': 'दोस्तों के साथ खेलें', 'Sing together': 'साथ गाएँ', 'Have a code?': 'कोड है?',
    'Open tables': 'खुली टेबल', 'Singers': 'गायक', '🔍 Find a friend': '🔍 दोस्त खोजें', '🏆 Leaderboard': '🏆 लीडरबोर्ड', '🎓 Practice': '🎓 अभ्यास', '❓ How to play': '❓ कैसे खेलें',
    'Mic': 'माइक', 'Mic on': 'माइक चालू', 'Mic off': 'माइक बंद', 'Video': 'वीडियो', 'Chat': 'चैट', 'React': 'रिएक्ट', 'Settings': 'सेटिंग्स', 'Leave': 'छोड़ें', 'Start game': 'खेल शुरू करें',
    'Your turn 🎤': 'आपकी बारी 🎤', 'Done ✓': 'हो गया ✓', 'Listen and cheer 👏': 'सुनें और तालियाँ 👏', 'Play Antakshari with friends': 'दोस्तों के साथ अंताक्षरी खेलें',
    'Sing a song. Pass its last letter.': 'गाना गाएँ। आख़िरी अक्षर आगे दें।', "Let's sing →": 'चलो गाएँ →', 'What should we call you?': 'आपका नाम क्या है?', 'Got it': 'समझ गया', 'Close': 'बंद करें',
    'Waiting for the host to start': 'होस्ट के शुरू करने का इंतज़ार', 'Invite friends': 'दोस्तों को बुलाएँ', 'Copy link': 'लिंक कॉपी करें', 'Edit profile': 'प्रोफ़ाइल बदलें', 'Follow': 'फ़ॉलो करें' },
  mr: { 'Play now': 'आता खेळा', 'Invite on WhatsApp': 'WhatsApp वर बोलवा', 'Play with friends': 'मित्रांसोबत खेळा', 'Sing together': 'एकत्र गा', 'Have a code?': 'कोड आहे?',
    'Open tables': 'खुली टेबल', 'Singers': 'गायक', '🔍 Find a friend': '🔍 मित्र शोधा', '🏆 Leaderboard': '🏆 लीडरबोर्ड', '🎓 Practice': '🎓 सराव', '❓ How to play': '❓ कसे खेळायचे',
    'Mic': 'माइक', 'Mic on': 'माइक चालू', 'Mic off': 'माइक बंद', 'Video': 'व्हिडिओ', 'Chat': 'चॅट', 'React': 'रिॲक्ट', 'Settings': 'सेटिंग्ज', 'Leave': 'बाहेर पडा', 'Start game': 'खेळ सुरू करा',
    'Your turn 🎤': 'तुमची पाळी 🎤', 'Done ✓': 'झाले ✓', 'Listen and cheer 👏': 'ऐका आणि टाळ्या 👏', 'Play Antakshari with friends': 'मित्रांसोबत अंताक्षरी खेळा',
    'Sing a song. Pass its last letter.': 'गाणे गा. शेवटचे अक्षर पुढे द्या.', "Let's sing →": 'चला गाऊया →', 'What should we call you?': 'तुमचे नाव काय?', 'Got it': 'समजले', 'Close': 'बंद करा',
    'Waiting for the host to start': 'होस्ट सुरू करण्याची वाट', 'Invite friends': 'मित्रांना बोलवा', 'Copy link': 'लिंक कॉपी करा', 'Edit profile': 'प्रोफाइल बदला', 'Follow': 'फॉलो करा' },
};
S.uiLang = UI[store.get('ak-ui')] ? store.get('ak-ui') : 'en';
function translateDom(root) {
  const dict = UI[S.uiLang]; if (!dict) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = w.nextNode(); node; node = w.nextNode()) {
    const raw = node.nodeValue, key = raw.trim();
    if (key && dict[key]) node.nodeValue = raw.replace(key, dict[key]);
  }
}
if (S.uiLang !== 'en') document.documentElement.lang = S.uiLang;
new MutationObserver(ms => { if (S.uiLang === 'en') return; ms.forEach(m => m.addedNodes.forEach(nd => { if (nd.nodeType === 1) translateDom(nd); else if (nd.nodeType === 3 && nd.parentNode) translateDom(nd.parentNode); })); })
  .observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', () => translateDom(document.body));
// 20. Low-data mode: on by hand, or by itself on a slow connection. No video, no photos (initials instead), no music.
const conn = navigator.connection;
const slowNet = () => !!(conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '')));
S.lowData = store.get('ak-lowdata') === 'on' || (store.get('ak-lowdata') !== 'off' && slowNet());
if (S.lowData && store.get('ak-lowdata') !== 'on') setTimeout(() => toast('Slow connection: low-data mode is on (no video or photos)'), 1500);
conn?.addEventListener?.('change', () => {
  if (store.get('ak-lowdata') || S.lowData || !slowNet()) return;
  S.lowData = true; toast('Slow connection: low-data mode is on (no video or photos)');
  if (S.table) renderTable(); else if (S.named) renderLobby();
});
// 10. Bigger text for parents and grandparents: everything 15% larger.
S.big = store.get('ak-big') === 'on';
document.documentElement.classList.toggle('big', S.big);
S.muted = new Set();

const params = new URLSearchParams(location.search);
S.pendingCode = (params.get('t') || '').toUpperCase() || null;
S.pendingHandle = params.get('u') || null;
// 15. A planned mehfil link (?h=host&at=time): count down, then join the host.
S.pendingSched = params.get('h') && Number(params.get('at')) ? { h: params.get('h').toLowerCase(), at: Number(params.get('at')) } : null;

// Who you are: a private key made on this device. It goes only to Mehfil's server, to prove it is you; the id other
// people see is made from it by the server, so nobody can pretend to be you by copying your id.
function makeSecret() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}
S.secret = store.get('ak-secret');
S.token = store.get('ak-token'); // the public id, as the server last told us
const firstVisit = !S.secret && !S.token;
if (!/^[a-f0-9]{64}$/.test(S.secret || '')) { S.secret = makeSecret(); store.set('ak-secret', S.secret); }
// The last profile and AI singers seen, so a returning singer's home shows before the server answers.
const cached = (() => { try { return JSON.parse(store.get('ak-me') || 'null'); } catch { return null; } })();
const remember = () => { if (S.me && S.named) store.set('ak-me', JSON.stringify({ me: S.me })); };

/* ---------- audio ---------- */
function audioCtx() {
  if (!S.actx) S.actx = new (window.AudioContext || window.webkitAudioContext)();
  if (S.actx.state === 'suspended') S.actx.resume();
  return S.actx;
}
function chime(freqs) {
  if (!S.sfx) return;
  try {
    const ctx = audioCtx();
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * .12;
      o.frequency.value = f; o.connect(g).connect(ctx.destination);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.15, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .5);
      o.start(t); o.stop(t + .55);
    });
  } catch { /* no audio */ }
}
// The lyric box shows the AI singer's song: its title and first 4 lines (AI singers do not sing out loud, 29 Nov 2026).
function lyricBox(v) {
  const all = v.botSing.sing || v.botSing.lines;
  const pos = Math.max(0, S.lyricIdx);
  const start = Math.floor(pos / 4) * 4;
  const part = start === 0 ? '' : start === 4 ? 'Chorus' : 'Chorus again';
  return '<div class="lyric-title">🎵 ' + esc(v.botSing.title) + (part ? ' · ' + part : '') + '</div>'
    + all.slice(start, start + 4).map((l, i) => '<span class="' + (start + i === S.lyricIdx ? 'on' : '') + '">' + esc(l) + '</span>').join('');
}
// 62. A short tick for the last 5 seconds of your turn.
function tickSound() {
  if (!S.sfx) return;
  try {
    const ctx = audioCtx(), o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.value = 1250; o.connect(g).connect(ctx.destination);
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.start(t); o.stop(t + 0.07);
  } catch { /* no audio */ }
}
// 61. "+10" (or "+15 ⚡ fast") rises from the stage when your song is accepted.
function popPoints(n, t = {}) {
  const stage = $('#stage'); if (!stage) return;
  const el = document.createElement('div');
  el.className = 'points';
  const tags = [(t.fast ?? n > 10) && '⚡ fast', t.tough && '💪 tough letter'].filter(Boolean);
  el.textContent = `+${n}${tags.length ? ' ' + tags.join(' ') : ''}`;
  stage.appendChild(el);
  chime([784, 988, 1175]);
  confetti(28); // 12. a small burst for your accepted song
  setTimeout(() => el.remove(), 1700);
}
// Tanpura drone and a soft dholak beat for between turns.
function startAmbience() {
  if (S.amb) return;
  const ctx = audioCtx(), master = ctx.createGain();
  master.gain.value = .5; master.connect(ctx.destination);
  const drone = [130.8, 196].map(f => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f; g.gain.value = .025;
    o.connect(g).connect(master); o.start(); return o;
  });
  const beat = setInterval(() => {
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .12), ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * .02));
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = buf; f.type = 'bandpass'; f.frequency.value = 700; g.gain.value = .25;
    n.connect(f).connect(g).connect(master); n.start();
  }, 600);
  S.amb = { master, drone, beat };
}
function stopAmbience() {
  if (!S.amb) return;
  clearInterval(S.amb.beat);
  S.amb.drone.forEach(o => { try { o.stop(); } catch { /* already stopped */ } });
  S.amb = null;
}
function analyserFor(token) {
  const stream = token === S.token ? S.local : S.peers.get(token)?.stream;
  if (!stream) return null;
  if (S.analysers.has(stream.id)) return S.analysers.get(stream.id);
  try {
    const an = audioCtx().createAnalyser();
    an.fftSize = 64;
    an._buf = new Uint8Array(an.frequencyBinCount);
    audioCtx().createMediaStreamSource(stream).connect(an);
    S.analysers.set(stream.id, an);
    return an;
  } catch { return null; }
}

/* ---------- toasts and modal ---------- */
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 3400);
}
function modal(html, { dismiss = true, full = false } = {}) {
  S.modalDismiss = dismiss;
  S.modalReturn = S.modalReturn || document.activeElement;
  $('#modal-root').innerHTML = `<div class="scrim" data-scrim><div class="sheet${full ? ' full' : ''}" role="dialog" aria-modal="true" tabindex="-1">${html}</div></div>`;
  // 29. Focus moves into the pop-up (to its title area), so screen readers and keyboards start there.
  const sh = $('#modal-root .sheet'), h = sh?.querySelector('h2, h3');
  if (h) { const id = 'mt' + Date.now(); h.id = id; sh.setAttribute('aria-labelledby', id); }
  if (!sh?.contains(document.activeElement)) sh?.focus({ preventScroll: true });
}
function closeModal() {
  if (S.micTesting) { S.micTesting = false; applyMic(); }
  $('#modal-root').innerHTML = '';
  S.form = null;
  // Focus goes back to what opened the pop-up.
  const back = S.modalReturn; S.modalReturn = null;
  if (back?.isConnected && back.focus) back.focus({ preventScroll: true });
}

/* ---------- screens ---------- */
function show(id) {
  const was = ['boot', 'join', 'lobby', 'table'].find(s => !$('#screen-' + s).hidden);
  const apply = () => {
    ['boot', 'join', 'lobby', 'table'].forEach(s => { $('#screen-' + s).hidden = s !== id; });
    document.body.classList.toggle('on-table', id === 'table');
    if (id !== 'table' && document.documentElement.classList.contains('tv')) tvMode(false);
    $('#mechip').hidden = !S.named || id === 'boot';
    if (was !== id) window.scrollTo(0, 0);
  };
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // A hidden tab (Mehfil in the background) has nothing to animate, and its transition would wait until it is shown again.
  if (was && was !== id && was !== 'boot' && document.startViewTransition && !calm && document.visibilityState === 'visible') {
    // The browser snapshots the old screen, then runs apply() and cross-fades to the new one.
    // A second screen change can cancel this fade; that is fine (the screen still changes), so ignore it.
    // 3. Going into a table slides in from the right; coming back slides the other way.
    document.documentElement.dataset.nav = id === 'table' ? 'fwd' : 'back';
    const vt = document.startViewTransition(apply);
    [vt.ready, vt.finished, vt.updateCallbackDone].forEach(p => p?.catch(() => {}));
  } else apply();
}
function renderMe() {
  const btn = $('#mechip');
  if (!S.me || !S.named) { btn.hidden = true; return; }
  btn.hidden = false;
  btn.innerHTML = `${av(S.me)}<span>${esc(S.me.name)}</span>`;
  const tab = $('#tab-me'); if (tab) tab.innerHTML = av(S.me); // your photo is the Profile tab, like Instagram
}

// A photo that fails to load falls back to the initials picture (one listener, so no inline scripts are needed).
document.addEventListener('error', e => {
  const i = e.target;
  if (i && i.tagName === 'IMG' && i.dataset.seed && !i.dataset.fb) { i.dataset.fb = '1'; i.src = dice(i.dataset.seed); }
}, true);
function av(p, extra = '') {
  const seed = p?.name || p?.defaultSeed || 'Mehfil';
  const src = (!S.lowData && p?.photo) || dice(seed);
  return `<span class="av ${extra}"><img src="${esc(src)}" alt="" loading="lazy" decoding="async" data-seed="${esc(seed)}"></span>`;
}

/* ---------- socket ---------- */
// Opened with no internet, the live-connection library may not load: use a stand-in so the page still works.
const socket = typeof io === 'function' ? io({ transports: ['websocket', 'polling'], autoConnect: false }) : { on() {}, emit() {}, connect() {}, connected: false };
if (!navigator.onLine || typeof io !== 'function') {
  $('#netbar').textContent = "You're offline. Mehfil will reconnect when you're back.";
  $('#netbar').hidden = false;
}
if (typeof io !== 'function') window.addEventListener('online', () => location.reload());
// Still loading after a few seconds (or no internet at all): offer Party mode, which needs nothing from the server.
setTimeout(() => { if (!$('#screen-boot').hidden) $('#boot-party').hidden = false; }, navigator.onLine && typeof io === 'function' ? 4000 : 0);
// Actions wait here until the server has answered "hello" (it needs to know who is asking first).
S.ready = false; S.outbox = [];
function send(...args) {
  if (S.ready) socket.emit(...args);
  else S.outbox.push(args);
}
function flushOutbox() {
  S.ready = true;
  const queued = S.outbox.splice(0);
  queued.forEach(args => socket.emit(...args));
}
// 25. Connection: a spinner while reconnecting, then "Back online" for a moment. Your seat is kept by the server.
socket.on('connect', () => {
  const bar = $('#netbar');
  if (S.wasDown) {
    bar.textContent = 'Back online ✓'; bar.classList.add('ok'); bar.hidden = false;
    setTimeout(() => { bar.hidden = true; bar.classList.remove('ok'); }, 1500);
  } else bar.hidden = true;
  S.wasDown = false;
  socket.emit('hello', { secret: S.secret, keep: store.get('ak-keep') || undefined });
});
socket.on('disconnect', () => {
  S.ready = false; S.wasDown = true;
  const bar = $('#netbar');
  bar.innerHTML = '<span class="spin" aria-hidden="true"></span>' + (navigator.onLine ? (S.table ? 'Reconnecting… your seat is kept' : 'Reconnecting…') : "You're offline. Mehfil will reconnect when you're back.");
  bar.classList.remove('ok'); bar.hidden = false;
});
socket.on('keep', k => { if (typeof k === 'string') store.set('ak-keep', k); });
socket.on('me', m => {
  if (m.secret) { S.secret = m.secret; store.set('ak-secret', m.secret); }
  S.token = m.token; store.set('ak-token', m.token);
  if (m.keep) store.set('ak-keep', m.keep);
  // The server restarted and lost photos: send mine back from this device.
  if (m.needPhoto && store.get('ak-photo')) setTimeout(() => send('photo:restore', { photo: store.get('ak-photo') }), 0);
  setTimeout(flushOutbox, 0);
  S.me = m.profile; S.named = m.named;
  if (!S.named) store.set('ak-me', '');
  remember();
  renderMe();
  if (!S.named) { showJoin(); return; }
  if (!S.table) showLobby();
  if (S.pendingCode) { send('table:join', { code: S.pendingCode }); S.pendingCode = null; history.replaceState({}, '', '/'); }
  if (S.pendingHandle) { const h = S.pendingHandle; S.pendingHandle = null; history.replaceState({}, '', '/'); openProfileByHandle(h); }
  if (S.pendingSched) openSchedule();
});
socket.on('profile:saved', m => {
  const editing = S.form?.mode === 'edit';
  S.me = m.profile; S.named = true; renderMe(); closeModal();
  if (editing) toast('Profile saved ✓');
  if (!S.table) showLobby();
  if (S.pendingCode) { send('table:join', { code: S.pendingCode }); S.pendingCode = null; history.replaceState({}, '', '/'); }
  if (S.pendingSched) openSchedule();
});
socket.on('profile:deleted', () => {
  // A deleted profile must not come back from this device: forget the key, the saved copy and the photo.
  ['ak-secret', 'ak-token', 'ak-keep', 'ak-photo', 'ak-me'].forEach(k => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
  S.secret = makeSecret(); store.set('ak-secret', S.secret);
  setTimeout(() => { socket.disconnect(); socket.connect(); }, 50);
  S.named = false; S.me = null; S.table = null; renderMe(); closeModal();
  toast('Your profile was deleted');
  showJoin();
});
socket.on('lobby', d => {
  S.lobby = d; S.lobbySeen = true; remember();
  // 17. Someone you asked about just came online: a note (and a phone notification if allowed).
  const w = watching(), nowOn = new Set(d.people.filter(p => !p.bot && p.online !== false && w.includes(p.token)).map(p => p.token));
  if (S.onlineSeen) nowOn.forEach(tk => {
    if (S.onlineSeen.has(tk)) return;
    const p = d.people.find(x => x.token === tk), msg = `${String(p.name).split(' ')[0]} is online now 🎤`;
    toast(msg);
    try { if (document.hidden && Notification.permission === 'granted') new Notification('Mehfil', { body: msg, icon: '/icon-192.png', tag: 'online-' + tk }); } catch { /* no notifications here */ }
  });
  S.onlineSeen = nowOn;
  // A search on screen is asked again, so who is free / at a table stays current.
  const q = S.found?.q, box = !S.table ? $('#find-q') : $('#inv-q');
  if (q && box && box.value.trim().toLowerCase().replace(/^@/, '') === q) {
    askServer(q, list => { if (S.found?.q === q) { S.found = { q, list }; S.table ? renderInviteList() : renderFindList(); } });
  }
  if (!S.table) renderLobby(); else if (S.sheet === 'singers') renderInviteList();
});
socket.on('table', v => {
  if (!v) { leaveLocal(); return; }
  S.table = v;
  S.offset = v.now - Date.now();
  // Call-style tables (Sing together, or "Everyone talks") start with the mic on.
  const callMode = true; // everyone talks, like a call
  if (S.lastCode !== v.code || S.lastCallMode !== callMode) S.micOn = callMode;
  S.lastCode = v.code; S.lastCallMode = callMode;
  if (S.afterTable) { const toks = S.afterTable; S.afterTable = null; toks.forEach(tk => send('invite', { token: tk })); toast(`Invited ${toks.length} friend${toks.length === 1 ? '' : 's'} 🎤`); }
  // 2 and 12: remember this table and the people at it (for "Back to table" and "Sing again with…").
  const prev = lastTable();
  store.set('ak-last', JSON.stringify({ code: v.code, at: Date.now(), left: false,
    people: prev?.code === v.code && prev.people?.length > v.members.filter(m => !m.bot).length - 1 ? prev.people : v.members.filter(m => !m.bot && m.token !== S.token).slice(0, 5).map(m => ({ token: m.token, name: m.name })) }));
  show('table');
  renderTable();
  // Voices connect at once; the mic joins the call when the person allows it (so a slow answer to the mic question,
  // or "no", never leaves someone unable to hear the table).
  ensureMic(); S.iceReady.then(syncPeers);
});
socket.on('chat', ({ table, msg }) => {
  if (!S.table || S.table.code !== table) return;
  if (!S.table.chat.some(m => m.id === msg.id)) S.table.chat.push(msg);
  if (S.sheet !== 'chat' && msg.from !== S.token) S.unread++;
  renderChatLog();
  renderDock();
});
socket.on('react', ({ from, emoji }) => floatEmoji(emoji, from));
socket.on('me:update', p => { S.me = p; remember(); renderMe(); if (!S.table) renderLobby(); });
socket.on('badge', b => {
  const el = document.createElement('div');
  el.className = 'badgepop';
  el.innerHTML = `<span>🏅</span><b>New badge</b><small>${esc(b)}</small>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
  confetti();
  chime([659, 784, 988, 1319]);
});
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.installPrompt = e; if (!S.table) renderLobby(); });
// 27. From the second visit on, home offers "Add Mehfil to your home screen" (iPhone: how to do it in Safari).
S.visits = (Number(store.get('ak-visits')) || 0) + 1; store.set('ak-visits', String(S.visits));
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
const installed = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
// 23. A full table: offer the other open tables (or a new table of your own) instead of a dead end.
socket.on('toast', m => {
  if (S.table || !/full|Too many listeners/i.test(String(m))) return toast(m);
  const others = S.lobby.tables.filter(t => t.count < t.max).slice(0, 4);
  modal(`<h3>That table is full</h3><p class="muted">${esc(m)}. Try another table, or start your own and invite friends.</p>
    ${others.length ? `<div class="tlist">${others.map(tableCard).join('')}</div>` : ''}
    <div class="row"><button class="btn btn-primary" data-act="start-game-close">🎤 Start a table</button><button class="btn btn-text" data-act="close">Close</button></div>`);
});
socket.on('invite', inv => {
  S.invites.push(inv);
  if (S.invites.length === 1) renderInvite();
  chime([660, 880]);
});
socket.on('invite:sent', ({ toToken }) => { S.sent.add(toToken); if (!S.table) renderLobby(); });
socket.on('invite:gone', ({ fromToken, toToken }) => {
  // An invite to me that ran out before I answered goes to the bell, so I can invite them back.
  const gone = S.invites.find(i => i.fromToken === fromToken);
  if (gone) { S.missed = [{ token: fromToken, name: gone.name, photo: gone.photo, defaultSeed: gone.defaultSeed, at: Date.now() }, ...(S.missed || []).filter(m => m.token !== fromToken)].slice(0, 10); renderBell(); }
  S.invites = S.invites.filter(i => i.fromToken !== fromToken);
  S.sent.delete(toToken);
  if ($('#modal-root .invite-sheet')) closeModal();
  if (S.invites.length) renderInvite();
  if (!S.table) renderLobby();
});
socket.on('hints', h => { S.hints = h; renderAction(); toast('Hints are shown below. They cost 5 points.'); });
socket.on('kicked', () => { toast('You were removed by the host'); leaveLocal(); });
socket.on('rtc', ({ from, data }) => handleRtc(from, data));

/* ---------- navigation ---------- */
// Each song starts with the letter the last one ended on (and the chain loops back to the start).
const DEMO = [['Riya Sharma', 'Raat Suhani', 'N'], ['Aarav Mehta', 'Nadiya Kinare', 'R'], ['Sneha Iyer', 'Rang Rang', 'G'],
  ['Kabir Malhotra', 'Gunguna Do', 'D'], ['Meera Kapoor', 'Dhoop Ki Chadar', 'R']];
let demoI = 0;
function demoStep() {
  const el = $('#demo-card');
  if (!el || $('#screen-join').hidden || document.hidden) return;
  const [who, song, next] = DEMO[demoI++ % DEMO.length];
  el.innerHTML = `${av({ name: who })}<div class="dc-text"><small>${esc(who.split(' ')[0])} sings</small><b><span class="first">${esc(song[0])}</span>${esc(song.slice(1))}</b></div>
    <div class="dc-next"><small>next</small><span>${next}</span></div>`;
  // Slide the next card in with the Web Animations API: no forced layout (the old restart trick cost one every 2.2 s).
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    el.animate?.([{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
}
setInterval(demoStep, 2200);
// Welcome cards on the sign-up screen: swipe, tap a dot, or let them turn every 5 s until touched.
const introTrack = $('#intro-track');
const introGo = i => introTrack && introTrack.scrollTo({ left: introTrack.clientWidth * i, behavior: 'smooth' });
if (introTrack) {
  let dotsRaf = 0; // the dots update once per frame while the cards scroll, not on every scroll event
  introTrack.addEventListener('scroll', () => {
    if (dotsRaf) return;
    dotsRaf = requestAnimationFrame(() => {
      dotsRaf = 0;
      const i = Math.round(introTrack.scrollLeft / Math.max(1, introTrack.clientWidth));
      $$('#intro-dots button').forEach((b, k) => b.classList.toggle('on', k === i));
    });
  }, { passive: true });
  ['pointerdown', 'touchstart', 'wheel'].forEach(ev => introTrack.addEventListener(ev, () => { S.introTouched = true; }, { passive: true }));
  setInterval(() => {
    if (S.introTouched || $('#screen-join').hidden) return;
    const i = Math.round(introTrack.scrollLeft / Math.max(1, introTrack.clientWidth));
    introGo((i + 1) % 3);
  }, 5000);
}

function showJoin() {
  const already = !$('#screen-join').hidden && S.form?.mode === 'create';
  show('join');
  const note = $('#join-invite');
  note.hidden = !S.pendingCode;
  if (S.pendingCode) note.textContent = `🎤 You're invited to table ${S.pendingCode}. Type your name to join.`;
  if (S.pendingSched) { note.hidden = false; note.textContent = `📅 You're invited to @${S.pendingSched.h}'s mehfil. Type your name to see when it starts.`; }
  if (already) return;
  demoStep();
  renderProfileForm('#form-join', { mode: 'create' });
  setTimeout(() => $('#form-join [data-f=name]')?.focus(), 50);
}
function showLobby() {
  show('lobby');
  renderLobby();
  loadBoard();
}
const lastTable = () => { try { return JSON.parse(store.get('ak-last') || 'null'); } catch { return null; } };
function leaveLocal() {
  keepAwake(false);
  document.body.classList.remove('myturn');
  const lt = lastTable(); if (lt) { lt.left = true; lt.at = Date.now(); store.set('ak-last', JSON.stringify(lt)); }
  if (S.updateReady) { location.reload(); return; } // a newer Mehfil is waiting
  S.table = null;
  S.lastCode = null;
  replayDrop();
  closeAllPeers();
  if (S.camOn) camOff(false);
  syncVideos();
  S.lyricIdx = -1;
  stopAmbience();
  S.seenTrail = undefined;
  if (S.local) { S.local.getTracks().forEach(t => t.stop()); S.local = null; S.micPromise = null; }
  closeModal();
  if (S.named) showLobby(); else showJoin();
}
function loadBoard() {
  fetch('/leaderboard').then(r => r.json()).then(j => { S.board = j.rows; S.boardAll = j.all || []; renderBoard(); }).catch(() => {});
}
setInterval(() => { if (!S.table && S.named) loadBoard(); }, 60000);

/* ---------- lobby ---------- */
// One round avatar in a row, like Instagram stories. Tap it to open the profile (Invite is there).
function storyHtml(p) {
  const name = String(p.name || p.handle || '').split(' ')[0];
  // The button's spoken name is what it shows (screen readers also hear "AI singer" and whether they are free).
  const where = { free: 'free to sing', playing: 'in a game', jam: 'singing together', room: 'at a table' }[p.status] || '';
  return `<button class="story" data-act="profile" data-arg="${esc(p.token)}">
    <span class="ringed ${p.status === 'free' ? '' : 'busy'}" aria-hidden="true">${av(p)}</span>
    <small>${p.bot ? '<span class="aib" aria-hidden="true">AI</span><span class="sr-only">AI singer </span>' : ''}${esc(name)}${where ? `<span class="sr-only">, ${where}</span>` : ''}</small></button>`;
}
// One open table: type, host, seats, language, and Join.
function tableCard(t) {
  return `<div class="tcard"><div><b>${t.type === 'jam' ? '🎶 Sing together' : '🎤 Antakshari'}</b><small>${esc(t.host)} · ${t.count}/${t.max}${t.lang ? ' · ' + esc(t.lang) : ''}${t.state === 'playing' ? ' · game on' : ''}</small></div><button class="btn btn-line btn-sm" data-act="join-tap" data-arg="${esc(t.code)}">Join</button></div>`;
}
function renderLobby() {
  if (S.table) return;
  document.title = 'Mehfil: Play Antakshari with Friends';
  const first = (S.me?.name || '').split(' ')[0];
  const streak = S.me?.streak || 0;
  $('#hello').innerHTML = first ? esc(`Namaste, ${first} 👋`) + (streak >= 2 ? ` <span class="streak">🔥 ${streak} days</span>` : '') : '';
  const d = S.me?.daily, extra = [];
  // 22. Daily challenge with the streak counter: what you have, and what tomorrow keeps alive.
  if (d) extra.push(d.done ? `<div class="daily done">🎯 Daily challenge done ✓ · ${streak >= 1 ? `🔥 ${streak}-day streak, come back tomorrow for ${streak + 1}` : 'new letter tomorrow'}</div>`
    : `<button class="daily" data-act="daily">🎯 Daily challenge: sing a <b>${esc(d.letter)}</b> song${streak >= 2 ? `<small>🔥 Keep your ${streak}-day streak</small>` : ''}</button>`);
  if ((S.me?.sung || 0) >= 1 && !S.me?.photo && store.get('ak-photo-nudge') !== 'off')
    extra.push('<div class="nudge">📸 Add a photo so friends know you <button class="btn btn-text btn-sm" data-act="edit-profile">Add</button><button class="ico" data-act="nudge-off" aria-label="Not now">✕</button></div>');
  // 2. Closed the app by mistake? Back to the table you were at (for 10 minutes).
  const lt = lastTable();
  // 12. Just left a table with friends: invite them all to a new one in one tap (for 2 hours).
  if (lt && lt.left && lt.people?.length && Date.now() - lt.at < 7200000) extra.push(`<button class="daily" data-act="sing-again">🔁 Sing again with <b>${esc(lt.people.map(p => String(p.name).split(' ')[0]).slice(0, 3).join(', '))}</b>${lt.people.length > 3 ? ' and more' : ''}</button>`);
  if (lt && !lt.left && Date.now() - lt.at < 600000) extra.unshift(`<button class="daily backto" data-act="join-tap" data-arg="${esc(lt.code)}">↩ Back to table <b>${esc(lt.code)}</b></button>`);
  // 17. People you follow, and what they are doing now (up to 2 lines; Join or Invite right there).
  const fol = S.lobby.people.filter(p => p.followed && !p.bot).slice(0, 2);
  if (fol.length) extra.push('<div class="feed">' + fol.map(p => {
    const first = esc(String(p.name).split(' ')[0]);
    const line = p.status === 'free' ? `<b>${first}</b> is online` : p.tableCode ? `<b>${first}</b> is ${p.status === 'playing' ? 'in a game' : 'at a table'}` : `<b>${first}</b> is singing`;
    const btn = p.status === 'free' ? (S.sent.has(p.token) ? '<span class="pstate">Invited</span>' : `<button class="btn btn-text btn-sm" data-act="req" data-arg="${esc(p.token)}">Invite</button>`)
      : p.tableCode ? `<button class="btn btn-text btn-sm" data-act="join-tap" data-arg="${esc(p.tableCode)}">Join</button>` : '';
    return `<div class="feed-row">${av(p)}<span>${line}</span>${btn}</div>`;
  }).join('') + '</div>');
  if (S.visits >= 2 && !installed() && store.get('ak-install') !== 'off' && (S.installPrompt || isIos))
    extra.push(`<div class="nudge installbar">📲 ${S.installPrompt ? 'Add Mehfil to your home screen' : 'Add to home screen: tap Share, then "Add to Home Screen"'}
      ${S.installPrompt ? '<button class="btn btn-text btn-sm" data-act="install">Add</button>' : ''}<button class="ico" data-act="install-off" aria-label="Not now">✕</button></div>`);
  $('#home-extra').innerHTML = extra.join('');
  // Open tables: only shown when there are some.
  // 8. No open tables: a friendly line with a way to start one, never an empty box.
  $('#tables-card').hidden = !S.lobbySeen && !S.lobby.tables.length;
  $('#lobby-tables').innerHTML = !S.lobby.tables.length
    ? '<div class="empty-line"><span>No open tables right now.</span><button class="btn btn-text btn-sm" data-act="start-game">Start one</button></div>'
    : S.lobby.tables.slice(0, 1).map(tableCard).join('')
    + (S.lobby.tables.length > 1 ? `<button class="btn btn-text btn-sm" data-act="all-tables">See all ${S.lobby.tablesTotal || S.lobby.tables.length} tables</button>` : '');
  // Only real people: AI singers can't make a sound, so they live only in Practice.
  const humans = S.lobby.people.filter(p => !p.bot);
  // One row: friends who are online first (green ring), then everyone else.
  $('#friends-card').hidden = true;
  // The server sends a short list (friends, up to 30 others) and the real total online.
  const online = Math.max(S.lobby.online || 0, humans.length);
  $('#singers-title').innerHTML = online ? `<span class="dot"></span>Singers online <span class="muted">· ${online.toLocaleString('en-IN')}</span>` : 'Singers';
  $('#online-count').textContent = online ? `· ${online.toLocaleString('en-IN')}` : '';
  $('#stories').innerHTML = humans.length
    ? humans.slice(0, 30).map(storyHtml).join('')
    : '<p class="muted">No friends online right now. Use "Play with friends" to invite one.</p>';
  // 2. Until the server's first list arrives, grey placeholder circles hold the row's place (no blank gap).
  const row = humans.slice(0, 30);
  $('#ai-people').innerHTML = row.length ? row.map(storyHtml).join('')
    : !S.lobbySeen ? '<span class="skel-story"></span>'.repeat(6) : '<p class="muted">Nobody else is online yet. Tap Play with friends and invite them on WhatsApp.</p>';
  renderFindList();
}
// Find a friend on home: people online whose name or @username matches. Free: Invite. At an open table: Join.
function renderFindList() {
  const box = $('#find-list'); if (!box || $('#find').hidden) return;
  const q = ($('#find-q')?.value || '').trim().toLowerCase().replace(/^@/, '');
  // With a name typed, the server searches everyone online (the home list is only a short one).
  const list = q && S.found?.q === q ? S.found.list : S.lobby.people
    .filter(p => !q || (p.name + ' ' + p.handle).toLowerCase().includes(q))
    .sort((a, b) => (a.bot ? 1 : 0) - (b.bot ? 1 : 0))
    .slice(0, q ? 8 : 5);
  box.innerHTML = list.length ? list.map(p => {
    let act;
    if (p.status === 'free') act = S.sent.has(p.token) ? '<span class="pstate">Invited</span>' : `<button class="btn btn-line btn-sm" data-act="req" data-arg="${esc(p.token)}">Invite</button>`;
    else if (p.tableCode) act = `<button class="btn btn-line btn-sm" data-act="join-tap" data-arg="${esc(p.tableCode)}">Join</button>`;
    else act = '<span class="pstate">Busy</span>';
    const where = p.status === 'free' ? 'Free to sing' : p.tableCode ? (p.tableType === 'jam' ? 'Singing together' : p.status === 'playing' ? 'In a game · join to listen' : 'At a table') : 'At a private table';
    return `<div class="mrow">${av(p, p.status === 'free' ? 'on' : 'away')}<div class="who"><div class="nm">${esc(p.name)}${p.bot ? '<span class="aib">AI</span>' : ''}</div><div class="role">${p.bot ? 'AI singer' : '@' + esc(p.handle) + ' · ' + where}</div></div>${act}</div>`;
  }).join('') : `<div class="muted inv-empty">${q ? 'No one online with that name. Share your table link so they can join.' : 'No one online yet.'}</div>`;
}
let findTimer = null;
function askServer(q, then) { socket.emit('find', { q }, list => then(Array.isArray(list) ? list : [])); }
document.addEventListener('input', e => {
  if (e.target.id !== 'find-q') return;
  renderFindList();
  clearTimeout(findTimer);
  const q = e.target.value.trim().toLowerCase().replace(/^@/, '');
  if (q) findTimer = setTimeout(() => askServer(q, list => { S.found = { q, list }; renderFindList(); }), 250);
});

function boardHtml() {
  const rows = S.boardTab === 'all' ? (S.boardAll || []) : S.board;
  return rows.length
    ? rows.map((r, i) => `<li class="${i === 0 ? 'top' : ''}"><span>${i === 0 ? '👑' : i + 1 + '.'}</span><b>${esc(r.name)}</b><b>${r.points}</b></li>`).join('')
    : `<li class="board-empty">No scores yet${S.boardTab === 'all' ? '' : ' this week'}. Win a song to be first.</li>`;
}
function renderBoard() {
  const list = $('#modal-root .board-list');
  if (list) list.innerHTML = boardHtml();
}

/* ---------- profile form (create and edit) ---------- */
function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9._]+/g, '.').replace(/^\.+|\.+$/g, ''); }
function toDataUrl(file, size) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight), out = Math.min(size, s);
      const c = document.createElement('canvas'); c.width = c.height = out;
      c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, out, out);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', .82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not an image')); };
    img.src = url;
  });
}
function urlToDataUrl(url) {
  return fetch(url).then(r => r.blob()).then(b => new Promise(res => {
    const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b);
  })).catch(() => null);
}
// mode: 'create' (first profile) or 'edit' (opened from the menu, prefilled)
async function openEditProfile() {
  const me = S.me;
  const draft = { name: me.name, handle: me.handle, city: me.city, bio: me.bio === 'Singing on Antakshari 🎶' ? '' : me.bio,
    defaultSeed: me.defaultSeed, photo: me.photo ? await urlToDataUrl(me.photo) : null, photoChanged: false,
    posts: (await Promise.all((me.posts || []).map(urlToDataUrl))).filter(Boolean), postsChanged: false };
  // 22. Like Instagram: Cancel · Edit profile · Save stay at the top while you scroll the form.
  modal(`<div class="sheethead"><button class="btn btn-text btn-sm" data-act="close">Cancel</button><h3>Edit profile</h3><button class="btn btn-primary btn-sm" data-act="save-profile">Save</button></div><div id="form-edit"></div>`, { dismiss: false, full: true });
  renderProfileForm('#form-edit', { mode: 'edit', draft });
}
function renderProfileForm(sel, opts) {
  const mode = opts.mode;
  const draft = opts.draft || { name: '', handle: '', city: '', bio: '', defaultSeed: DEFAULT_SEEDS[Math.floor(Math.random() * DEFAULT_SEEDS.length)], photo: null, photoChanged: false, posts: [], postsChanged: false };
  S.form = { mode, draft, sel, handleTouched: !!draft.handle, edit: mode === 'edit' };
  const box = $(sel);
  const preview = draft.photo || (mode === 'edit' && !draft.photoChanged ? S.me?.photo : null) || dice(draft.name || 'Mehfil');
  if (mode === 'create') {
    // First visit: only a name. Photo, username, city and bio can be added later in Edit profile.
    box.innerHTML = `
      <div class="join-form">
        <label class="field"><span>What should we call you?</span>
          <input data-f="name" maxlength="20" placeholder="Your name" autocomplete="given-name" enterkeyhint="go" value="${esc(draft.name)}"></label>
        <button class="btn btn-primary btn-block btn-lg" data-act="save-profile">Let's sing →</button>
        <p class="fine">You can add a photo and more later from your profile.</p>
      </div>`;
    const nameIn = $(sel + ' [data-f=name]');
    nameIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); saveProfile(); } };
    return;
  }
  box.innerHTML = `
    <div class="photopick">
      <span class="ringed"><span class="av"><img data-preview src="${esc(preview)}" alt=""></span></span>
      <div class="pickrow">
        <label class="btn btn-line btn-sm">📷 Upload photo<input type="file" accept="image/*" hidden data-pick="photo"></label>
        <label class="btn btn-line btn-sm">🤳 Selfie<input type="file" accept="image/*" capture="user" hidden data-pick="photo"></label>
        ${draft.photo ? '<button class="btn btn-text btn-sm" data-act="no-photo">Use an avatar</button>' : ''}
      </div>
    </div>
    <label class="field"><span>Name *</span><input data-f="name" maxlength="20" placeholder="Your name" autocomplete="off" value="${esc(draft.name)}"></label>
    <label class="field"><span>Username</span><input data-f="handle" maxlength="24" placeholder="Filled in from your name" autocomplete="off" value="${esc(draft.handle)}"></label>
    <label class="field"><span>City</span><input data-f="city" maxlength="30" placeholder="Your city" autocomplete="off" value="${esc(draft.city)}"></label>
    <label class="field"><span>Bio</span><textarea data-f="bio" maxlength="120" rows="2" placeholder="A line about you (optional)">${esc(draft.bio)}</textarea></label>
    <span class="lbl">Your photos (optional, up to ${MAX_POSTS})</span>
    <div class="pgrid">${draft.posts.map((p, i) => `<div class="tile"><img src="${esc(p)}" alt=""><button type="button" class="rm" data-act="rm-post" data-arg="${i}" aria-label="Remove photo">✕</button></div>`).join('')}
      ${draft.posts.length < MAX_POSTS ? '<label class="tile add">＋ Add<input type="file" accept="image/*" multiple hidden data-pick="post"></label>' : ''}</div>
    ${mode === 'edit' ? `<div class="row" style="margin-top:12px"><button class="btn btn-text btn-sm" data-act="delete-profile">Delete my profile</button></div>` : `<button class="btn btn-primary btn-block" data-act="save-profile">Create profile & enter →</button>`}
    <p class="fine">Usernames and photos are public. Don't share phone numbers or addresses here.</p>`;
}
document.addEventListener('input', e => {
  const f = e.target.dataset.f;
  if (!f || !S.form) return;
  const d = S.form.draft;
  d[f] = e.target.value;
  if (f === 'handle') S.form.handleTouched = true;
  if (f === 'name' && !S.form.handleTouched && !S.form.edit) {
    d.handle = slug(e.target.value);
    const h = $(S.form.sel + ' [data-f=handle]'); if (h) h.value = d.handle;
  }
  // The avatar shows the initials of the name as it is typed.
  if (f === 'name' && !d.photo) { const img = $(S.form.sel + ' [data-preview]'); if (img) img.src = dice(e.target.value || 'Mehfil'); }
});
document.addEventListener('change', async e => {
  const kind = e.target.dataset.pick;
  if (!kind || !S.form) return;
  const files = [...e.target.files];
  if (!files.length) return;
  const d = S.form.draft;
  try {
    if (kind === 'photo') { d.photo = await toDataUrl(files[0], 320); d.photoChanged = true; }
    else { d.posts = d.posts.concat(await Promise.all(files.slice(0, MAX_POSTS - d.posts.length).map(f => toDataUrl(f, 720)))); d.postsChanged = true; }
  } catch { toast("Couldn't read that picture, try another one"); }
  renderProfileForm(S.form.sel, { mode: S.form.mode, draft: d });
});

/* ---------- invites ---------- */
function renderInvite() {
  const inv = S.invites[0];
  if (!inv) return closeModal();
  modal(`<div class="invite-sheet"><div class="av" style="width:84px;height:84px;margin:0 auto 10px">${`<img src="${esc(inv.photo || dice(inv.defaultSeed || 'Mehfil'))}" alt="" style="width:100%;height:100%;object-fit:cover">`}</div>
    <h3>${esc(inv.name)} wants to sing with you!</h3>
    <p>${inv.table ? 'They have a table open. You will join it.' : 'Start a table together.'}</p>
    <div class="row"><button class="btn btn-line" data-act="invite-no" data-arg="${esc(inv.fromToken)}">Not now</button><button class="btn btn-primary" data-act="invite-yes" data-arg="${esc(inv.fromToken)}">Accept & sing</button></div>
    <div class="countdown"><i style="animation-duration:${inv.ms}ms"></i></div></div>`, { dismiss: false });
}

/* ---------- profile sheet ---------- */
function openProfileByHandle(h) {
  const p = S.lobby.people.find(x => x.handle === h);
  if (p) return openProfile(p.token);
  // Not in the short home list: ask the server about everyone online.
  askServer(h, list => {
    const q = list.find(x => x.handle === h);
    if (!q) return toast(`@${h} is not online right now`);
    S.lobby.people.push(q);
    openProfile(q.token);
  });
}
function openProfile(token) {
  const isMe = token === S.token;
  const p = isMe ? S.me : (S.lobby.people.find(x => x.token === token) || S.table?.members.find(m => m.token === token));
  if (!p) return toast('That singer is not around right now');
  const followed = !!p.followed;
  const busy = p.status && p.status !== 'free';
  if (p.bot) {
    const first = esc(p.name.split(' ')[0]);
    return modal(`<div class="av" style="width:96px;height:96px;margin:0 auto 10px"><img src="${esc(p.photo || dice(p.name))}" alt="" style="width:100%;height:100%;object-fit:cover"></div>
      <h3>${esc(p.name)}<span class="aib">AI</span></h3>
      <p class="muted">AI singer${p.city ? ' · 📍 ' + esc(p.city) : ''}</p>
      ${p.bio ? `<p>${esc(p.bio)}</p>` : ''}
      <p class="muted">Shows original Mehfil songs on screen when it is their turn.</p>
      <div class="row"><button class="btn btn-primary" data-act="practice-close">Practice with the computer</button>
        <button class="btn btn-text" data-act="close">Close</button></div>`);
  }
  // Instagram-style profile: photo on the left, numbers on the right, name and bio under, then tabs.
  const rate = p.sung ? Math.round(100 * (p.wins || 0) / Math.max(1, p.sung)) : 0;
  const tab = S.ptab || 'photos';
  const photos = p.posts?.length ? `<div class="pgrid">${p.posts.map(u => `<div class="tile"><img src="${esc(u)}" alt="Photo" data-act="lightbox" data-arg="${esc(u)}"></div>`).join('')}</div>`
    : `<p class="muted pempty">${isMe ? 'Add photos so friends can see you' : 'No photos yet'}</p>`;
  const songs = p.recent?.length ? `<ol class="recent">${p.recent.map(r => `<li><span>${esc(r.s)}</span><small>${new Date(r.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</small></li>`).join('')}</ol>`
    : '<p class="muted pempty">No songs yet</p>';
  const badges = p.badges?.length ? `<div class="badges bgrid">${p.badges.map(bd => { const m = /^(.*?)\s*(\S+)$/u.exec(bd) || [bd, bd, '🏅']; return `<span><i>${esc(m[2])}</i>${esc(m[1])}</span>`; }).join('')}</div>`
    : '<p class="muted pempty">No badges yet. Sing your first song!</p>';
  modal(`<div class="ig">
    <div class="ig-head"><div class="av pav"><img src="${esc(p.photo || dice(p.defaultSeed || 'Mehfil'))}" alt="" style="width:100%;height:100%;object-fit:cover"></div>
      <div class="ig-stats"><div><b>${p.sung ?? 0}</b><span>songs</span></div><div><b>${p.wins ?? 0}</b><span>wins</span></div><div><b>${p.followers ?? 0}</b><span>followers</span></div></div></div>
    <h3 class="ig-name">${esc(p.name)}${p.verified ? '<span class="tick">✓</span>' : ''}</h3>
    <div class="ig-sub">@${esc(p.handle)}${p.city ? ' · ' + esc(p.city) : ''}${p.sung ? ` · ${rate}% wins` : ''}${p.streak >= 2 ? ` · 🔥 ${p.streak} days` : ''}</div>
    ${p.bio ? `<p class="ig-bio">${esc(p.bio)}</p>` : ''}
    ${isMe && p.friendCode ? `<p class="fcode">Friend code <b>${esc(p.friendCode)}</b> <button class="btn btn-text btn-sm" data-act="copy-fcode" data-arg="${esc(p.friendCode)}">Copy</button></p>` : ''}
    <div class="row ig-btns">
      ${isMe ? `<button class="btn btn-primary" data-act="edit-profile">Edit profile</button><button class="btn btn-line" data-act="copy-profile">Share profile</button>`
        : `${!busy && !S.sent.has(token) && !S.table ? `<button class="btn btn-primary" data-act="req" data-arg="${esc(token)}">Invite to sing</button>` : ''}
           <button class="btn btn-line" data-act="follow" data-arg="${esc(token)}">${followed ? 'Following ✓' : 'Follow'}</button>`}
    </div>
    <div class="ptabs" role="tablist">${[['photos', 'Photos'], ['songs', 'Songs'], ['badges', 'Badges']].map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-act="ptab" data-arg="${k}|${esc(token)}">${l}</button>`).join('')}</div>
    <div class="ptab-body">${tab === 'songs' ? songs : tab === 'badges' ? badges : photos}</div>
    <div class="row ig-foot">
      <button class="btn btn-text btn-sm" data-act="close">Close</button>
      ${isMe ? `<button class="btn btn-text btn-sm" data-act="big-text">Aa ${S.big ? 'Normal text' : 'Bigger text'}</button><button class="btn btn-text btn-sm" data-act="ui-lang">🌐 ${{ en: 'English', hi: 'हिन्दी', mr: 'मराठी' }[S.uiLang]}</button>`
        : `<button class="btn btn-text btn-sm" data-act="ping" data-arg="${esc(token)}">${watching().includes(token) ? '🔕 Stop online alerts' : '🔔 Tell me when online'}</button><button class="btn btn-text btn-sm" data-act="block" data-arg="${esc(token)}">Block</button><button class="btn btn-text btn-sm" data-act="report" data-arg="${esc(token)}">Report</button>`}
    </div></div>`);
  countUp();
}

/* ---------- table ---------- */
const callModeOf = () => true; // everyone talks, like a call
const turnName = v => v.members.find(m => m.token === v.turn)?.name || '';
const myMember = v => v.members.find(m => m.token === S.token);

function renderTable() {
  if (S.table?.code) document.title = `Table ${S.table.code} · Mehfil`;
  const v = S.table;
  if (!v) return;
  $('#t-type').textContent = v.type === 'jam' ? '🎶 Sing together' : '🎤 Antakshari';
  $('#t-code').textContent = v.code;
  $('#t-tap').hidden = !S.audioBlocked;
  // Start shows only when it can be pressed; alone, the box below explains how to get a second singer.
  const st = $('#t-start');
  st.hidden = !(v.isHost && v.type === 'game' && v.state !== 'playing' && v.members.length >= 2);
  st.textContent = v.state === 'over' ? 'Play again' : 'Start game';
  // A new turn of mine starts with empty boxes (nothing left over from an earlier turn).
  if (v.type === 'game' && v.state === 'playing' && v.turn === S.token && v.turn + ':' + v.trail.length !== S.lastTurnKey) {
    S.draft = {}; S.pickedLetter = null; S.showWords = false; S.dedic = null;
  }
  // Your turn: a smaller stage, so the letter, time, song box and Done fit one phone screen.
  document.body.classList.toggle('myturn', v.type === 'game' && v.state === 'playing' && v.turn === S.token && !v.verifying);
  replayWatch(v);
  renderStage();
  renderAction();
  renderSheet();
  renderDock();
  if (v.state === 'over' && S.overShown !== v.code + ':' + v.trail.length) {
    S.overShown = v.code + ':' + v.trail.length;
    showOver();
  }
  // 15. A 3-2-1 countdown the moment a game starts.
  // (A new game's trail already has its "Game on!" line, so look for songs, not an empty trail.)
  if (v.type === 'game' && v.state === 'playing' && S.lastState && S.lastState !== 'playing' && !v.trail.some(x => x.song)) countdown321();
  S.lastState = v.state;
  const key = v.turn + ':' + v.trail.length;
  if (v.type === 'game' && v.state === 'playing' && key !== S.lastTurnKey) {
    S.lastTurnKey = key;
    if (v.turn === S.token) {
      chime([523, 659, 784]); navigator.vibrate?.([60, 40, 120]);
      yourTurnPop(v);
      S.pickedLetter = null;
      $('#sr').textContent = `Your turn. Sing a song starting with ${v.letter}.`;
      // Bring the song box and the Done button into view, clear of the bottom bar.
      setTimeout(() => $('#t-action')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    }
    // Someone else's turn: back to the top, so the stage and the top bar (code, Leave) are in view.
    if (v.turn !== S.token && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' });
    const botNow = v.members.find(m => m.token === v.turn)?.bot;
    S.singId++;   // stop any line that is still waiting to be spoken
    S.lyricIdx = -1;
  }
  // 61. My song was just accepted: show the points.
  if (S.seenTrail !== undefined && v.trail.length > S.seenTrail) {
    const last = v.trail[v.trail.length - 1];
    if (last && last.song && last.by === S.token) popPoints(last.points, last);
  }
  S.seenTrail = v.trail.length;
  if (S.amb) S.amb.master.gain.value = v.turn ? .15 : .5;
  applyMic();
  applyMuting();
  updateVoiceStatus();
  if (S.camOn && !S.camPending && myMember(v) && !myMember(v).cam) camOff(false);
  syncVideos();
  keepAwake(v.state === 'playing' || v.type === 'jam');
  if (document.documentElement.classList.contains('tv')) renderTvBar();
}

function renderStage() {
  const v = S.table;
  const n = v.members.length, teams = v.settings.teams;
  const seats = v.members.map((m, i) => {
    const ang = (2 * Math.PI * i / Math.max(n, 1)) - Math.PI / 2, R = 44;
    const x = 50 + R * Math.cos(ang), y = 50 + R * Math.sin(ang);
    const isTurn = v.state === 'playing' && m.token === v.turn;
    const out = v.type === 'game' && v.state === 'playing' && m.role === 'singer' && m.lives <= 0;
    const hearts = v.type === 'game' ? `<div class="hearts">${'❤'.repeat(Math.max(0, m.lives))}<span style="opacity:.25">${'❤'.repeat(Math.max(0, v.settings.lives - m.lives))}</span></div>` : '';
    const onStage = v.type === 'jam' && m.isStage;
    return `<div class="seat ${isTurn ? 'turn' : ''} ${out ? 'out' : ''}" style="left:${x}%;top:${y}%" title="${esc(m.name)}"${m.bot ? '' : ` data-tok="${esc(m.token)}"`}>
      <div class="seatav">${av(m)}${m.isHost ? '<span class="crown">👑</span>' : ''}${isTurn || onStage ? '<span class="micb">🎤</span>' : ''}</div>
      <div class="nm">${m.bot ? '<span class="aib">AI</span>' : ''}${esc(m.name.split(' ')[0])}${m.role === 'listener' ? ' · listening' : ''}</div>${hearts}
      ${v.type === 'game' ? `<div class="meta" data-pk="${esc(m.token || m.name)}" data-pts="${m.score}">${m.score} pts${teams && m.team ? ' · ' + m.team : ''}</div>` : ''}</div>`;
  }).join('');
  const verify = v.verifying ? `<div class="verify">
      <p>${voteQuestion(v)} Next letter: <b>${esc(v.verifying.next)}</b></p>
      ${v.verifying.dedic ? `<p class="dedic">💐 for ${v.verifying.dedic === S.token ? 'you' : esc(v.members.find(m => m.token === v.verifying.dedic)?.name.split(' ')[0] || '')}</p>` : ''}
      ${v.verifying.canVote && !v.verifying.myVote ? `<div class="row"><button class="btn btn-line btn-sm" data-act="vote" data-arg="up">👍 Yes</button><button class="btn btn-line btn-sm" data-act="vote" data-arg="down">👎 No</button></div>` : `<p class="muted">${v.verifying.canVote ? 'Thanks, your vote is in' : 'Waiting for the table to vote…'}</p>`}
      ${v.verifying.canVote && !v.verifying.myVote ? '<p class="muted swipehint">or swipe → 👍 · ← 👎</p>' : ''}
      ${replayBtn(v)}
      <div class="counts">👍 ${v.verifying.up} · 👎 ${v.verifying.down}</div></div>` : '';
  let center;
  if (v.type === 'jam') {
    center = `<div><div class="letterlabel">Sing together</div><div class="letter" style="font-size:44px">🎶</div>
      <div class="secs">${v.stage ? `On stage: ${esc(v.members.find(m => m.token === v.stage)?.name || '')}` : 'Take the stage to lead a song'}</div></div>`;
  } else if (v.state === 'playing') {
    const dv = v.settings.lang !== 'en' && v.deva;
    center = `<div><div class="letterlabel">Start with</div>
      <div class="lrow"><div class="eq" id="eq" aria-hidden="true">${'<i></i>'.repeat(16)}</div><div class="letter${S.shownLetter !== v.letter ? ' new' : ''}">${esc(dv ? v.deva : v.letter)}</div>${(dv ? v.letter : v.deva) ? `<div class="deva">${esc(dv ? v.letter : v.deva)}</div>` : ''}</div>
      ${v.tough ? '<div class="tough">💪 Tough letter · +5</div>' : ''}
      <div class="secs" id="secs"></div>
      <div class="secs who">${v.turn === S.token ? 'Your turn' : esc(turnName(v).split(' ')[0]) + ' is singing'}</div>
      <div class="clapbar"><i style="width:${Math.min(100, v.claps * 12)}%"></i></div></div>`;
  } else {
    const winner = v.winnerTeam ? (v.winnerTeam === 'tie' ? 'A tie!' : `Team ${v.winnerTeam} wins`) : `${v.members.find(m => m.token === v.winnerToken)?.name || 'Someone'} wins`;
    center = `<div class="waitmsg"><div class="letterlabel">${v.state === 'over' ? 'Game over' : 'Waiting room'}</div>
      <div class="secs" style="font-size:15px;color:var(--text)">${v.state === 'over' ? `🏆 ${esc(winner)}` : `${v.members.length} in · ${v.members.length < 2 ? 'waiting for more' : 'ready'}`}</div></div>`;
  }
  const teamLine = teams && v.teamTotals ? `<div class="teams"><span>Team A <b>${v.teamTotals.A}</b></span><span>Team B <b>${v.teamTotals.B}</b></span></div>` : '';
  const crowd = v.crowdFav ? `<div class="secs" style="text-align:center;margin-top:6px">🎉 Crowd favourite: ${esc(v.members.find(m => m.token === v.crowdFav)?.name || '')}</div>` : '';
  const ring = v.state === 'playing' && v.type === 'game' ? `<svg class="ring" id="ring" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="ringgrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffc145"/><stop offset="1" stop-color="#ff4f9a"/></linearGradient></defs><circle class="track" cx="50" cy="50" r="47"/><circle class="prog" id="ring-prog" cx="50" cy="50" r="47" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>` : '';
  // A bot's lyrics sit under the stage, one line lit at a time (karaoke).
  // Under the circle: what the bot is singing (title and lyrics), or the last song sung.
  const lyric = v.state === 'playing' && v.botSing
    ? `<div class="lyric" aria-label="Lyrics">${lyricBox(v)}</div>`
    : v.state === 'playing' && v.botSong && v.members.find(m => m.token === v.turn)?.bot ? `<div class="lastsong">🎵 Singing “${esc(v.botSong)}”</div>`
    : v.state === 'playing' ? lastSongLine(v) : '';
  // 14. Who sings next: the next 3 singers in order.
  const nextUp = v.state === 'playing' && v.type === 'game' && (v.upNext || []).length
    ? `<div class="upnext"><span>Next up</span>${v.upNext.map(t => v.members.find(m => m.token === t)).filter(Boolean)
      .map(m => `<span class="un${m.token === S.token ? ' me' : ''}">${av(m)}${m.token === S.token ? 'You' : esc(m.name.split(' ')[0])}</span>`).join('')}</div>` : '';
  // Sur meter: the note being sung, as Sa Re Ga (surTick fills it in, about 12 times a second).
  const sur = v.state === 'playing' && v.type === 'game' ? `<div class="sur" id="sur"${S.surOn ? '' : ' hidden'}><canvas width="240" height="44" aria-hidden="true"></canvas><div class="sur-t"><b>—</b><small>Sur meter</small></div></div>` : '';
  $('#t-stage').innerHTML = `<div class="stage" id="stage"><div class="rug"></div>${ring}<div class="center">${center}</div>${seats}${verify}</div>${lyric}${sur}${nextUp}${teamLine}${crowd}`;
  surTick(true);
  seatCount();
  if (v.state === 'playing' && v.type === 'game') tickOnce();
  S.shownLetter = v.state === 'playing' ? v.letter : null; // 11. the letter pops in only when it changes
}
// 3-2-1, with the line every antakshari in India starts with.
function countdown321() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div');
  el.className = 'cd321'; el.setAttribute('aria-hidden', 'true');
  const dv = S.table && S.table.settings.lang !== 'en';
  el.innerHTML = `<div class="cdbox"><b></b><p class="opener">${dv
    ? 'बैठे बैठे क्या करें, करना है कुछ काम…<br>शुरू करो अंताक्षरी, लेके प्रभु का नाम!'
    : 'Baithe baithe kya karein, karna hai kuch kaam…<br>Shuru karo Antakshari, leke prabhu ka naam!'}</p></div>`;
  document.body.appendChild(el);
  ['3', '2', '1', 'Sing!'].forEach((t, i) => setTimeout(() => {
    const b = document.createElement('b'); b.textContent = t;
    el.querySelector('b')?.replaceWith(b);
    if (i < 3) tickSound(); else chime([523, 784]);
  }, i * 600));
  setTimeout(() => el.remove(), 2900);
}
// 10. "Your turn!" in a big card for a moment, so nobody misses it (it never blocks a tap).
function yourTurnPop(v) {
  // The first singer of a game sees it right after the 3-2-1, not hidden under it.
  if (document.querySelector('.cd321')) { setTimeout(() => { if (S.table?.turn === S.token) yourTurnPop(S.table); }, 2950); return; }
  document.querySelector('.ytpop')?.remove();
  const el = document.createElement('div');
  el.className = 'ytpop'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<small>Your turn</small><b>${esc(v.settings.lang !== 'en' && v.deva ? v.deva : v.letter)}</b><span>${v.tough ? 'A tough letter: 5 more points if you get it' : 'Sing a song starting with this letter'}</span>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1600);
}
// The vote question follows the game's theme, so the table judges the right thing.
function voteQuestion(v) {
  const who = `<b>${esc(v.members.find(m => m.token === v.verifying.singer)?.name.split(' ')[0] || 'the singer')}</b>`;
  const song = `<b>“${esc(v.verifying.song)}”</b>`;
  if (v.settings.theme === 'decade') return `Did ${who} sing ${song}, and is it from the 90s?`;
  if (v.settings.theme === 'actor') return `Did ${who} sing ${song}, a song of the actor they named?`;
  if (v.settings.theme === 'dhun') return `Did ${who} get the tune of ${song} right?`;
  return `Did ${who} sing ${song}?`;
}
// The line under "Your turn": the letter in the table's script, and a short how-to the first time.
function turnLead(v) {
  const dv = v.settings.lang !== 'en' && v.deva;
  const chip = `<span class="chipletter">${esc(dv ? v.deva : v.letter)}</span> ${esc(dv ? '(type ' + v.letter + ')' : v.deva || '')}`;
  const rule = v.settings.theme !== 'classic' ? ` ${esc(v.themeRule || '')}` : '';
  if (store.get('ak-tut') && !v.practice) return `Sing a song starting with ${chip}.${rule}`;
  if (v.practice) return `Sing out loud any song starting with ${chip}, then type its name and press Done. Its last word sets the next letter.${rule}`;
  return `Sing a song that starts with ${chip}, then type its name.${rule}`;
}
// "Last: song by name" under the letter, so the next singer has context.
function lastSongLine(v) {
  const last = [...v.trail].reverse().find(x => x.song);
  if (!last) return '';
  const who = v.members.find(m => m.token === last.by)?.name.split(' ')[0] || 'Someone';
  const to = last.dedic && (last.dedic === S.token ? 'you' : v.members.find(m => m.token === last.dedic)?.name.split(' ')[0]);
  return `<div class="lastsong">Last: “${esc(last.song)}” · ${esc(who)}${to ? ` <span class="dedic">💐 for ${esc(to)}</span>` : ''}</div>`;
}

function tickOnce() {
  const v = S.table;
  if (!v || !v.turnEndsAt) return;
  const left = Math.max(0, v.turnEndsAt - (Date.now() + S.offset));
  // This runs every frame, so each value is written only when it changes (a write is a style or layout update).
  const p = $('#ring-prog'), off = (100 - 100 * left / v.turnMs).toFixed(2);
  if (p && p.dataset.off !== off) { p.dataset.off = off; p.style.strokeDashoffset = off; }
  // 9. The same time left as a ring around the singer's photo.
  const seat = $('#t-stage .seat.turn'), frac = (left / v.turnMs).toFixed(3);
  if (seat && seat.dataset.p !== frac) { seat.dataset.p = frac; seat.style.setProperty('--p', frac); seat.classList.toggle('low', left < 10000); }
  $('#ring')?.classList.toggle('low', left < 10000);
  const s = $('#secs'), txt = Math.ceil(left / 1000) + 's left';
  if (s && s.textContent !== txt) s.textContent = txt;
  const sec = Math.ceil(left / 1000);
  if (v.turn === S.token && !v.verifying && left > 0 && sec <= 5 && sec !== S.tickSec) { S.tickSec = sec; tickSound(); navigator.vibrate?.(40); }
  animateEq(v);
}
// Equaliser bars follow the singer's real voice; a bot's bars move to its hummed tune.
function animateEq(v) {
  const bars = $$('#eq i');
  if (!bars.length) return;
  const singer = v.members.find(m => m.token === v.turn);
  const botSinging = !!(v.botSong && singer?.bot);
  const an = botSinging ? null : analyserFor(v.turn);
  if (an) an.getByteFrequencyData(an._buf);
  const t = performance.now() / 1000;
  bars.forEach((b, i) => {
    const x = botSinging ? Math.abs(Math.sin(t * 6 + i * .7) * Math.sin(t * 2.3 + i * .3)) * .9 : an ? an._buf[i + 1] / 255 : 0;
    const k = x.toFixed(2); // scaleY moves the bar without a layout; 0 = nothing behind the letter while nobody sings
    if (b.dataset.k !== k) { b.dataset.k = k; b.style.transform = `scaleY(${k})`; }
  });
}

function floatEmoji(emoji, from) {
  const stage = $('#stage'); if (!stage) return;
  const name = S.table?.members.find(m => m.token === from)?.name;
  const seat = $$('.seat', stage).find(el => el.title === name);
  // 13. The emoji floats up from the sender's seat with a little drift, and says who sent it.
  const el = document.createElement('span');
  el.className = 'float';
  el.innerHTML = esc(emoji) + (name ? `<small>${esc(name.split(' ')[0])}</small>` : '');
  el.style.left = seat ? seat.style.left : (30 + Math.random() * 40) + '%';
  el.style.top = seat ? seat.style.top : '50%';
  el.style.setProperty('--dx', (Math.random() * 60 - 30).toFixed(0) + 'px');
  stage.appendChild(el);
  setTimeout(() => el.remove(), 2000);
}

// The one box under the stage: says what to do now, nothing more.
function renderAction() {
  const v = S.table, box = $('#t-action');
  if (!v) return;
  const keep = { song: $('#in-song')?.value ?? S.draft.song ?? '' };
  box.classList.remove('yourturn');
  if (v.type === 'jam') {
    const onStage = v.stage && v.members.find(m => m.token === v.stage);
    box.innerHTML = `<div class="act-title">${onStage ? `🎤 On stage: <b>${esc(onStage.name)}</b>` : 'Nobody is on stage yet'}</div>
      ${v.nowPlaying ? `<div class="nowplay">♪ Now singing: <b>${esc(v.nowPlaying.title)}</b> <span class="muted">by ${esc(v.nowPlaying.name)}</span></div>` : ''}
      <form class="queue-row" data-form="queue"><input id="q-in" maxlength="80" placeholder="Add a song to the queue" autocomplete="off" aria-label="Song title"><button class="btn btn-line btn-sm" type="submit">Add</button></form>
      <div class="queue">${v.queue.length ? v.queue.map(q => `<div class="q"><span>${esc(q.title)}</span><small>${esc(q.name)}</small></div>`).join('') : '<div class="muted">The queue is empty</div>'}</div>
      <div class="row"><button class="btn btn-primary btn-sm" data-act="stage">${v.stage === S.token ? 'Step down' : '🎤 Take the stage'}</button><button class="btn btn-line btn-sm" data-act="queue-next">Next song ▶</button></div>
      <div class="row"><button class="btn btn-line btn-sm" data-act="share-wa">${inviteLabel()}</button><button class="btn btn-text btn-sm" data-act="copy">Copy link</button></div>
      ${codeLine(v)}`;
    return;
  }
  if (v.state === 'playing') {
    if (v.turn === S.token && !v.verifying) {
      box.classList.add('yourturn');
      const hint = S.hints && S.hints.letter === v.letter ? `<div class="hints">${S.hints.titles.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : '';
      box.innerHTML = `<div class="act-title">Your turn</div>
        <p class="lead">${turnLead(v)}</p>
        <div class="songrow"><input class="song-in" id="in-song" list="song-list" maxlength="80" placeholder="Song you sang, starting with ${esc(v.letter)}" autocomplete="off" enterkeyhint="done" value="${esc(keep.song)}">
          ${SpeechRec ? '<button class="ico micsay" data-act="say-title" aria-label="Say the song name" title="Say the song name">🎤</button>' : ''}</div>
        <datalist id="song-list"></datalist>
        <div class="nextline" id="next-hint"></div>
        ${hint}
        ${S.showWords && WORDS[v.letter] ? `<div class="hints words" aria-label="Word ideas">${WORDS[v.letter].split(' ').map(w => `<span>${esc(w.replace('_', ' '))}</span>`).join('')}</div>` : ''}
        <div class="row turnrow">
          <button class="btn btn-primary" data-act="song-done">Done</button>
          <button class="ico morebtn" data-act="turn-more" aria-label="More: word ideas, hint, pass, extra time" title="More">⋯</button>
        </div>`;
      const check = () => {
        const s = ($('#in-song')?.value || '').trim(), f = (s.match(/[a-z]/i) || [''])[0].toUpperCase();
        // Suggestions only after 2 letters, so they help with spelling but don't give the answer away.
        const dl = $('#song-list');
        if (dl) dl.innerHTML = s.length >= 2 ? (v.titles || []).filter(t => t.toLowerCase().startsWith(s.toLowerCase()) && t.toLowerCase() !== s.toLowerCase()).slice(0, 6).map(t => `<option value="${esc(t)}"></option>`).join('') : '';
        S.draft = { song: $('#in-song')?.value || '' };
        const hintEl = $('#next-hint');
        if (!hintEl) return;
        // The next letter: the one the singer picked, or the sound of the song's last word.
        const next = S.pickedLetter || nextLetterClient(s.split(/\s+/).pop() || '');
        hintEl.className = 'nextline' + (s && f !== v.letter ? ' warn' : '');
        hintEl.innerHTML = s && f !== v.letter ? `Has to start with <b>${esc(v.letter)}</b>`
          : `Next singer gets <b class="nl">${next ? esc(next) : '…'}</b>${S.pickedLetter ? ' <span class="muted">(your pick)</span>' : ''}`;
      };
      $('#in-song').oninput = check;
      check();
      $('#in-song').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-act=song-done]')?.click(); } };
      if (!keep.song) $('#in-song').focus({ preventScroll: true });
      return;
    }
    if (v.verifying) {
      box.innerHTML = `<div class="act-title">${v.verifying.singer === S.token ? 'The table is voting on your song…' : 'Vote on the song above'}</div>`;
      return;
    }
    const listener = myMember(v)?.role === 'listener';
    const botSinging = v.members.find(m => m.token === v.turn)?.bot;
    box.innerHTML = `<div class="act-title">${listener ? 'Listening 🎧 · you sing next round' : 'Listen and cheer 👏'}</div>
      <p class="muted dbltip">Double-tap the stage to clap</p>
      ${v.practice ? '<p class="tip">🎓 Practice tip: when a song shows up for the vote, tap 👍 if it is right. Your turn comes next.</p>' : ''}
      ${botSinging && v.isHost ? '<button class="btn btn-line btn-sm" data-act="skip-bot">Skip ⏭</button>' : ''}`;
    return;
  }
  if (v.state === 'over') {
    box.innerHTML = `<div class="act-title">${v.isHost ? 'Game over. Play again ↑' : 'Game over'}</div>
      ${v.isHost ? '' : '<button class="btn btn-line btn-sm" data-act="rematch">Ask for a rematch 🔁</button>'}`;
    return;
  }
  if (!v.isHost) {
    box.innerHTML = `<div class="act-title">Waiting for the host to start</div>`;
    return;
  }
  // Waiting room for the host. Alone: sharing is the one primary action.
  // With 2 or more: Start game (at the top) is the primary, so these become secondary.
  const alone = v.members.length < 2;
  box.innerHTML = `<div class="act-title">${alone ? 'Who is singing?' : `${v.members.length} in. Press Start ↑`}</div>
    <div class="row">
      <button class="btn ${alone ? 'btn-primary' : 'btn-line'}" data-act="share-wa">${inviteLabel()}</button>
    </div>
    ${codeLine(v)}
    <div class="row"><button class="btn btn-text btn-sm" data-act="invite-name">Invite by name</button><button class="btn btn-text btn-sm" data-act="copy">Copy link</button></div>
    <button class="chip privchip ${v.settings.private ? 'on' : ''}" data-act="toggle-private" aria-pressed="${!!v.settings.private}">🔒 Private ${v.settings.private ? '· on' : '· off'}</button>
    <p class="muted setnote">${v.settings.private ? 'Only people with your link or code can join. Hidden from Open tables.' : 'Anyone can join from Open tables. Turn on for family and friends.'}</p>
    <button class="btn btn-text btn-sm" data-act="plan">📅 Plan a mehfil for later</button>`;
}
// The table's code, big enough to read out over a call, with Copy (friends type it in "Have a code?").
const codeLine = v => `<div class="tcode"><span>Table code</span><b>${esc(v.code)}</b><button class="btn btn-text btn-sm" data-act="copy-code">Copy</button></div>`;
// Small typo distance between two names (Levenshtein), and the closest known title within 2 changes.
function typoDist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function closeTitle(song, titles) {
  const s = song.trim().toLowerCase().replace(/\s+/g, ' ');
  if (s.length < 4 || titles.some(t => t.toLowerCase() === s)) return null;
  let best = null, bd = 3;
  for (const t of titles) { const d = typoDist(s, t.toLowerCase()); if (d > 0 && d < bd) { bd = d; best = t; } }
  return best;
}
// 8. Swipe the vote card: right for 👍, left for 👎.
(() => {
  let x0 = null, y0 = null;
  document.addEventListener('touchstart', e => { if (e.target.closest?.('.verify')) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } else x0 = null; }, { passive: true });
  document.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    const v = S.table?.verifying;
    if (!v || !v.canVote || v.myVote || Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
    navigator.vibrate?.(15);
    send('vote', { vote: dx > 0 ? 'up' : 'down' });
    toast(dx > 0 ? '👍 Voted yes' : '👎 Voted no');
  }, { passive: true });
})();
// 9. The screen stays on during a game (the phone would lock mid-turn otherwise).
async function keepAwake(on) {
  if (!('wakeLock' in navigator)) return;
  S.wantAwake = on;
  try {
    if (on && !S.wake && document.visibilityState === 'visible') { S.wake = await navigator.wakeLock.request('screen'); S.wake.addEventListener('release', () => { S.wake = null; }); }
    if (!on && S.wake) { await S.wake.release(); S.wake = null; }
  } catch { /* the browser said no (battery saver): fine */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (S.wantAwake) keepAwake(true);
  // Back from a phone call or another app: iPhones pause the sound, so start it again.
  if (S.table) {
    S.actx?.resume?.();
    S.peers.forEach(p => { if (p.audio.srcObject) p.audio.play().catch(() => { S.audioBlocked = true; renderTable(); }); });
  }
});
// 13. Best moments on the results: the fastest song and the most cheered singer.
function bestMoments(v) {
  const name = tok => esc(String(v.members.find(m => m.token === tok)?.name || 'Someone').split(' ')[0]);
  const sung = v.trail.filter(t => t.song && t.secs);
  const fast = sung.sort((a, b) => a.secs - b.secs)[0];
  const cheer = [...v.members].filter(m => m.claps > 0).sort((a, b) => b.claps - a.claps)[0];
  const items = [];
  if (fast) items.push(`<span>⚡ Fastest<b>${name(fast.by)}</b><small>${fast.secs} s · ${esc(fast.song)}</small></span>`);
  if (cheer) items.push(`<span>👏 Most cheered<b>${name(cheer.token)}</b><small>${cheer.claps} claps</small></span>`);
  return items.length ? `<div class="moments">${items.join('')}</div>` : '';
}
function openSchedule() {
  const sc = S.pendingSched; if (!sc) return;
  S.pendingSched = null; history.replaceState({}, '', '/');
  const draw = () => {
    const box = $('#sched'); if (!box) return clearInterval(S.schedTimer);
    const left = sc.at - Date.now();
    if (left <= 5 * 60000) { clearInterval(S.schedTimer); box.innerHTML = '<p>It is time! 🎤</p><div class="row"><button class="btn btn-primary" data-act="sched-join" data-arg="' + esc(sc.h) + '">Join now</button></div>'; return; }
    const h = Math.floor(left / 3600000), m = Math.floor(left % 3600000 / 60000), s = Math.floor(left % 60000 / 1000);
    box.innerHTML = `<div class="schedtime">${h ? h + 'h ' : ''}${m}m ${String(s).padStart(2, '0')}s</div><p class="muted">Keep this open, or come back to the link at ${new Date(sc.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.</p>`;
  };
  modal(`<h3>📅 @${esc(sc.h)}'s mehfil</h3><p>Starts ${new Date(sc.at).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p><div id="sched"></div>
    <div class="row"><button class="btn btn-text btn-sm" data-act="close">Close</button></div>`);
  draw(); clearInterval(S.schedTimer); S.schedTimer = setInterval(draw, 1000);
}
const watching = () => { try { return JSON.parse(store.get('ak-watch') || '[]'); } catch { return []; } };
// "More settings" stays open or closed across table updates.
document.addEventListener('toggle', e => { if (e.target.matches?.('.more-set')) S.moreSet = e.target.open; }, true);
// Phones: when the keyboard opens, keep the box you are typing in (and its button) in view.
window.visualViewport?.addEventListener('resize', () => {
  const a = document.activeElement;
  if (a?.matches?.('input, textarea') && !a.closest('.sheet, .sheet-panel')) setTimeout(() => a.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
});
// Swipe a sheet down to close it (when it is scrolled to the top), like any phone app.
(() => {
  let y0 = null, el = null, dy = 0;
  document.addEventListener('touchstart', e => {
    const s = e.target.closest?.('.sheet, .sheet-panel');
    y0 = null;
    if (!s || s.scrollTop > 0 || e.target.closest('input, textarea, .intro-track, .pgrid, .chatlog, .az')) return;
    if (s.classList.contains('sheet') && !S.modalDismiss) return;
    y0 = e.touches[0].clientY; el = s; dy = 0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    el.style.transition = 'none';
    el.style.transform = dy ? `translateY(${dy}px)` : '';
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (y0 === null) return;
    y0 = null;
    el.style.transition = 'transform .2s ease';
    if (dy > 90) { el.style.transform = 'translateY(100%)'; setTimeout(() => (el.classList.contains('sheet-panel') ? closeSheet() : closeModal()), 180); }
    else el.style.transform = '';
  }, { passive: true });
})();
// Double-tap the stage to clap (like a double-tap like): a big 👏 where you tapped, counted for the singer.
document.addEventListener('dblclick', e => {
  const st = e.target.closest?.('#stage');
  if (!st || !S.table || S.table.state !== 'playing' || e.target.closest('button, input, .verify')) return;
  e.preventDefault();
  send('react', { emoji: '👏' });
  const r = st.getBoundingClientRect(), b = document.createElement('span');
  b.className = 'bigclap'; b.textContent = '👏';
  b.style.left = (e.clientX - r.left) + 'px'; b.style.top = (e.clientY - r.top) + 'px';
  st.appendChild(b); setTimeout(() => b.remove(), 900);
  if (S.sfx) navigator.vibrate?.(12);
});
// Press and hold a singer's seat to open their profile.
(() => {
  let timer = null, x0 = 0, y0 = 0;
  document.addEventListener('pointerdown', e => {
    const seat = e.target.closest?.('#t-stage .seat');
    if (!seat) return;
    x0 = e.clientX; y0 = e.clientY;
    timer = setTimeout(() => {
      timer = null;
      const m = S.table?.members.find(x => x.name === seat.title);
      if (m && m.token !== S.token) { if (S.sfx) navigator.vibrate?.(20); S.ptab = 'photos'; openProfile(m.token); }
    }, 550);
  });
  const stop = () => { clearTimeout(timer); timer = null; };
  document.addEventListener('pointerup', stop);
  document.addEventListener('pointercancel', stop);
  document.addEventListener('pointermove', e => { if (timer && Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 8) stop(); });
})();
// Numbers on a profile count up from 0 (a small premium touch); skipped with reduced motion.
function countUp() {
  if (S.noCount || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  $$('#modal-root .ig-stats b').forEach(el => {
    const to = Number(el.textContent); if (!(to > 0)) return;
    const t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 600); el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
    el.textContent = '0'; requestAnimationFrame(step);
  });
}
// Pull down on home to refresh (the leaderboard and lists), with a spinner.
(() => {
  let y0 = null, pulled = 0;
  const ind = () => $('#ptr') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ptr', className: 'ptr', innerHTML: '<span class="spin"></span>' }));
  document.addEventListener('touchstart', e => {
    y0 = !$('#screen-lobby').hidden && window.scrollY <= 0 && !$('#modal-root .sheet') && !$('#party:not([hidden])') ? e.touches[0].clientY : null; pulled = 0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 === null) return;
    pulled = Math.max(0, e.touches[0].clientY - y0);
    const el = ind(); el.style.opacity = Math.min(1, pulled / 70); el.style.transform = `translate(-50%, ${Math.min(pulled, 90) - 30}px) rotate(${pulled * 3}deg)`;
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (y0 === null) return;
    y0 = null;
    const el = ind();
    if (pulled > 70) { el.classList.add('on'); loadBoard(); renderLobby(); setTimeout(() => { el.classList.remove('on'); el.style.opacity = 0; toast('Up to date ✓'); }, 700); }
    else el.style.opacity = 0;
  }, { passive: true });
})();
// A heart pops from the Follow button.
function heartPop(el) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect(), h = document.createElement('span');
  h.className = 'heartpop'; h.textContent = '❤️';
  h.style.left = (r.left + r.width / 2) + 'px'; h.style.top = (r.top + r.height / 2) + 'px';
  document.body.appendChild(h); setTimeout(() => h.remove(), 900);
}
function renderBell() {
  const b = $('#bell'); if (!b) return;
  const n = (S.missed || []).length;
  b.hidden = !n; $('#bell-n').textContent = n;
}
/* ---------- Party mode: one phone, passed around, no internet ---------- */
// A family evening with no Wi-Fi: names, a turn timer and hearts, all on this phone. Nothing is sent anywhere.
const P_DEVA = { A: 'अ', B: 'ब', C: 'च', D: 'द', E: 'ए', F: 'फ', G: 'ग', H: 'ह', I: 'इ', J: 'ज', K: 'क', L: 'ल', M: 'म', N: 'न', O: 'ओ', P: 'प', Q: 'क', R: 'र', S: 'स', T: 'त', U: 'उ', V: 'व', W: 'व', X: 'क्स', Y: 'य', Z: 'झ' };
let P = null;
function openParty() {
  if (S.sheet) closeSheet();
  closeModal();
  let saved = null;
  try { saved = JSON.parse(store.get('ak-party') || 'null'); } catch { /* nothing saved */ }
  P = { step: 'setup', names: saved?.names?.length >= 2 ? saved.names.slice(0, 10) : ['', ''], secs: saved?.secs || 60, songs: [] };
  renderParty();
}
function partyStop() { if (P) clearInterval(P.timer); }
function partyStart(again) {
  const names = again ? P.players.map(p => p.name) : P.names.map(n => n.trim()).filter(Boolean);
  if (names.length < 2) { toast('Add at least 2 singers'); return; }
  if (!again) store.set('ak-party', JSON.stringify({ names, secs: P.secs }));
  P.players = names.map(name => ({ name, lives: 3, score: 0 }));
  P.idx = 0; P.songs = []; P.pending = null; P.fix = false; P.note = null;
  P.letter = 'ABCDEGHJKMNPRST'[Math.floor(Math.random() * 15)];
  keepAwake(true);
  P.step = 'pass'; renderParty();
}
function partyTurn() {
  P.step = 'turn'; P.ends = Date.now() + P.secs * 1000; P.tick = null; P.note = null;
  renderParty();
  chime([523, 659, 784]);
  partyStop();
  P.timer = setInterval(partyTick, 200);
  partyTick();
}
function partyTick() {
  if (!P || P.step !== 'turn') { partyStop(); return; }
  const left = Math.max(0, P.ends - Date.now()), sec = Math.ceil(left / 1000);
  const ring = $('#pring');
  if (ring) { ring.style.strokeDashoffset = String(100 - 100 * left / (P.secs * 1000)); ring.closest('.pring')?.classList.toggle('low', left < 10000); }
  const s = $('#psecs'); if (s) s.textContent = sec + 's left';
  if (sec <= 5 && sec > 0 && sec !== P.tick) { P.tick = sec; tickSound(); }
  if (!left) partyMiss(true);
}
function partySang() {
  if (!P || P.step !== 'turn') return;
  const song = ($('#psong')?.value || '').trim().slice(0, 80);
  P.fast = P.ends - Date.now() > P.secs * 1000 * 2 / 3;
  if (song && /[a-z]/i.test(song)) {
    if ((song.match(/[a-z]/i) || [''])[0].toUpperCase() !== P.letter) { toast(`The song has to start with ${P.letter}`); return; }
    if (P.songs.some(x => x.song.toLowerCase() === song.toLowerCase())) { toast('That song was already sung'); return; }
    const next = nextLetterClient(song.split(/\s+/).pop());
    if (next) { partyScore(song, next); return; }
  }
  // No name typed (or typed in Hindi): ask which letter the song ended on.
  partyStop();
  P.pending = song; P.step = 'pick'; renderParty();
}
function partyScore(song, next) {
  partyStop();
  const pl = P.players[P.idx], pts = 10 + (P.fast ? 5 : 0);
  pl.score += pts;
  P.songs.push({ by: pl.name, song: song || '', from: P.letter, next });
  P.letter = next; P.pending = null;
  chime([784, 988, 1175]); confetti(24);
  P.note = `${pl.name} +${pts}${P.fast ? ' ⚡ fast' : ''} · next letter ${next}`;
  partyNext();
}
function partyMiss(timeUp) {
  partyStop();
  const pl = P.players[P.idx];
  pl.lives = Math.max(0, pl.lives - 1);
  navigator.vibrate?.(200);
  P.note = timeUp ? `Time's up! ${pl.name} loses a ❤` : `${pl.name} loses a ❤`;
  partyNext();
}
function partyNext() {
  if (P.players.filter(p => p.lives > 0).length <= 1) { partyOver(); return; }
  let i = P.idx;
  do { i = (i + 1) % P.players.length; } while (P.players[i].lives <= 0);
  P.idx = i; P.step = 'pass'; renderParty();
}
function partyOver() { partyStop(); P.step = 'over'; renderParty(); confetti(); }
function renderParty() {
  let el = $('#party');
  document.body.classList.toggle('partying', !!P);
  if (!P) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'party'; el.className = 'party';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Party mode');
    document.body.appendChild(el);
  }
  const big = l => `<div class="pletter">${esc(l)}<small>${esc(P_DEVA[l] || '')}</small></div>`;
  const scores = () => `<div class="pscores">${P.players.map((p, i) => `<span class="${p.lives <= 0 ? 'out' : ''}${i === P.idx ? ' now' : ''}">${esc(p.name)} · ${p.score}</span>`).join('')}</div>`;
  let h;
  if (P.step === 'setup') {
    h = `<h2>Party mode</h2>
      <p class="muted">One phone, passed around. No internet, no sign-up.</p>
      <p class="plabel">Singers</p>
      <div class="pnames">${P.names.map((n, i) => `<div class="pname"><input data-pn="${i}" value="${esc(n)}" maxlength="20" placeholder="Singer ${i + 1}" aria-label="Singer ${i + 1}" autocomplete="off" enterkeyhint="next">${P.names.length > 2 ? `<button class="ico" data-act="party-del" data-arg="${i}" aria-label="Remove singer ${i + 1}">✕</button>` : ''}</div>`).join('')}</div>
      ${P.names.length < 10 ? '<button class="btn btn-text btn-sm padd" data-act="party-add">+ Add a singer</button>' : ''}
      <p class="plabel">Time for each turn</p>
      <div class="pseg" role="radiogroup" aria-label="Time for each turn">${[30, 60, 90].map(s => `<button class="chip${P.secs === s ? ' on' : ''}" role="radio" aria-checked="${P.secs === s}" data-act="party-secs" data-arg="${s}">${s} s</button>`).join('')}</div>
      <p class="muted pnote">Everyone has 3 ❤. No song in time? You lose one. The last singer left wins.</p>
      <button class="btn btn-primary btn-block btn-lg" data-act="party-go">Start</button>`;
  } else if (P.step === 'pass') {
    h = `<div class="pcenter">${P.note ? `<p class="pres" role="status">${esc(P.note)}</p>` : ''}<p class="plabel">Pass the phone to</p><h2 class="pwho">${esc(P.players[P.idx].name)}</h2>
      ${big(P.letter)}
      <p class="muted">Sing a song that starts with ${esc(P.letter)}</p>
      <button class="btn btn-primary btn-block btn-lg" data-act="party-ready">Start my turn</button>
      <div class="prow"><button class="btn btn-text btn-sm" data-act="party-fix">Change the letter</button><button class="btn btn-text btn-sm" data-act="party-end">End game</button></div>
      ${scores()}</div>`;
  } else if (P.step === 'turn') {
    const pl = P.players[P.idx];
    h = `<div class="pcenter"><p class="plabel">${esc(pl.name)} · ${'❤'.repeat(pl.lives)}</p>
      <div class="pring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="46"/><circle class="prog" id="pring" cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>${big(P.letter)}</div>
      <p class="psecs" id="psecs"></p>
      <input id="psong" maxlength="80" placeholder="Song name (optional)" aria-label="Song name (optional)" autocomplete="off" enterkeyhint="done">
      <button class="btn btn-primary btn-block btn-lg" data-act="party-sang">Sang it ✓</button>
      <button class="btn btn-line btn-block" data-act="party-miss">Couldn't ✗</button></div>`;
  } else if (P.step === 'pick') {
    h = `<div class="pcenter"><h2>${P.fix ? 'Choose the letter' : 'Which letter did the song end on?'}</h2>
      ${P.fix ? '' : '<p class="muted">Its last sound starts the next song.</p>'}
      <div class="az">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(l => `<button class="chip" data-act="party-letter" data-arg="${l}">${l}</button>`).join('')}</div>
      ${P.fix ? '<button class="btn btn-text btn-sm" data-act="party-back">Back</button>' : ''}</div>`;
  } else {
    const ranked = [...P.players].sort((a, b) => (b.lives > 0) - (a.lives > 0) || b.score - a.score);
    h = `<div class="pcenter"><div class="trophy">🏆</div><h2>${esc(ranked[0].name)} wins!</h2>
      <p class="muted">${P.songs.length} song${P.songs.length === 1 ? '' : 's'} sung</p>
      ${chainHtml(P.songs.slice(-12), n => n)}
      <div class="board">${ranked.map((p, i) => `<div class="${i === 0 ? 'win' : ''}"><span>${i + 1}.</span><span class="n">${esc(p.name)}</span><b>${p.score}</b></div>`).join('')}</div>
      <button class="btn btn-primary btn-block btn-lg" data-act="party-again">Play again</button>
      <button class="btn btn-text btn-block" data-act="party-setup">Change singers</button></div>`;
  }
  el.innerHTML = `<button class="ico pclose" data-act="party-close" aria-label="Close Party mode">✕</button><div class="pbox">${h}</div>`;
  el.scrollTop = 0;
}
document.addEventListener('input', e => { if (P && e.target.dataset?.pn !== undefined) P.names[Number(e.target.dataset.pn)] = e.target.value; });
document.addEventListener('keydown', e => {
  if (!P) return;
  if (e.key === 'Escape' && !$('#modal-root .sheet')) { ACT['party-close'](); return; }
  if (e.key === 'Enter' && e.target.id === 'psong') { e.preventDefault(); partySang(); }
  if (e.key === 'Enter' && e.target.dataset?.pn !== undefined) {
    e.preventDefault();
    const next = $(`#party [data-pn="${Number(e.target.dataset.pn) + 1}"]`);
    if (next) next.focus(); else e.target.blur();
  }
});
/* ---------- Sur meter: the note being sung, as Sa Re Ga, live on the stage ---------- */
// Sa is the singer's own first steady note, so it fits any voice and any key. It is worked out on this phone; nothing is sent.
const SWARAS = ['Sa', 're', 'Re', 'ga', 'Ga', 'ma', 'Ma', 'Pa', 'dha', 'Dha', 'ni', 'Ni'];
S.pitchAn = new Map();
function pitchAnalyserFor(token) {
  const stream = token === S.token ? S.local : S.peers.get(token)?.stream;
  if (!stream || !stream.getAudioTracks().length) return null;
  if (S.pitchAn.has(stream.id)) return S.pitchAn.get(stream.id);
  try {
    const an = audioCtx().createAnalyser();
    an.fftSize = 2048;
    an._buf = new Float32Array(2048); an._half = new Float32Array(1024); an._d = new Float32Array(600);
    audioCtx().createMediaStreamSource(stream).connect(an);
    S.pitchAn.set(stream.id, an);
    return an;
  } catch { return null; }
}
// The pitch, by the YIN method, on a half-rate copy of the last 2048 samples (a fraction of a millisecond).
function detectPitch(an) {
  an.getFloatTimeDomainData(an._buf);
  const b = an._buf, h = an._half, n = h.length;
  let rms = 0;
  for (let i = 0; i < n; i++) { const x = (b[2 * i] + b[2 * i + 1]) / 2; h[i] = x; rms += x * x; }
  if (Math.sqrt(rms / n) < 0.01) return 0;
  const rate = audioCtx().sampleRate / 2, W = n >> 1;
  const minT = Math.max(2, Math.floor(rate / 1000)), maxT = Math.min(W - 2, Math.floor(rate / 70));
  const d = an._d.length >= maxT + 2 ? an._d : (an._d = new Float32Array(maxT + 2));
  let sum = 0, T = -1;
  d[0] = 1;
  for (let t = 1; t <= maxT + 1; t++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const x = h[i] - h[i + t]; s += x * x; }
    sum += s; d[t] = sum ? s * t / sum : 1;
  }
  for (let t = minT; t <= maxT; t++) if (d[t] < 0.15) { while (t < maxT && d[t + 1] < d[t]) t++; T = t; break; }
  if (T < 0) return 0;
  const a = d[T - 1], c = d[T + 1], m = d[T], den = a + c - 2 * m;
  const f = rate / (T + (den ? (a - c) / (2 * den) : 0));
  return f > 60 && f < 1100 ? f : 0;
}
function surTick(redraw) {
  const box = $('#sur');
  if (!box) return;
  if (redraw) { if (S.sur && S.surOn) drawSur(box); return; }
  const now = performance.now();
  if (now - (S.surAt || 0) < 80) return;
  S.surAt = now;
  const v = S.table;
  const key = v && v.turn + ':' + v.trail.length;
  const singer = v && v.state === 'playing' && v.type === 'game' && !v.verifying && v.members.find(m => m.token === v.turn);
  const an = singer && !singer.bot && store.get('ak-sur') !== 'off' ? pitchAnalyserFor(v.turn) : null;
  if (!an) {
    // The line stays up while the table votes on that turn; otherwise it hides.
    if (S.surOn && !(v?.verifying && S.sur?.key === key)) { S.surOn = false; box.hidden = true; }
    return;
  }
  if (!S.sur || S.sur.key !== key) {
    S.sur = { key, sa: 0, cand: [], hist: [], good: 0, voiced: 0, name: '—', sub: 'Finding Sa…' };
    S.surOn = false; box.hidden = true;
  }
  const sr = S.sur, f = detectPitch(an);
  let semis = null;
  if (f) {
    if (!sr.sa) {
      sr.cand.push(f); if (sr.cand.length > 5) sr.cand.shift();
      const med = [...sr.cand].sort((x, y) => x - y)[2];
      if (sr.cand.length === 5 && sr.cand.every(x => Math.abs(1200 * Math.log2(x / med)) < 40)) sr.sa = med;
    }
    if (sr.sa) {
      semis = 12 * Math.log2(f / sr.sa);
      const near = Math.round(semis), cents = (semis - near) * 100;
      sr.voiced++; if (Math.abs(cents) < 25) sr.good++;
      sr.name = SWARAS[((near % 12) + 12) % 12];
      sr.inTune = Math.abs(cents) < 25;
    }
  } else if (!sr.sa) sr.cand = [];
  if (sr.sa) sr.sub = sr.voiced >= 10 ? `In tune ${Math.round(100 * sr.good / sr.voiced)}%` : 'Sa = first steady note';
  sr.hist.push(semis); if (sr.hist.length > 60) sr.hist.shift();
  // It appears only once someone is really singing (a silent or muted mic shows nothing).
  if (!S.surOn && (sr.sa || sr.cand.length >= 3)) { S.surOn = true; box.hidden = false; }
  if (S.surOn) drawSur(box);
}
function drawSur(box) {
  const sr = S.sur, c = box.querySelector('canvas'), g = c.getContext('2d');
  const W = c.width, H = c.height, y = s => H - 4 - (s + 5) / 22 * (H - 8);
  if (!S.surInk) S.surInk = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#3c4fd6';
  g.clearRect(0, 0, W, H);
  g.lineWidth = 1; g.strokeStyle = 'rgba(128,128,128,.28)';
  [0, 7, 12].forEach(s => { g.beginPath(); g.moveTo(0, y(s)); g.lineTo(W, y(s)); g.stroke(); }); // Sa, Pa, upper Sa
  g.lineWidth = 2.5; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = S.surInk;
  g.beginPath();
  let pen = false;
  sr.hist.forEach((s, i) => {
    const x = i * (W - 1) / 59;
    if (s == null || s < -5 || s > 17) { pen = false; return; }
    if (pen) g.lineTo(x, y(s)); else g.moveTo(x, y(s));
    pen = true;
  });
  g.stroke();
  box.querySelector('b').textContent = sr.sa ? sr.name : '—';
  box.querySelector('small').textContent = sr.sub;
  box.classList.toggle('tune', !!sr.inTune && sr.hist[sr.hist.length - 1] != null);
}
/* ---------- Instant replay: hear the singer's turn again before you vote ---------- */
// The sound stays on this phone, only until the vote ends. It is never uploaded or saved.
function replayWatch(v) {
  const key = v.type === 'game' && v.state === 'playing' ? v.turn + ':' + v.trail.length : null;
  if (S.rec && S.rec.key !== key) replayDrop();
  if (!key || typeof MediaRecorder !== 'function' || v.turn === S.token) return;
  const singer = v.members.find(m => m.token === v.turn);
  if (!singer || singer.bot) return;
  if (!S.rec && !v.verifying) {
    const tracks = S.peers.get(v.turn)?.stream?.getAudioTracks() || [];
    if (!tracks.length) return;
    try {
      const mr = new MediaRecorder(new MediaStream(tracks), { audioBitsPerSecond: 32000 });
      const rec = S.rec = { key, mr, chunks: [], url: null, audio: null };
      mr.ondataavailable = e => { if (e.data && e.data.size) rec.chunks.push(e.data); };
      mr.onstop = () => {
        if (S.rec !== rec || !rec.chunks.length) return;
        rec.url = URL.createObjectURL(new Blob(rec.chunks, { type: mr.mimeType || 'audio/webm' }));
        if (S.table) renderStage();
      };
      mr.start(1000);
    } catch { S.rec = { key, failed: true }; }
    return;
  }
  if (S.rec?.mr && v.verifying && S.rec.mr.state === 'recording') { try { S.rec.mr.stop(); } catch { /* already stopped */ } }
}
function replayDrop() {
  const r = S.rec; S.rec = null;
  if (!r) return;
  try { if (r.mr && r.mr.state !== 'inactive') { r.mr.onstop = null; r.mr.stop(); } } catch { /* already stopped */ }
  if (r.audio) { r.audio.pause(); r.audio.removeAttribute('src'); }
  if (r.url) URL.revokeObjectURL(r.url);
}
function replayBtn(v) {
  const r = S.rec;
  if (!r?.url || r.key !== v.turn + ':' + v.trail.length) return '';
  return `<button class="btn btn-text btn-sm replay" data-act="replay">${r.audio && !r.audio.paused ? '⏸ Stop' : '▶ Replay their turn'}</button>`;
}
// The song chain: each letter, and the song that carried it on to the next one (swipe along it).
function chainHtml(steps, who) {
  if (!steps.length) return '';
  return `<h4 class="sec chain-h">Song chain</h4><div class="chain" role="list" aria-label="Song chain"><span class="cl" role="listitem">${esc(steps[0].from || '')}</span>${steps.map(s => `<span class="cs" role="listitem"><b>🎵 ${esc(s.song || 'A song')}</b><small>${esc(who(s.by))}${s.dedic ? ' · 💐 ' + esc(who(s.dedic)) : ''}</small></span><span class="cl" role="listitem">${esc(s.next || '')}</span>`).join('')}</div>`;
}
/* ---------- TV mode: the stage fills a TV or laptop, and everyone sings from their own phone ---------- */
function tvMode(on) {
  const root = document.documentElement;
  root.classList.toggle('tv', on);
  if (on) {
    if (S.sheet) closeSheet();
    closeModal();
    root.requestFullscreen?.().catch(() => { /* not allowed here: TV mode still works in the window */ });
    toast('TV mode: everyone joins on their phone with the code. ✕ leaves TV mode.');
  } else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  renderTvBar();
  if (S.table) renderStage();
}
// The corner card on the TV: the QR code, the site and the table code, and ✕.
function renderTvBar() {
  let bar = $('#tvbar');
  const code = document.documentElement.classList.contains('tv') && S.table?.code;
  if (!code) { bar?.remove(); return; }
  if (bar && bar.dataset.code === code) return;
  if (!bar) { bar = document.createElement('div'); bar.id = 'tvbar'; bar.className = 'tvbar'; document.body.appendChild(bar); }
  bar.dataset.code = code;
  bar.innerHTML = `<img src="/qr/${esc(code)}.svg" alt="QR code to join table ${esc(code)}" width="96" height="96"><div><small>Join on your phone</small><b>${esc(location.host)}</b><span>Code <b>${esc(code)}</b></span></div><button class="ico" data-act="tv-off" aria-label="Leave TV mode">✕</button>`;
}
// Leaving full screen (Esc on a laptop) leaves TV mode too.
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.documentElement.classList.contains('tv')) tvMode(false); });
// 30. A singer's points count up on their seat when they go up (from the number shown before), like a score ticker.
function seatCount() {
  const was = S.seatPts || (S.seatPts = new Map());
  const still = document.visibilityState !== 'visible' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  $$('#t-stage .seat .meta[data-pk]').forEach(el => {
    const k = el.dataset.pk, to = Number(el.dataset.pts), from = was.get(k);
    was.set(k, to);
    if (still || from == null || !(to > from)) return;
    const rest = el.textContent.slice(String(to).length); // " pts" and the team
    const t0 = performance.now();
    const step = t => {
      if (!el.isConnected) return;
      const p = Math.min(1, (t - t0) / 700);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))) + rest;
      if (p < 1) requestAnimationFrame(step);
    };
    el.textContent = from + rest;
    requestAnimationFrame(step);
  });
}
function clearUndo() { clearTimeout(S.undo); S.undo = null; $$('.undobar').forEach(b => b.remove()); }
function nextLetterClient(word) {
  const w = String(word).toLowerCase().replace(/[^a-z]/g, '');
  let i = w.length - 1;
  while (i > 0 && 'aeiouy'.includes(w[i])) i--;
  return (w[i] || '').toUpperCase();
}

// Bottom bar: mic, chat, reactions, singers, settings.
function renderDock() {
  const v = S.table;
  if (!v) return;
  const callMode = callModeOf(v);
  const live = callMode ? S.micOn : (v.state === 'playing' && v.turn === S.token && !v.verifying);
  const mic = $('#dock-mic');
  if (mic) {
    mic.classList.toggle('on', !!live);
    mic.setAttribute('aria-pressed', String(!!live));
    mic.querySelector('span').textContent = S.micDenied ? 'No mic' : live ? 'Mic on' : callMode ? 'Mic off' : 'Muted';
  }
  const cam = $('#dock-cam');
  if (cam) {
    cam.hidden = !!S.lowData && !S.camOn;
    cam.classList.toggle('on', !!S.camOn);
    cam.querySelector('span').textContent = S.camOn ? 'Video on' : 'Video';
  }
  const badge = $('#dock-badge');
  if (badge) { badge.hidden = !S.unread; badge.textContent = S.unread; }
}

function membersHtml(v) {
  return v.members.map(m => {
    const role = m.isHost ? 'Host' : m.isStage ? 'On stage' : m.role === 'listener' ? 'Listening' : m.bot ? 'AI singer' : 'Singer';
    const hearts = v.type === 'game' && v.state !== 'lobby' ? '❤'.repeat(Math.max(0, m.lives)) : '';
    return `<div class="mrow ${!m.online ? 'off' : ''} ${v.type === 'game' && m.lives <= 0 && m.role === 'singer' ? 'out' : ''}">
      ${av(m)}<div class="who"><div class="nm">${esc(m.name)}${m.token === S.token ? ' (you)' : ''}</div><div class="role">${role}${m.online ? '' : ' · reconnecting…'}</div></div>
      <div class="score">${v.type === 'game' ? `${hearts} ${m.score}` : ''}${m.claps ? ' · 👏' + m.claps : ''}</div>
      <div class="actions">
        ${m.token !== S.token && !m.bot ? `<button class="ico" data-act="mute" data-arg="${esc(m.token)}" aria-label="${S.muted.has(m.token) ? 'Unmute' : 'Mute'} ${esc(m.name)} for me" title="${S.muted.has(m.token) ? 'Unmute' : 'Mute for me'}">${S.muted.has(m.token) ? '🔇' : '🔊'}</button>` : ''}
        ${m.token !== S.token && !m.bot ? `<button class="ico" data-act="follow" data-arg="${esc(m.token)}" aria-label="${m.followed ? 'Unfollow' : 'Follow'} ${esc(m.name)}">${m.followed ? '★' : '☆'}</button>` : ''}
        ${v.isHost && m.token !== S.token ? `<button class="ico" data-act="kick" data-arg="${esc(m.token)}" aria-label="Remove ${esc(m.name)}">✕</button>` : ''}
        ${m.token !== S.token && !m.bot ? `<button class="ico" data-act="profile" data-arg="${esc(m.token)}" aria-label="Open profile">👤</button>` : ''}
      </div></div>`;
  }).join('');
}

function settingsHtml(v) {
  const s = v.settings;
  const privacy = (v.isHost ? `<label class="switch">Private (hide from Open tables) <input type="checkbox" ${s.private ? 'checked' : ''} data-act="toggle-private" aria-label="Private table"></label><p class="muted setnote">${s.private ? '📷 Private: only people with the link or code can join and see video.' : '📷 Open table: anyone who joins can see video. Turn on Private for family and friends.'}</p>` : '')
    + (v.isHost && v.type === 'game' && v.members.some(m => m.bot) ? `<span class="lbl">AI singers</span><div class="chips">${[['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']].map(([k, l]) => `<button class="chip ${(s.botLevel || 'normal') === k ? 'on' : ''}" data-act="set" data-arg="botLevel=${k}">${l}</button>`).join('')}</div>` : '');
  if (v.type === 'jam') return privacy + '<p class="muted">Sing together has no game settings. Everyone talks, and the queue is on the main screen.</p>';
  if (!v.isHost || v.state === 'playing') {
    return privacy + `<p class="muted">Game: ${esc(v.themeLabel)} · ${s.turnSec}s a turn · ${s.lives} ❤ · everyone talks${s.teams ? ' · teams' : ''}</p>
      <p class="muted">Only the host can change these before a game.</p>`;
  }
  return privacy + `<span class="lbl">Theme</span><div class="chips">${THEMES.map(([k, l]) => `<button class="chip ${s.theme === k ? 'on' : ''}" data-act="set" data-arg="theme=${k}">${l}</button>`).join('')}</div>
    <span class="lbl">Time per turn</span><div class="chips">${TURNS.map(t => `<button class="chip ${s.turnSec === t ? 'on' : ''}" data-act="set" data-arg="turnSec=${t}">${t}s</button>`).join('')}</div>
    <span class="lbl">Lives</span><div class="chips">${[1, 2, 3, 4, 5].map(n => `<button class="chip ${s.lives === n ? 'on' : ''}" data-act="set" data-arg="lives=${n}">${n} ❤</button>`).join('')}</div>
    <span class="lbl">Letters</span><div class="chips">${LANGS.map(([k, l]) => `<button class="chip ${s.lang === k ? 'on' : ''}" data-act="set" data-arg="lang=${k}">${l}</button>`).join('')}</div>
    <label class="switch">Team A vs Team B <input type="checkbox" ${s.teams ? 'checked' : ''} data-act="toggle-teams" aria-label="Teams"></label>
    <p class="muted">Press Start game at the top when everyone is in.</p>`;
}

// Chat, singers and settings open here, as small sheets over the table.
function openSheet(name) {
  S.sheet = name;
  if (name === 'chat') S.unread = 0;
  $('#sheet-root').innerHTML = `<div class="sheet-scrim" data-sheet-scrim><div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sheet-head"><b id="sheet-title" role="heading" aria-level="2"></b><button class="sheet-x" data-act="sheet-close" aria-label="Close">✕</button></div>
    <div id="sheet-body"></div></div></div>`;
  renderSheet();
  renderDock();
  if (name === 'chat') setTimeout(() => { const l = $('#t-chatlog'); if (l) l.scrollTop = l.scrollHeight; }, 0);
}
function closeSheet() {
  S.sheet = null;
  $('#sheet-root').innerHTML = '';
  renderDock();
}
function renderSheet() {
  const v = S.table, body = $('#sheet-body');
  if (!S.sheet || !v || !body) return;
  const title = $('#sheet-title');
  if (S.sheet === 'chat') {
    title.textContent = 'Chat';
    const typed = $('#chat-in')?.value ?? '';
    body.innerHTML = `<div class="chatlog" id="t-chatlog"></div>
      <div class="quick">${v.quickChat.map(q => `<button data-act="quick" data-arg="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <form class="chat-row" data-form="chat"><input id="chat-in" maxlength="200" placeholder="Say something…" autocomplete="off" aria-label="Chat message" value="${esc(typed)}"><button class="btn btn-primary btn-sm" type="submit">Send</button></form>`;
    renderChatLog();
    return;
  }
  if (S.sheet === 'singers') {
    title.textContent = `Singers · ${v.members.length}/${v.type === 'jam' ? 8 : 6}`;
    const q = $('#inv-q')?.value ?? '', typing = document.activeElement?.id === 'inv-q';
    body.innerHTML = `<div class="set-share"><button class="btn btn-line btn-sm" data-act="share-wa">${inviteLabel()}</button><button class="btn btn-text btn-sm" data-act="copy">Copy link</button></div>${codeLine(v)}<div class="invite-name"><input id="inv-q" placeholder="Invite by name" autocomplete="off" aria-label="Invite by name" value="${esc(q)}"><div id="inv-list"></div></div>
      <div class="sechead"><span class="muted" id="voice-status"></span></div><div class="members">${membersHtml(v)}</div>`;
    renderInviteList();
    if (typing) { const i = $('#inv-q'); i.focus(); i.setSelectionRange(q.length, q.length); }
    updateVoiceStatus();
    return;
  }
  // Settings: Invite · You · Table and game; the rarely used ones fold under "More settings".
  title.textContent = 'Settings';
  body.innerHTML = `<h4 class="sec" aria-level="3">Invite</h4><div class="set-share">
      <button class="btn btn-line btn-sm" data-act="share-wa">${navigator.share ? 'Share link' : 'Share on WhatsApp'}</button>
      <button class="btn btn-line btn-sm" data-act="copy">Copy link</button>
      <button class="btn btn-line btn-sm" data-act="qr">QR code</button>
    </div>
    <h4 class="sec" aria-level="3">You</h4>
    <label class="switch">Sounds and vibration <input type="checkbox" ${S.sfx ? 'checked' : ''} data-act="sfx" aria-label="Sounds and vibration"></label>
    <label class="switch">Bigger text <input type="checkbox" ${S.big ? 'checked' : ''} data-act="big-text" aria-label="Bigger text"></label>
    <label class="switch">TV mode (a big stage for a TV or laptop) <input type="checkbox" data-act="tv" aria-label="TV mode"></label>
    <h4 class="sec" aria-level="3">Table and game</h4>
    ${settingsHtml(v)}
    <details class="more-set" ${S.moreSet ? 'open' : ''}><summary>More settings</summary>
      <div class="set-share">
        <button class="btn btn-line btn-sm" data-act="mic-test">Mic check</button>
        <button class="btn btn-line btn-sm" data-act="music">${S.amb ? 'Music off' : 'Music on'}</button>
      </div>
      <label class="switch">Undo for 2.5 s after Done <input type="checkbox" ${store.get('ak-undo') !== 'off' ? 'checked' : ''} data-act="undo-pref" aria-label="Undo after Done"></label>
      <label class="switch">Low-data mode (no video or photos) <input type="checkbox" ${S.lowData ? 'checked' : ''} data-act="lowdata" aria-label="Low-data mode"></label>
      <label class="switch">Sur meter (the note being sung, as Sa Re Ga) <input type="checkbox" ${store.get('ak-sur') !== 'off' ? 'checked' : ''} data-act="sur-pref" aria-label="Sur meter"></label>
    </details>
    <button class="btn btn-text btn-block" data-act="leave" style="margin-top:14px">Leave table</button>`;
}

// People you can invite from the table: free singers whose name matches, real people first.
function renderInviteList() {
  const box = $('#inv-list'); if (!box) return;
  const q = ($('#inv-q')?.value || '').trim().toLowerCase();
  const here = new Set((S.table?.members || []).map(m => m.token));
  const pool = q && S.found?.q === q ? S.found.list : S.lobby.people;
  const list = pool
    .filter(p => p.status === 'free' && !here.has(p.token) && (!q || (p.name + ' ' + p.handle).toLowerCase().includes(q)))
    .sort((a, b) => (a.bot ? 1 : 0) - (b.bot ? 1 : 0))
    .slice(0, q ? 8 : 4);
  box.innerHTML = list.length ? list.map(p => `<div class="mrow">${av(p)}<div class="who"><div class="nm">${esc(p.name)}${p.bot ? '<span class="aib">AI</span>' : ''}</div><div class="role">${p.bot ? 'AI singer' : '@' + esc(p.handle)}</div></div>
      ${S.sent.has(p.token) ? '<span class="pstate">Invited</span>' : `<button class="btn btn-line btn-sm" data-act="req" data-arg="${esc(p.token)}">Invite</button>`}</div>`).join('')
    : `<div class="muted inv-empty">${q ? 'No free singer with that name' : 'No one free right now'}</div>`;
}
document.addEventListener('input', e => {
  if (e.target.id !== 'inv-q') return;
  renderInviteList();
  clearTimeout(findTimer);
  const q = e.target.value.trim().toLowerCase();
  if (q) findTimer = setTimeout(() => askServer(q, list => { S.found = { q, list }; renderInviteList(); }), 250);
});

function renderChatLog() {
  const v = S.table, box = $('#t-chatlog');
  if (!v || !box) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.innerHTML = v.chat.length ? v.chat.map(m => m.from
    ? `<div class="msg${m.from === S.token ? ' me' : ''}">${m.from === S.token ? `<b>${esc(m.name)}</b>` : `<b class="who-link" data-act="chat-profile" data-arg="${esc(m.from)}" role="button" tabindex="0">${esc(m.name)}</b>`}${esc(m.text)}</div>`
    : `<div class="msg sys">${esc(m.text)}</div>`).join('') : '<div class="msg sys">Say hello to the table 👋</div>';
  if (atBottom) box.scrollTop = box.scrollHeight;
}

function toggleTray() {
  const t = $('#react-tray');
  t.hidden = !t.hidden;
  if (!t.hidden) t.innerHTML = REACTIONS.map(e => `<button data-act="react" data-arg="${e}" aria-label="React ${e}">${e}</button>`).join('');
}

function showOver() {
  const v = S.table;
  const ranked = [...v.members].sort((a, b) => b.score - a.score || (b.token === v.winnerToken) - (a.token === v.winnerToken));
  const winnerName = v.winnerTeam ? (v.winnerTeam === 'tie' ? 'A tie!' : `Team ${v.winnerTeam} wins!`) : `${v.members.find(m => m.token === v.winnerToken)?.name || 'Someone'} wins!`;
  const mine = v.winnerToken === S.token;
  // 16. A podium: 2nd, 1st, 3rd with photos.
  const pod = ranked.length >= 2 ? `<div class="podium">${[1, 0, 2].map(i => ranked[i]).map((p, k) => p ? `<div class="pod p${[2, 1, 3][k]}">${av(p)}<b>${esc(p.name.split(' ')[0])}</b><small>${p.score} pts</small><span>${[2, 1, 3][k]}</span></div>` : '').join('')}</div>` : '<div class="trophy">🏆</div>';
  modal(`${pod}<h3>${mine ? 'You won the mehfil!' : esc(winnerName)}</h3>
    <p>${v.trail.filter(t => t.song).length} song${v.trail.filter(t => t.song).length === 1 ? '' : 's'} sung</p>
    ${chainHtml(v.trail.filter(t => t.song).slice(-12), tok => v.members.find(m => m.token === tok)?.name.split(' ')[0] || '')}
    ${v.crowdFav ? `<p>🎉 Crowd favourite: <b>${esc(v.members.find(m => m.token === v.crowdFav)?.name || '')}</b></p>` : ''}
    ${bestMoments(v)}
    <div class="board">${ranked.map((p, i) => `<div class="${p.token === v.winnerToken ? 'win' : ''}"><span>${i + 1}.</span>${av(p)}<span class="n">${esc(p.name)}${p.team ? ' · ' + p.team : ''}</span><b>${p.score}</b></div>`).join('')}</div>
    <div class="row">${v.isHost ? '<button class="btn btn-primary" data-act="start">Play again</button>' : '<button class="btn btn-primary" data-act="rematch">Ask for a rematch 🔁</button>'}
      <button class="btn btn-line" data-act="share-result">Share</button></div>
    <div class="row"><button class="btn btn-text btn-sm" data-act="close">Back to table</button>
      ${S.installPrompt && store.get('ak-install') !== 'off' ? '<button class="btn btn-text btn-sm" data-act="install">📲 Add to home screen</button>' : ''}</div>`, { full: true });
  confetti();
}
function confetti(count = 70) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#3c4fd6', '#c2255c', '#0b7a62', '#f59f00', '#7950f2'];
  for (let i = 0; i < count; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw'; c.style.background = colors[i % colors.length];
    c.style.animationDuration = (2 + Math.random() * 2) + 's'; c.style.animationDelay = Math.random() * .6 + 's';
    document.body.appendChild(c); setTimeout(() => c.remove(), 4500);
  }
}

/* ---------- microphone and voices ---------- */
function ensureMic() {
  if (!S.micPromise) {
    S.micPromise = navigator.mediaDevices?.getUserMedia
      // Singing sounds best without the speech filters: noise suppression and auto-gain
      // distort or cut off voices. Echo cancellation stays on so speakers don't echo back.
      ? navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true, channelCount: 1 } })
        .then(s => { S.local = s; S.micDenied = false; s.getAudioTracks().forEach(t => { t.enabled = false; }); attachMicToPeers(); applyMic(); updateMicLine(); return s; })
        .catch(err => {
          S.micDenied = true; S.micError = err?.name || 'error';
          toast(S.micError === 'NotAllowedError' ? 'Mic is blocked. Allow the mic (lock icon in the address bar), then tap "Try mic again".' : 'No microphone found on this device.');
          updateMicLine(); return null;
        })
      : Promise.resolve(null).then(() => { S.micDenied = true; S.micError = 'https'; toast('Open Mehfil over https (or localhost) to use the mic'); updateMicLine(); return null; });
  }
  return S.micPromise;
}
// Asks for the microphone again (after the user allowed it in the browser).
function retryMic() {
  S.micPromise = null; S.micDenied = false; S.micError = null;
  return ensureMic().then(s => { if (s) syncPeers(); return s; });
}
// Puts the microphone track on every connection. Each connection has a sender ready from the start,
// so the mic can be added later without renegotiating.
function attachMicToPeers() {
  const track = S.local?.getAudioTracks()[0];
  if (!track) return;
  S.peers.forEach(p => { p.tr?.sender.replaceTrack(track).catch(() => {}); });
}
function updateMicLine() {
  const box = $('#micstate'); if (box && S.micDenied) box.innerHTML = `<span class="led"></span>Mic not available. ${S.micError === 'NotAllowedError' ? 'Allow the mic in your browser, then' : ''} <button class="btn btn-line btn-sm" data-act="mic-retry">Try mic again</button>`;
}
// Shows how many people you can hear, so problems are visible.
function updateVoiceStatus() {
  const el = $('#voice-status'); const v = S.table; if (!el || !v) return;
  const others = v.members.filter(m => m.token !== S.token && !m.bot);
  const up = others.filter(m => S.peers.get(m.token)?.pc.connectionState === 'connected').length;
  el.textContent = others.length ? `Voice: ${up} of ${others.length} connected` : '';
}
function applyMic() {
  const v = S.table, track = S.local?.getAudioTracks()[0];
  if (track && v) {
    const callMode = true; // everyone talks, like a call
    track.enabled = S.micOn;
  }
  if (S.micTesting && track) track.enabled = true;
}
function applyMuting() {
  const v = S.table;
  S.peers.forEach((p, tok) => {
    // Take-turns games: only the singer is heard. Call-style tables: everyone is heard.
    p.audio.muted = S.muted.has(tok);
  });
}
function syncPeers() {
  const v = S.table;
  if (!v) return closeAllPeers();
  // Listeners do not sing, so two listeners need no line between them (fewer connections for every phone).
  const iListen = v.members.find(m => m.token === S.token)?.role === 'listener';
  const want = new Set(v.members.filter(m => m.token !== S.token && !m.bot && m.online && !(iListen && m.role === 'listener')).map(m => m.token));
  for (const tok of [...S.peers.keys()]) if (!want.has(tok)) closePeer(tok);
  for (const tok of want) if (!S.peers.has(tok) && S.token < tok) makePeer(tok, true);
  applyMuting();
}
// A singing voice at 64 kbps, on both sides of every link (before, one side sent 128 and the other about 33).
function capAudio(tr) {
  try {
    const sp = tr.sender.getParameters();
    sp.encodings = sp.encodings?.length ? sp.encodings : [{}];
    sp.encodings[0].maxBitrate = 64000;
    tr.sender.setParameters(sp).catch(() => {});
  } catch { /* older browsers: keep the default */ }
}
function makePeer(tok, initiator) {
  const pc = new RTCPeerConnection({ iceServers: S.ice });
  // Only the person who starts the call adds the audio slot. The other side uses the slot from the offer.
  const tr = initiator ? pc.addTransceiver('audio', { direction: 'sendrecv' }) : null;
  if (tr) { const track = S.local?.getAudioTracks()[0]; if (track) tr.sender.replaceTrack(track).catch(() => {}); }
  if (tr) capAudio(tr);
  // Video slot: empty until someone turns their camera on (link-only tables only).
  const vtr = initiator ? pc.addTransceiver('video', { direction: 'sendrecv' }) : null;
  if (vtr) { if (S.camTrack) vtr.sender.replaceTrack(S.camTrack).catch(() => {}); capVideo(vtr); }
  const audio = new Audio();
  audio.autoplay = true; audio.playsInline = true;
  document.body.appendChild(audio);
  const p = { pc, tr, vtr, audio, stream: null, vstream: null, queue: [] };
  pc.ontrack = e => {
    if (e.track.kind === 'video') { p.vstream = new MediaStream([e.track]); syncVideos(); return; }
    p.stream = e.streams[0] || new MediaStream([e.track]);
    audio.srcObject = p.stream;
    applyMuting();
    audio.play().catch(() => { S.audioBlocked = true; renderTable(); });
  };
  pc.onicecandidate = e => { if (e.candidate) send('rtc', { to: tok, data: { candidate: e.candidate } }); };
  pc.onconnectionstatechange = () => {
    const st = pc.connectionState;
    // The network changed (Wi-Fi to mobile data): the side that called tries a new route before giving up.
    if (st === 'disconnected' && initiator) {
      clearTimeout(p.rt);
      p.rt = setTimeout(() => {
        if (pc.connectionState !== 'disconnected') return;
        pc.createOffer({ iceRestart: true }).then(o => pc.setLocalDescription(o)).then(() => send('rtc', { to: tok, data: { sdp: pc.localDescription } })).catch(() => {});
      }, 2500);
    }
    // The link is dead: close it and call again straight away (it used to wait for an unrelated table update).
    if (st === 'failed') { closePeer(tok); setTimeout(() => { if (S.table) syncPeers(); }, 600); }
    updateVoiceStatus();
  };
  S.peers.set(tok, p);
  if (initiator) pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => send('rtc', { to: tok, data: { sdp: pc.localDescription } })).catch(() => {});
  return p;
}
// Small, smooth video that phones can carry: about 320x240 at 15 frames a second.
function capVideo(tr) {
  try {
    const sp = tr.sender.getParameters();
    sp.encodings = sp.encodings?.length ? sp.encodings : [{}];
    sp.encodings[0].maxBitrate = 300000; sp.encodings[0].maxFramerate = 15;
    tr.sender.setParameters(sp).catch(() => {});
  } catch { /* keep the browser default */ }
}
async function camOn() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 20 }, facingMode: 'user' } });
    S.camTrack = s.getVideoTracks()[0];
    S.camStream = new MediaStream([S.camTrack]);
  } catch { toast('The camera is blocked or missing. Allow it in your browser to use video.'); return; }
  S.camOn = true; S.camPending = true;
  S.peers.forEach(p => p.vtr?.sender.replaceTrack(S.camTrack).catch(() => {}));
  send('cam', { on: true }, ok => {
    S.camPending = false;
    if (ok) toast(S.table?.settings.private ? 'Your camera is on. People with the table link can see you.' : 'Your camera is on. People at this table can see you.');
    else camOff(false);
  });
  syncVideos(); renderDock();
}
function camOff(tell = true) {
  S.camTrack?.stop();
  S.camTrack = null; S.camStream = null; S.camOn = false; S.camPending = false;
  S.peers.forEach(p => p.vtr?.sender.replaceTrack(null).catch(() => {}));
  if (tell) send('cam', { on: false });
  syncVideos(); renderDock();
}
// Video tiles above the stage, one per person whose camera is on. Tiles are kept (not redrawn) so video never flickers.
function syncVideos() {
  const box = $('#vids'); if (!box) return;
  const v = S.table;
  const on = v ? v.members.filter(m => m.cam && !m.bot) : [];
  box.hidden = !on.length;
  box.dataset.n = on.length;
  const want = new Set(on.map(m => m.token));
  $$('.vtile', box).forEach(el => { if (!want.has(el.dataset.tok)) el.remove(); });
  on.forEach(m => {
    let el = [...box.children].find(x => x.dataset.tok === m.token);
    if (!el) {
      el = document.createElement('div');
      el.className = 'vtile' + (m.token === S.token ? ' me' : '');
      el.dataset.tok = m.token;
      el.innerHTML = `<video autoplay playsinline muted></video><span>${esc(m.token === S.token ? 'You' : m.name.split(' ')[0])}</span>`;
      box.appendChild(el);
    }
    const stream = m.token === S.token ? S.camStream : S.peers.get(m.token)?.vstream;
    const vid = el.querySelector('video');
    if (stream && vid.srcObject !== stream) { vid.srcObject = stream; vid.play().catch(() => {}); }
    el.classList.toggle('waiting', !stream);
  });
}
// Read-only call numbers for checking calls (used by the end-to-end tests; harmless to anyone else).
window.mehfilCallStats = async () => Promise.all([...S.peers].map(async ([tok, p]) => {
  const out = { peer: S.table?.members.find(m => m.token === tok)?.name || tok, state: p.pc.connectionState, audioIn: 0, videoSentBytes: 0, videoFramesDecoded: 0,
    slots: p.pc.getTransceivers().map(t => `${t.mid}:${t.receiver.track?.kind}:${t.direction}/${t.currentDirection}:${t.sender.track ? 'track' : 'none'}${t === p.vtr ? ':vtr' : ''}`).join(' ') };
  (await p.pc.getStats()).forEach(r => {
    if (r.type === 'inbound-rtp' && r.kind === 'audio') out.audioIn += r.bytesReceived || 0;
    if (r.type === 'outbound-rtp' && r.kind === 'video') out.videoSentBytes += r.bytesSent || 0;
    if (r.type === 'inbound-rtp' && r.kind === 'video') out.videoFramesDecoded += r.framesDecoded || 0;
  });
  return out;
}));
function closePeer(tok) {
  const p = S.peers.get(tok); if (!p) return;
  try { p.pc.close(); } catch { /* already closed */ }
  clearTimeout(p.rt);
  if (p.stream) { S.analysers.delete(p.stream.id); S.pitchAn?.delete(p.stream.id); }
  p.audio.srcObject = null; p.audio.remove(); S.peers.delete(tok);
}
function closeAllPeers() { [...S.peers.keys()].forEach(closePeer); }
async function handleRtc(from, data) {
  await S.iceReady;
  const p = S.peers.get(from) || makePeer(from, false);
  const pc = p.pc;
  try {
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') {
        p.tr = pc.getTransceivers().find(t => t.receiver.track?.kind === 'audio') || null;
        if (p.tr) { p.tr.direction = 'sendrecv'; const tk = S.local?.getAudioTracks()[0]; if (tk) p.tr.sender.replaceTrack(tk).catch(() => {}); capAudio(p.tr); }
        p.vtr = pc.getTransceivers().find(t => t.receiver.track?.kind === 'video') || null;
        if (p.vtr) { p.vtr.direction = 'sendrecv'; if (S.camTrack) p.vtr.sender.replaceTrack(S.camTrack).catch(() => {}); capVideo(p.vtr); }
        await pc.setLocalDescription(await pc.createAnswer());
        send('rtc', { to: from, data: { sdp: pc.localDescription } });
      }
      for (const c of p.queue.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => {});
      else p.queue.push(data.candidate);
    }
  } catch (err) { console.warn('voice link', err); }
}

/* ---------- actions ---------- */
function joinCode(code) {
  const c = String(code || '').trim();
  if (!c) return toast('Type the table code first');
  send('table:join', { code: c });
}
const ACT = {
  'quick-play': () => send('table:quick'),
  'quick-play-close': () => { closeModal(); send('table:quick'); },
  'start-game-close': () => { closeModal(); send('table:create', { type: 'game' }); },
  'start-game': () => send('table:create', { type: 'game' }),
  'start-jam': () => send('table:create', { type: 'jam' }),
  'add-bot': () => send('table:addbot'),
  'toggle-private': () => send('table:settings', { settings: { private: !S.table.settings.private } }),
  'chat-profile': arg => { closeSheet(); openProfile(arg); },
  // 19. Leaderboard with two tabs: this week (resets every Monday) and all time.
  board: () => { S.boardTab = 'week'; modal('<h3>Leaderboard</h3><div class="tabs" role="tablist"><button class="chip on" role="tab" data-act="board-tab" data-arg="week">This week</button><button class="chip" role="tab" data-act="board-tab" data-arg="all">All time</button></div><ol class="board-list">' + boardHtml() + '</ol><p class="muted">The weekly board starts again every Monday.</p><div class="row"><button class="btn btn-primary" data-act="close">OK</button></div>'); },
  'board-tab': arg => { S.boardTab = arg; $$('#modal-root .tabs .chip').forEach(b => b.classList.toggle('on', b.dataset.arg === arg)); renderBoard(); },
  howto: () => modal('<h3>How to play</h3><ol class="howto"><li>Sing a song that starts with the big letter.</li><li>Type its name. Its last letter goes to the next singer.</li><li>Everyone votes. Last singer standing wins.</li></ol><div class="row"><button class="btn btn-primary" data-act="close">Got it</button></div>'),
  'show-code': () => { $('#code-form').hidden = false; $('#show-code').hidden = true; $('#say-code').hidden = !SpeechRec; $('#code-in').focus(); },
  'join-tap': arg => { closeModal(); joinCode(arg); },
  'find-friend': () => {
    const f = $('#find'); f.hidden = !f.hidden;
    $('#find-btn').textContent = f.hidden ? '🔍 Find a friend' : 'Close';
    if (!f.hidden) { renderFindList(); $('#find-q').focus(); }
  },
  'all-tables': () => modal(`<h3>Open tables</h3><div class="tlist">${S.lobby.tables.map(tableCard).join('') || '<p class="muted">No open tables right now. Start one from home.</p>'}</div><div class="row"><button class="btn btn-text btn-sm" data-act="close">Close</button></div>`),
  req: arg => { send('invite', { token: arg }); S.sent.add(arg); closeModal(); if (!S.table) renderLobby(); else renderInviteList(); },
  'pick-letter': () => modal(`<h3>Next letter</h3><p>Pick the letter the next singer starts with.</p>
    <div class="az">${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(l => `<button class="chip ${S.pickedLetter === l ? 'on' : ''}${'FIQUVX'.includes(l) ? ' tough' : ''}" data-act="set-letter" data-arg="${l}"${'FIQUVX'.includes(l) ? ` aria-label="${l}, a tough letter: 5 more points for the next singer"` : ''}>${l}</button>`).join('')}</div>
    <p class="muted az-note">+5 marks a tough letter: harder for the next singer, and worth 5 more points to them.</p>
    <div class="row"><button class="btn btn-text btn-sm" data-act="set-letter" data-arg="">Use the song's last letter</button></div>`),
  'set-letter': arg => { S.pickedLetter = arg || null; closeModal(); renderAction(); $('#in-song')?.focus({ preventScroll: true }); },
  cam: () => {
    if (S.camOn) return camOff();
    if (S.table && !S.table.settings.private) {
      return modal(`<h3>Turn on video?</h3><p>This table is open, so anyone who joins can see you. For family and friends only, turn on "Private" in Settings.</p>
        <div class="row"><button class="btn btn-primary" data-act="cam-yes">Turn on video</button><button class="btn btn-text" data-act="close">Not now</button></div>`);
    }
    camOn();
  },
  'cam-yes': () => { closeModal(); camOn(); },
  'age-yes': () => {
    try { sessionStorage.setItem(AGE_KEY, 'yes'); } catch { /* private mode: asked again next time */ }
    $('#agegate').hidden = true;
    socket.connect();
    if (!$('#screen-join').hidden) setTimeout(() => $('#form-join [data-f=name]')?.focus(), 50);
  },
  'age-no': () => {
    $('#agegate').innerHTML = `<div class="agebox">
        <div class="agesad">🎤🙏</div>
        <h2 id="age-title">Sorry, Mehfil is for 16+</h2>
        <p>We'd love to sing with you when you turn 16. Until then, keep singing with your family and friends. The stage will be waiting! 🎶</p>
      </div>`;
  },
  'skip-bot': () => send('turn:skipbot'),
  intro: arg => { S.introTouched = true; introGo(Number(arg)); },
  tv: () => tvMode(!document.documentElement.classList.contains('tv')),
  'tv-off': () => tvMode(false),
  // Dedicate your song to someone at the table: they get a 💐 when the table accepts it.
  dedicate: () => {
    const v = S.table; if (!v) return;
    const others = v.members.filter(m => m.token !== S.token);
    modal(`<h3>Dedicate your song</h3><p class="muted">They get a 💐 when the table accepts it.</p><div class="menu">
      ${others.map(m => `<button class="menu-item" data-act="dedic-to" data-arg="${esc(m.token)}">${av(m)}<span><b>${esc(m.name)}</b><small>${m.bot ? 'AI singer' : '@' + esc(m.handle)}</small></span>${S.dedic === m.token ? '<em class="tick" aria-label="Chosen">✓</em>' : ''}</button>`).join('')}
      ${S.dedic ? '<button class="menu-item" data-act="dedic-to" data-arg=""><i aria-hidden="true">✕</i><span><b>No dedication</b></span></button>' : ''}
    </div><div class="row"><button class="btn btn-text btn-sm" data-act="close">Close</button></div>`);
  },
  'dedic-to': arg => {
    S.dedic = arg || null;
    closeModal();
    if (arg) toast(`💐 Your song is for ${S.table?.members.find(m => m.token === arg)?.name.split(' ')[0] || 'them'}`);
  },
  replay: () => {
    const r = S.rec; if (!r?.url) return;
    if (r.audio && !r.audio.paused) { r.audio.pause(); renderStage(); return; }
    r.audio = r.audio || new Audio(r.url);
    r.audio.onended = () => { if (S.table) renderStage(); };
    r.audio.currentTime = 0;
    r.audio.play().then(() => renderStage()).catch(() => toast('Could not play it on this phone'));
  },
  'sur-pref': () => { store.set('ak-sur', store.get('ak-sur') === 'off' ? 'on' : 'off'); S.surOn = false; S.sur = null; if (S.table) renderStage(); },
  // Party mode: one phone passed around, no internet.
  'party-close': () => {
    if (P && ['pass', 'turn', 'pick'].includes(P.step) && P.songs.length && !confirm('End this party game?')) return;
    partyStop(); P = null; renderParty();
    if (!S.table) keepAwake(false);
  },
  'party-add': () => { if (P.names.length >= 10) return; P.names.push(''); renderParty(); $(`#party [data-pn="${P.names.length - 1}"]`)?.focus(); },
  'party-del': arg => { P.names.splice(Number(arg), 1); renderParty(); },
  'party-secs': arg => { P.secs = Number(arg); renderParty(); },
  'party-go': () => partyStart(false),
  'party-ready': () => partyTurn(),
  'party-sang': () => partySang(),
  'party-miss': () => partyMiss(false),
  'party-letter': arg => { if (P.fix) { P.fix = false; P.letter = arg; P.step = 'pass'; renderParty(); } else partyScore(P.pending || '', arg); },
  'party-fix': () => { P.fix = true; P.step = 'pick'; renderParty(); },
  'party-back': () => { P.fix = false; P.step = 'pass'; renderParty(); },
  'party-end': () => partyOver(),
  'party-again': () => partyStart(true),
  'party-setup': () => { partyStop(); P.step = 'setup'; renderParty(); },
  inbox: () => {
    const list = S.missed || [];
    modal(`<h3>Missed invites</h3>${list.length ? `<div class="menu">${list.map(m => `<div class="mrow">${av(m)}<div class="who"><div class="nm">${esc(m.name)}</div><div class="role">wanted to sing · ${new Date(m.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</div></div><button class="btn btn-line btn-sm" data-act="invite-back" data-arg="${esc(m.token)}">Invite back</button></div>`).join('')}</div>` : '<p class="muted">Nothing missed.</p>'}
      <div class="row"><button class="btn btn-text btn-sm" data-act="inbox-clear">Clear all</button><button class="btn btn-text btn-sm" data-act="close">Close</button></div>`);
  },
  'invite-back': arg => { S.missed = (S.missed || []).filter(m => m.token !== arg); renderBell(); ACT.req(arg); toast('Invited back 🎤'); },
  'inbox-clear': () => { S.missed = []; renderBell(); closeModal(); },
  'go-home': () => window.scrollTo({ top: 0, behavior: 'smooth' }),
  party: () => openParty(),
  // Your turn's extras in one calm menu: word ideas, next letter, hint, extra time, pass.
  'turn-more': () => {
    const v = S.table; if (!v) return;
    const item = (a, ico, title, sub) => `<button class="menu-item" data-act="${a}"><i aria-hidden="true">${ico}</i><span><b>${title}</b><small>${sub}</small></span></button>`;
    modal(`<h3>More</h3><div class="menu">
      ${WORDS[v.letter] ? item('word-ideas', '💭', S.showWords ? 'Hide word ideas' : 'Word ideas', 'Free · everyday words that start with ' + esc(v.letter)) : ''}
      ${item('pick-letter', '🔤', 'Choose the next letter', S.pickedLetter ? 'Now: ' + esc(S.pickedLetter) : 'Instead of the song’s last letter')}
      ${item('hint', '💡', 'Hint', 'Three song names · costs 5 points')}
      ${v.extraLeft ? item('extra', '⏱', '10 more seconds', 'Once per game') : ''}
      ${v.members.some(m => m.token !== S.token) ? item('dedicate', '💐', S.dedic ? 'For ' + esc(v.members.find(m => m.token === S.dedic)?.name.split(' ')[0] || '') : 'Dedicate this song', S.dedic ? 'Tap to change' : 'To someone at the table') : ''}
      ${item('pass', '⏭', 'Pass', 'Skip this turn · lose 1 ❤')}
    </div><div class="row"><button class="btn btn-text btn-sm" data-act="close">Close</button></div>`);
  },
  lowdata: () => {
    S.lowData = !S.lowData; store.set('ak-lowdata', S.lowData ? 'on' : 'off');
    if (S.lowData) { stopAmbience(); if (S.camOn) camOff(); }
    if (S.table) renderTable();
  },
  'ui-lang': () => { const order = ['en', 'hi', 'mr']; ACT['set-ui'](order[(order.indexOf(S.uiLang) + 1) % 3]); },
  'set-ui': arg => { store.set('ak-ui', arg); location.reload(); },
  // 18. "?" explains only the screen you are on, in two lines.
  help: () => {
    const v = S.table, me = v && myMember(v);
    let t, b;
    if (!$('#screen-join').hidden) { t = 'Getting started'; b = 'Type your name and press Let\'s sing. You can add a photo later from your profile.'; }
    else if (!v) { t = 'Home'; b = 'Play with friends opens a table: invite friends on WhatsApp, or tell them the table code to type in "Have a code?". 🎓 Practice teaches you in a calm solo game.'; }
    else if (v.type === 'jam') { t = 'Sing together'; b = 'Everyone can talk. Take the stage to lead a song, or add songs to the queue. Leave is at the top.'; }
    else if (v.state === 'playing' && v.turn === S.token && !v.verifying) { t = 'Your turn'; b = `Sing any song that starts with ${esc(v.letter)}, type its name and press Done. Stuck? Word ideas are free; a Hint costs 5 points.`; }
    else if (v.verifying) { t = 'The vote'; b = 'Did they sing that song? Tap 👍 or 👎 (or swipe). Most votes wins; a rejected song costs a ❤.'; }
    else if (v.state === 'playing') { t = 'Someone is singing'; b = `Listen and cheer with React. Your turn comes in order${me?.role === 'listener' ? ' next round' : ''}; the Next up row shows who is coming.`; }
    else if (v.state === 'over') { t = 'Game over'; b = 'See the podium and best moments. Share the picture, or press Play again (the host) or Ask for a rematch.'; }
    else { t = 'Waiting room'; b = v.isHost ? 'Invite friends on WhatsApp or tell them the table code. With 2 or more, press Start game at the top.' : 'The host starts the game when everyone is in. Say hello in Chat meanwhile.'; }
    modal(`<h3>${t}</h3><p>${b}</p><div class="chips langpick">${[['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी']].map(([k, l]) => `<button class="chip ${S.uiLang === k ? 'on' : ''}" data-act="set-ui" data-arg="${k}">${l}</button>`).join('')}</div><div class="row"><button class="btn btn-primary" data-act="close">Got it</button><button class="btn btn-text btn-sm" data-act="howto">How to play</button></div>`);
  },
  ping: arg => {
    const w = watching(), on = !w.includes(arg);
    store.set('ak-watch', JSON.stringify(on ? [...w, arg].slice(-30) : w.filter(x => x !== arg)));
    const p = S.lobby.people.find(x => x.token === arg) || S.table?.members.find(m => m.token === arg);
    if (on && p && !p.followed) send('follow', { token: arg }); // friends you follow are always in your list, so we can see them come online
    if (on && window.Notification && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    toast(on ? 'We will tell you when they come online (while Mehfil is open)' : 'Online alerts off');
    openProfile(arg);
  },
  'copy-fcode': arg => copy(arg, 'Friend code copied'),
  'sched-join': arg => {
    askServer(arg, list => {
      const host = list.find(p => p.handle === arg);
      closeModal();
      if (!host) return toast(`@${arg} is not online yet. Try again in a minute.`);
      if (host.tableCode) return joinCode(host.tableCode);
      ACT.req(host.token); toast(`Asked @${arg} to let you in 🎤`);
    });
  },
  // 14. Plan for later: pick a time, share "Antakshari at 9 pm! Tap to join" and add it to your calendar.
  plan: () => {
    const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0);
    const local = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    modal(`<h3>Plan a mehfil</h3><p class="muted">Pick a time. Friends get a link that counts down and opens your table.</p>
      <label class="field"><span>When</span><input type="datetime-local" id="plan-at" value="${local}"></label>
      <div class="row"><button class="btn btn-primary" data-act="plan-share">Share invite</button><button class="btn btn-line" data-act="plan-cal">Add to my calendar</button></div>
      <div class="row"><button class="btn btn-text btn-sm" data-act="close">Cancel</button></div>`);
  },
  'plan-share': () => {
    const at = new Date($('#plan-at')?.value || Date.now()).getTime();
    if (!(at > Date.now())) return toast('Pick a time later than now');
    const when = new Date(at).toLocaleString('en-IN', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    shareLink(`Antakshari on Mehfil, ${when}! 🎤 Tap to join:`, `${location.origin}/?h=${encodeURIComponent(S.me.handle)}&at=${at}`);
  },
  'plan-cal': () => {
    const at = new Date($('#plan-at')?.value || Date.now());
    const f = x => x.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const end = new Date(at.getTime() + 3600000);
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mehfil//EN', 'BEGIN:VEVENT', `UID:${Date.now()}@mehfil`, `DTSTAMP:${f(new Date())}`,
      `DTSTART:${f(at)}`, `DTEND:${f(end)}`, 'SUMMARY:Antakshari on Mehfil', `URL:${location.origin}/?h=${encodeURIComponent(S.me.handle)}&at=${at.getTime()}`,
      'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY', 'DESCRIPTION:Mehfil starts in 10 minutes', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'mehfil.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Calendar file saved 📅');
  },
  'sing-again': () => {
    const lt = lastTable(); if (!lt?.people?.length) return;
    S.afterTable = lt.people.map(p => p.token);
    lt.people = []; store.set('ak-last', JSON.stringify(lt));
    send('table:create', { type: 'game' });
  },
  'big-text': (arg, el) => {
    S.big = !S.big; store.set('ak-big', S.big ? 'on' : 'off');
    document.documentElement.classList.toggle('big', S.big);
    if (el?.tagName === 'BUTTON' && $('#modal-root .sheet')) openProfile(S.token);
  },
  'fix-use': arg => { closeModal(); const i = $('#in-song'); if (i) { i.value = arg; i.dispatchEvent(new Event('input')); } S.skipFix = true; ACT['song-done'](); },
  'fix-keep': () => { closeModal(); S.skipFix = true; ACT['song-done'](); },
  extra: () => { closeModal(); send('turn:extra'); },
  'word-ideas': () => { closeModal(); S.showWords = !S.showWords; renderAction(); },
  // 3. Say the table code out loud: "K 7 M two P Q" becomes K7M2PQ, and joins when it has 6 characters.
  'say-code': () => {
    const r = new SpeechRec();
    r.lang = 'en-IN'; r.interimResults = false;
    const NUM = { zero: '0', one: '1', two: '2', to: '2', too: '2', three: '3', four: '4', for: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
    r.onresult = e => {
      const words = e.results[0][0].transcript.toLowerCase().split(/\s+/);
      const code = words.map(w => NUM[w] || w).join('').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      $('#code-in').value = code;
      if (code.length === 6) joinCode(code); else toast(`Heard "${code}". Check it, then press Join.`);
    };
    r.onerror = () => toast("Couldn't hear the code. Try again or type it.");
    try { r.start(); toast('Say the code, one letter at a time…'); } catch { /* already listening */ }
  },
  practice: () => send('table:quick', { practice: true }),
  'practice-close': () => { closeModal(); send('table:quick', { practice: true }); },
  rematch: () => { send('rematch'); closeModal(); },
  daily: () => send('table:quick', { practice: true, daily: true }),
  'nudge-off': () => { store.set('ak-photo-nudge', 'off'); renderLobby(); },
  'install-off': () => { store.set('ak-install', 'off'); renderLobby(); },
  install: () => { const p = S.installPrompt; S.installPrompt = null; store.set('ak-install', 'off'); closeModal(); p?.prompt(); if (!S.table) renderLobby(); },
  mute: arg => {
    const name = S.table?.members.find(m => m.token === arg)?.name || 'them';
    if (S.muted.has(arg)) { S.muted.delete(arg); toast(`You can hear ${name} again`); } else { S.muted.add(arg); toast(`${name} is muted for you only`); }
    applyMuting(); renderSheet();
  },
  sfx: () => { S.sfx = !S.sfx; store.set('ak-sfx', S.sfx ? 'on' : 'off'); },
  qr: () => {
    const c = S.table?.code; if (!c) return;
    closeSheet();
    modal(`<h3>Scan to join</h3><img class="qr" src="/qr/${c}.svg" alt="QR code to join table ${c}" width="220" height="220"><p class="bigcode">${c}</p>
      <div class="row"><button class="btn btn-primary" data-act="close">Done</button></div>`);
  },
  'invite-name': () => { openSheet('singers'); setTimeout(() => $('#inv-q')?.focus(), 50); },
  'say-title': () => {
    const r = new SpeechRec();
    r.lang = 'en-IN'; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = e => {
      const said = e.results[0][0].transcript.trim().replace(/\b\w/g, c => c.toUpperCase());
      const i = $('#in-song'); if (i) { i.value = said; i.dispatchEvent(new Event('input')); }
    };
    r.onerror = () => toast("Couldn't hear the song name. Try again or type it.");
    try { r.start(); toast('Say the song name…'); } catch { /* already listening */ }
  },
  'share-result': () => {
    const v = S.table; if (!v) return;
    const winner = v.winnerToken === S.token ? 'I won' : `${v.members.find(m => m.token === v.winnerToken)?.name || 'Someone'} won`;
    shareResult(v, `${winner} a round of Antakshari on Mehfil! 🎤 ${v.trail.filter(t => t.song).length} songs sung. Play with me:`, `${location.origin}/?t=${v.code}`);
  },
  profile: arg => { S.ptab = 'photos'; openProfile(arg); },
  ptab: arg => { const [k, tok] = arg.split('|'); S.ptab = k; S.noCount = true; openProfile(tok); S.noCount = false; },
  'profile-me': () => { S.ptab = 'photos'; openProfile(S.token); },
  'edit-profile': () => openEditProfile(),
  'copy-profile': () => copy(`${location.origin}/?u=${S.me.handle}`, 'Profile link copied'),
  'save-profile': () => saveProfile(),
  'delete-profile': () => modal(`<h3>Delete your profile?</h3><p>Your name, username, photos and stats are removed from Mehfil. This can't be undone.</p><div class="row"><button class="btn btn-primary" data-act="close">Keep it</button><button class="btn btn-line" data-act="delete-yes">Delete</button></div>`),
  'delete-yes': () => { send('profile:delete'); },
  close: () => closeModal(),
  seed: arg => { if (S.form) { S.form.draft.defaultSeed = arg; renderProfileForm(S.form.sel, { mode: S.form.mode, draft: S.form.draft }); } },
  'no-photo': () => { if (S.form) { S.form.draft.photo = null; S.form.draft.photoChanged = true; renderProfileForm(S.form.sel, { mode: S.form.mode, draft: S.form.draft }); } },
  'rm-post': arg => { if (S.form) { S.form.draft.posts.splice(Number(arg), 1); S.form.draft.postsChanged = true; renderProfileForm(S.form.sel, { mode: S.form.mode, draft: S.form.draft }); } },
  lightbox: arg => modal(`<div class="lightbox"><img src="${esc(arg)}" alt=""></div>`),
  follow: (arg, el) => {
    send('follow', { token: arg });
    if (el && !/Following|★/.test(el.textContent)) heartPop(el);
  },
  // 24. Block asks first (Cancel is the main button); after a report you can also block in one tap.
  block: arg => {
    const p = S.lobby.people.find(x => x.token === arg) || S.table?.members.find(m => m.token === arg);
    const first = esc(String(p?.name || 'this singer').split(' ')[0]);
    modal(`<h3>Block ${first}?</h3><p>You won't see each other on Mehfil: not on home, not at tables, not in chat. You can unblock later from their profile.</p>
      <div class="row"><button class="btn btn-primary" data-act="close">Cancel</button><button class="btn btn-line" data-act="block-yes" data-arg="${esc(arg)}">Block</button></div>`);
  },
  'block-yes': arg => { send('block', { token: arg }); closeModal(); },
  report: arg => modal(`<h3>Report this singer</h3><p>What's wrong?</p><div class="chips">${['Rude or abusive', 'Inappropriate photo', 'Spam or fake', 'Other'].map(r => `<button class="chip" data-act="report-send" data-arg="${esc(arg)}|${r}">${r}</button>`).join('')}</div><div class="row"><button class="btn btn-text" data-act="close">Cancel</button></div>`),
  'report-send': arg => {
    const [tok, reason] = arg.split('|');
    send('report', { token: tok, reason });
    modal(`<h3>Thanks for telling us</h3><p>We'll look into it. Reports are private: they won't know it was you.</p>
      <div class="row"><button class="btn btn-primary" data-act="close">Done</button><button class="btn btn-line" data-act="block-yes" data-arg="${esc(tok)}">Also block</button></div>`);
  },
  privacy: () => modal(`<h3>Privacy</h3><p>Mehfil stores your name, username, city, bio, photos, singing stats and reports. Others can see your name, username, city, bio, photos and stats. Use "Delete my profile" on your profile to remove them.</p><p>Instant replay: while someone sings at your table, your phone keeps the sound of their turn only until the table has voted, so you can hear it again before you vote. The Sur meter also works only on your phone. Neither is uploaded or saved.</p><p>This device keeps a private key that proves it is you, and a signed copy of your profile and points, so you stay signed in. Clearing this browser's data removes them.</p><p>If Mehfil itself hits an error, the server log gets what broke and where (not who you are), so it can be fixed.</p><div class="row"><button class="btn btn-primary" data-act="close">OK</button></div>`),
  'invite-yes': arg => { send('invite:respond', { fromToken: arg, accept: true }); S.invites.shift(); closeModal(); if (S.invites.length) renderInvite(); },
  'invite-no': arg => { send('invite:respond', { fromToken: arg, accept: false }); S.invites.shift(); closeModal(); if (S.invites.length) renderInvite(); },
  leave: () => {
    // Leaving in the middle of a game loses your seat, so ask first.
    const v = S.table, me = v && myMember(v);
    if (v?.type === 'game' && v.state === 'playing' && me?.role === 'singer' && me.lives > 0) {
      closeSheet();
      return modal(`<h3>Leave the game?</h3><p>You'll lose your seat in this round.</p>
        <div class="row"><button class="btn btn-primary" data-act="close">Keep singing</button><button class="btn btn-line" data-act="leave-yes">Leave</button></div>`);
    }
    ACT['leave-yes']();
  },
  'leave-yes': () => { closeModal(); send('table:leave'); leaveLocal(); },
  start: () => send('table:start'),
  set: arg => {
    const [k, raw] = arg.split('=');
    const val = ['theme', 'lang', 'voice', 'botLevel'].includes(k) ? raw : Number(raw);
    send('table:settings', { settings: { [k]: val } });
  },
  'toggle-teams': () => send('table:settings', { settings: { teams: !S.table.settings.teams } }),
  kick: arg => { if (confirm('Remove this singer from the table?')) send('table:kick', { token: arg }); },
  'song-done': () => {
    const song = $('#in-song')?.value || '';
    const payload = { song, lastWord: S.pickedLetter || song.trim().split(/\s+/).pop() || '', dedic: S.dedic || '' };
    const go = () => { clearUndo(); send('turn:done', payload); S.draft = {}; S.pickedLetter = null; S.dedic = null; store.set('ak-tut', 'seen'); };
    // 7. A name close to a known song (a typo or two) asks "Did you mean …?" first.
    const near = !S.skipFix && closeTitle(song, S.table?.titles || []);
    S.skipFix = false;
    if (near) return modal(`<h3>Did you mean “${esc(near)}”?</h3><p class="muted">You typed “${esc(song.trim())}”.</p>
      <div class="row"><button class="btn btn-primary" data-act="fix-use" data-arg="${esc(near)}">Use “${esc(near)}”</button><button class="btn btn-line" data-act="fix-keep">Keep mine</button></div>`);
    // 5. A typo? 2.5 s to undo before the song goes to the vote (only when there is time left, and only for a real name).
    const v = S.table, left = v?.turnEndsAt ? v.turnEndsAt - (Date.now() + S.offset) : 0;
    if (song.trim().length < 2 || left < 8000 || store.get('ak-undo') === 'off') return go();
    clearUndo();
    const bar = document.createElement('div');
    bar.className = 'undobar'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span>Sending “${esc(song.trim())}”…</span><button class="btn btn-text btn-sm" data-act="undo-done">Undo</button><i></i>`;
    document.body.appendChild(bar);
    S.undo = setTimeout(go, 2500);
  },
  'undo-pref': () => store.set('ak-undo', store.get('ak-undo') === 'off' ? 'on' : 'off'),
  'undo-done': () => { clearUndo(); $('#in-song')?.focus(); },
  pass: () => { closeModal(); send('turn:pass'); },
  hint: () => { closeModal(); send('turn:hint'); },
  vote: arg => send('vote', { vote: arg }),
  quick: arg => send('chat', { text: arg }),
  react: arg => { send('react', { emoji: arg }); const t = $('#react-tray'); if (t) t.hidden = true; },
  'react-tray': () => toggleTray(),
  'mic-dock': () => { const v = S.table; if (v && callModeOf(v)) ACT.mic(); else toast("In turns mode only the singer's mic is on"); },
  sheet: arg => openSheet(arg),
  'sheet-close': () => closeSheet(),
  mic: () => { S.micOn = !S.micOn; ensureMic().then(applyMic); renderAction(); renderDock(); },
  'mic-retry': () => { retryMic().then(() => { applyMic(); renderTable(); }); },
  // "Tap to hear" stays until every voice really plays.
  hear: () => {
    S.actx?.resume?.();
    Promise.allSettled([...S.peers.values()].map(p => p.audio.play())).then(rs => { S.audioBlocked = rs.some(r => r.status === 'rejected'); renderTable(); });
  },
  stage: () => send('stage:take'),
  'queue-next': () => send('queue:next'),
  'mic-test': () => micTest(),
  music: () => {
    if (S.amb) stopAmbience(); else startAmbience();
    store.set('ak-music', S.amb ? 'on' : 'off');
    if (S.table) renderTable();
  },
  'share-wa': () => {
    const v = S.table; if (!v) return;
    const link = `${location.origin}/?t=${v.code}`;
    shareLink(v.type === 'jam' ? `Come sing with me on Mehfil! 🎶 Table ${v.code}. Tap to join:` : `Let's play Antakshari on Mehfil! 🎤 Table ${v.code}. Tap to join:`, link);
  },
  copy: () => { if (S.table) copy(`${location.origin}/?t=${S.table.code}`, 'Table link copied'); },
  'copy-code': () => { if (S.table) copy(S.table.code, `Code ${S.table.code} copied`); },
};
// Phones with a share sheet get it (WhatsApp, Instagram, SMS…); others go straight to WhatsApp.
const inviteLabel = () => (navigator.share ? 'Invite friends' : 'Invite on WhatsApp');
// A picture of the result (1080x1350, the size Instagram and WhatsApp status use), drawn in the browser.
function loadImg(src) { return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
async function resultCard(v) {
  const W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  // 21. The share picture in the app's own look: light page, white card, one accent colour.
  g.fillStyle = '#f5f6fa'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#3c4fd6'; g.fillRect(0, 0, W, 16);
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(60, 230, W - 120, 1000, 36); g.fill();
  g.strokeStyle = '#e2e5ee'; g.lineWidth = 2; g.stroke();
  const gold = '#3c4fd6';
  // header: logo and name
  const logo = await loadImg('/icon-192.png');
  if (logo) g.drawImage(logo, 80, 70, 110, 110);
  g.fillStyle = gold; g.font = '700 64px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; g.textBaseline = 'middle';
  g.fillText('मेहफ़िल', 215, 128);
  // winner
  const winner = v.winnerTeam ? (v.winnerTeam === 'tie' ? 'A tie!' : `Team ${v.winnerTeam} wins!`) : `${v.members.find(m => m.token === v.winnerToken)?.name || 'Someone'} wins!`;
  g.textAlign = 'center';
  g.font = '130px serif'; g.fillText('🏆', W / 2, 340);
  g.fillStyle = '#171a23'; g.font = '700 74px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  g.fillText(winner.length > 22 ? winner.slice(0, 21) + '…' : winner, W / 2, 470);
  const songs = v.trail.filter(t => t.song);
  g.fillStyle = '#5d6475'; g.font = '500 40px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  g.fillText(`${songs.length} song${songs.length === 1 ? '' : 's'} sung · Antakshari`, W / 2, 545);
  // scores
  const ranked = [...v.members].sort((a, b) => b.score - a.score || (b.token === v.winnerToken) - (a.token === v.winnerToken)).slice(0, 4);
  g.textAlign = 'left';
  ranked.forEach((m, i) => {
    const y = 640 + i * 96;
    g.fillStyle = i === 0 ? '#eef0fb' : '#f5f6fa';
    g.beginPath(); g.roundRect(140, y - 40, 800, 80, 22); g.fill();
    g.fillStyle = i === 0 ? '#3c4fd6' : '#171a23'; g.font = '600 40px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    g.fillText(`${i === 0 ? '👑' : i + 1 + '.'}  ${m.name}${m.bot ? '  (AI)' : ''}`, 175, y + 2);
    g.textAlign = 'right'; g.fillText(String(m.score), 905, y + 2); g.textAlign = 'left';
  });
  // a few songs
  g.textAlign = 'center'; g.fillStyle = '#5d6475'; g.font = '400 34px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const songsTop = 640 + ranked.length * 96 + 50;
  // The song chain as letters (A → N → R …), then the last two songs.
  const letters = songs.length ? [songs[0].from, ...songs.map(t => t.next)].filter(Boolean) : [];
  if (letters.length) {
    g.fillStyle = gold; g.font = '700 40px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    g.fillText((letters.length > 9 ? '… ' : '') + letters.slice(-9).join(' → '), W / 2, songsTop);
    g.fillStyle = '#5d6475'; g.font = '400 34px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  }
  songs.slice(-2).forEach((t, i) => g.fillText(`🎵 ${t.song}`, W / 2, songsTop + (letters.length ? 62 : 0) + i * 52));
  // footer
  g.fillStyle = gold; g.font = '600 38px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  g.fillText('Play with me on Mehfil', W / 2, 1275);
  g.fillStyle = '#5d6475'; g.font = '400 30px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  g.fillText(location.host, W / 2, 1318);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}
async function shareResult(v, text, url) {
  try {
    const blob = await resultCard(v);
    const file = blob && new File([blob], 'mehfil-result.jpg', { type: 'image/jpeg' });
    if (file && navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], text: text + ' ' + url, title: 'Mehfil' });
    if (blob) { // no picture sharing here: save the picture, and share the link as usual
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'mehfil-result.jpg'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Result picture saved 📸');
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return; // the person closed the share sheet: do nothing more
    /* picture sharing not supported here: fall back to the link */
  }
  return shareLink(text, url);
}
function shareLink(text, url) {
  if (navigator.share) return navigator.share({ title: 'Mehfil', text, url }).catch(() => {});
  window.open(`https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`, '_blank', 'noopener');
}
function copy(text, ok) {
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => toast(ok), () => prompt('Copy this link:', text));
  else prompt('Copy this link:', text);
}
function saveProfile() {
  const f = S.form; if (!f) return;
  const d = f.draft;
  const payload = { name: (d.name || '').trim(), handle: d.handle, city: d.city, bio: d.bio, defaultSeed: d.defaultSeed };
  if (!payload.name) { toast('Type your name first'); $(f.sel + ' [data-f=name]')?.focus(); return; }
  if (d.photoChanged) { payload.photo = d.photo; if (d.photo) store.set('ak-photo', d.photo); else { try { localStorage.removeItem('ak-photo'); } catch { /* ignore */ } } }
  if (d.postsChanged) payload.posts = d.posts;
  if (!S.ready) { const b = $(f.sel + ' [data-act=save-profile]') || $('#modal-root .sheethead [data-act=save-profile]'); if (b) b.textContent = 'Connecting…'; }
  send('profile:update', payload);
}
function micTest() {
  S.micTesting = true;
  ensureMic().then(s => {
    if (!s) return toast('Mic is blocked');
    applyMic();
    modal(`<h3>Mic check 🎙</h3><p>Say a line of your favourite song.</p>
      <div class="meter"><i id="lvl"></i></div><p id="mt-msg" class="muted">Listening…</p>
      <div class="row"><button class="btn btn-primary" data-act="close">Done</button></div>`);
    const an = analyserFor(S.token);
    const loop = () => {
      if (!$('#lvl') || !an) return;
      an.getByteFrequencyData(an._buf);
      const lvl = Math.max(...an._buf) / 255;
      $('#lvl').style.width = Math.min(100, lvl * 220) + '%';
      if (lvl > .08) $('#mt-msg').textContent = 'We can hear you ✓ (use headphones to avoid echo)';
      requestAnimationFrame(loop);
    };
    loop();
  });
}

document.addEventListener('click', e => {
  if (e.target.matches('[data-sheet-scrim]')) { closeSheet(); return; }
  const scrim = e.target.matches('[data-scrim]') ? e.target : null;
  if (scrim) { if (S.modalDismiss) closeModal(); return; }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.tagName === 'A') e.preventDefault();
  const fn = ACT[el.dataset.act];
  // 28. A tiny tap feel on phones (follows the Sounds and vibration switch).
  if (fn && S.sfx && el.matches('.btn, .chip, .dk, .mode, .story')) navigator.vibrate?.(8);
  if (fn) fn(el.dataset.arg, el, e);
});
document.addEventListener('submit', e => {
  const form = e.target.dataset.form;
  if (!form) return;
  e.preventDefault();
  if (form === 'join-code') joinCode($('#code-in').value);
  if (form === 'chat') {
    const text = $('#chat-in').value.trim();
    if (text) send('chat', { text });
    $('#chat-in').value = '';
  }
  if (form === 'queue') {
    const title = $('#q-in').value.trim();
    if (title) send('queue:add', { title });
    $('#q-in').value = '';
  }
});


/* ---------- ambient loop, music preference and boot ---------- */
// Each person's seat glows teal with their voice, so you can see who is talking.
function seatLevels() {
  if (!S.table) return;
  $$('#t-stage .seat[data-tok]').forEach(el => {
    const an = analyserFor(el.dataset.tok);
    if (!an) return;
    an.getByteFrequencyData(an._buf);
    let peak = 0;
    for (let i = 1; i < an._buf.length; i++) if (an._buf[i] > peak) peak = an._buf[i];
    const lvl = (Math.round(Math.min(1, peak / 200) * 10) / 10).toFixed(1); // ten steps are plenty, and silence writes nothing
    if (el.dataset.lvl !== lvl) { el.dataset.lvl = lvl; el.style.setProperty('--lvl', lvl); }
  });
}
(function tick() { tickOnce(); seatLevels(); surTick(); requestAnimationFrame(tick); })();
// 55. No internet: say so plainly; Socket.IO reconnects by itself when the connection is back.
window.addEventListener('offline', () => { $('#netbar').textContent = "You're offline. Mehfil will reconnect when you're back."; $('#netbar').hidden = false; });
window.addEventListener('online', () => { $('#netbar').textContent = 'Reconnecting…'; if (socket.connected) $('#netbar').hidden = true; });
S.iceReady = fetch('/config').then(r => r.json()).then(c => { S.ice = c.iceServers; }).catch(() => {});
// Keyboard: Escape closes the open sheet or pop-up (not the 16+ question or an invite that is waiting).
// Enter or Space on a role="button" element (like the table code) acts like a tap.
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (S.sheet) { closeSheet(); return; }
    if ($('#modal-root .sheet') && S.modalDismiss) { closeModal(); return; }
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role=button][data-act]')) { e.preventDefault(); e.target.click(); }
});
// 16+ only: ask every time Mehfil is opened. Nothing connects until the answer is yes.
const AGE_KEY = 'ak-age-ok';
const ageOk = () => { try { return sessionStorage.getItem(AGE_KEY) === 'yes'; } catch { return false; } };
function ageGate() {
  const g = $('#agegate');
  g.innerHTML = `<div class="agebox">
      <picture><source srcset="/icon-96.webp" type="image/webp"><img class="agelogo" src="/icon-96.png" alt="" width="72" height="72"></picture>
      <h2 id="age-title">Are you 16 or older?</h2>
      <p>Mehfil is a live singing app with voice and video calls, made for people aged 16 and up.</p>
      <button class="btn btn-primary btn-block btn-lg" data-act="age-yes">Yes, I'm 16+</button>
      <button class="btn btn-text btn-block" data-act="age-no">No, I'm under 16</button>
    </div>`;
  g.hidden = false;
  setTimeout(() => g.querySelector('[data-act=age-yes]')?.focus(), 50);
}
translateDom(document.body);
if (ageOk()) socket.connect(); else ageGate();
if (firstVisit || !cached) showJoin();
else { S.me = cached.me; S.named = true; S.lobby = { people: [], tables: [] }; renderMe(); showLobby(); }
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  // A newer Mehfil was found: reload now on home, or as soon as you leave the table.
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data !== 'mehfil-updated' || S.updateReady) return;
    S.updateReady = true;
    const typing = !!$('#form-join [data-f=name]')?.value;
    if (!S.table && !typing) location.reload();
    else toast('Mehfil was updated. It will refresh when you leave this table.');
  });
}
})();
