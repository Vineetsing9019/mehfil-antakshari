// Antakshari Mehfil: lobby, shareable table links, game and jam tables, voting, chat, persistence.
const express = require('express');
const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');
const os = require('os');
const nodeCrypto = require('crypto');
const selfsigned = require('selfsigned');
const { Server } = require('socket.io');
const { makeBots, SONGS } = require('./bots');
const { librarySongsFor, songPerformance } = require('./songlib');
const QRCode = require('qrcode');

const PORT = Number(process.env.PORT) || 5090; // localhost:5090, or the host's port
const SECURE_PORT = 5443;                      // https for phones on this Wi-Fi (local only)
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const REPORTS_FILE = process.env.REPORTS_FILE || path.join(__dirname, 'reports.json');
const GRACE_MS = 60000;   // a dropped connection keeps its seat this long
const INVITE_MS = 20000;
const VOTE_MS = 6000;
const HINT_COST = 5;
const GAME_MAX = 6, JAM_MAX = 8, LISTENER_MAX = 10;
const CAM_MAX = 4; // video: at most this many cameras on at one table
const START_LETTERS = 'ABCDEGHJKMNPRST'.split('');
const REACTIONS = ['👏', '🔥', '🎶', '😂', '❤️', '🙌', '🥹', '🤩'];
const QUICK_CHAT = ['Wah wah! 👏', 'Ek aur! 🎶', 'Sur perfect 🎤', 'Haha 😂', 'Bahut khoob 🙌'];
const THEMES = {
  classic: { label: 'Classic', turnSec: 60, rule: 'Start with the letter in the middle.' },
  rapid:   { label: 'Rapid Fire', turnSec: 20, rule: 'Only 20 seconds a turn. Think fast!' },
  dhun:    { label: 'Dhun round', turnSec: 45, rule: 'Sing a tune you know well; the table judges it.' },
  decade:  { label: 'Decade: 90s only', turnSec: 60, rule: 'Only songs from the 1990s.' },
  actor:   { label: 'Actor round', turnSec: 60, rule: 'Only songs by the actor the singer names first.' },
};
const TURN_OPTIONS = [20, 30, 60, 90];
const LANGS = ['en', 'hi', 'mr'];
// Letters very few Hindi songs start with: a song on one of them earns 5 more points.
const TOUGH = new Set(['F', 'I', 'Q', 'U', 'V', 'X']);
const DEVA = { A: 'अ', B: 'ब', C: 'च', D: 'द', E: 'ए', F: 'फ', G: 'ग', H: 'ह', I: 'इ', J: 'ज', K: 'क', L: 'ल', M: 'म', N: 'न', O: 'ओ', P: 'प', Q: 'क', R: 'र', S: 'स', T: 'त', U: 'उ', V: 'व', W: 'व', X: 'क्स', Y: 'य', Z: 'झ' };
const DEFAULT_SEEDS = ['Mehfil', 'Sargam', 'Taal', 'Raag', 'Dhun', 'Geet', 'Sur', 'Lehar', 'Jhankaar', 'Tarana', 'Ghazal', 'Qawwali'];
const MAX_POSTS = 9;
// The app makes 320 px photos and 720 px pictures (JPEG), well under this; bigger ones are refused (they made every
// save of data.json slow and could fill the free server's memory).
const MAX_IMG_CHARS = 500e3;
const CODE_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// Who you are: each browser keeps a private key (64 hex letters) and shows it only to the server. The id that other
// people see (the "token" in every list, link and photo address) is a hash of that key, so knowing someone's id is
// not enough to be them. Before 13 Dec 2026 the id itself was the key, and it was sent to everyone.
const SECRET_RE = /^[a-f0-9]{64}$/;
const idOf = secret => nodeCrypto.createHash('sha256').update('mehfil:id:' + secret).digest('hex').slice(0, 32);
// A signed copy of each person's saved profile and points goes to their own browser ("keep"). The free host wipes its
// disk on every restart; when a person comes back with their key and their copy, the server checks its own signature
// and puts them back. Set KEEP_KEY on the host (render.yaml makes one) so copies stay valid across restarts.
const KEEP_KEY = process.env.KEEP_KEY || nodeCrypto.randomBytes(32).toString('hex');
const KEEP_EVERY_MS = Number(process.env.KEEP_EVERY_MS) || 15000;
if (!process.env.KEEP_KEY && process.env.PORT) console.warn('KEEP_KEY is not set: profiles will not survive a restart of this server.');
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const app = express();
app.use(require('compression')()); // gzip: pages and scripts download 3-4x smaller
// Basic safety headers: no MIME sniffing, no framing by other sites, no full URL (table codes) sent to other sites,
// and camera/microphone only for Mehfil itself.
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
    // Only Mehfil's own scripts can run; pictures may be photos (data:) or recordings (blob:).
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws: wss:; font-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
  });
  next();
});
// Pictures (icons, logo, link preview) are kept by the browser for a week, so repeat visits skip them;
// the page, script and styles stay revalidated (ETag) so a new version shows at once.
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, file) {
    if (file.endsWith('.png')) res.set('Cache-Control', 'public, max-age=604800');
  },
}));

// Voice relay for phones on mobile data (two phones behind carrier networks cannot reach each other directly).
// The old free public relay (openrelay.metered.ca) was switched off by its owner: tested 13 Dec 2026, no relay at all.
// Now: Cloudflare Realtime TURN (free allowance). Set CF_TURN_KEY_ID and CF_TURN_API_TOKEN on the host; the server
// asks Cloudflare for short-lived relay logins (one request an hour, shared by everyone) and the secret never reaches
// a browser. ICE_SERVERS (a JSON list of your own TURN servers) still wins if set. With neither, voices connect
// directly only, which fails for some pairs of phones on mobile data.
const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];
const FIXED_ICE = (() => { try { return process.env.ICE_SERVERS ? JSON.parse(process.env.ICE_SERVERS) : null; } catch { return null; } })();
const { CF_TURN_KEY_ID, CF_TURN_API_TOKEN } = process.env;
if (process.env.PORT && !FIXED_ICE && !(CF_TURN_KEY_ID && CF_TURN_API_TOKEN)) console.warn('No voice relay is set (ICE_SERVERS, or CF_TURN_KEY_ID + CF_TURN_API_TOKEN): some phones on mobile data will not hear each other.');
let iceCache = { at: 0, list: null };
async function iceServers() {
  if (FIXED_ICE) return [...STUN, ...FIXED_ICE];
  if (!CF_TURN_KEY_ID || !CF_TURN_API_TOKEN) return STUN;
  if (iceCache.list && Date.now() - iceCache.at < 3600e3) return iceCache.list;
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(CF_TURN_KEY_ID)}/credentials/generate-ice-servers`, {
      method: 'POST', signal: AbortSignal.timeout(4000),
      headers: { Authorization: `Bearer ${CF_TURN_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 86400 }),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const got = (await r.json()).iceServers;
    // Browsers block port 53, so those addresses only slow the connection down.
    const list = [].concat(got || []).map(s => ({ ...s, urls: [].concat(s.urls).filter(u => !/:53(\?|$)/.test(u)) })).filter(s => s.urls.length);
    iceCache = { at: Date.now(), list: [...STUN, ...list] };
    return iceCache.list;
  } catch (e) {
    console.warn('Voice relay logins failed:', e.message);
    return iceCache.list || STUN;
  }
}
// Health check for the host (Render pings it): cheap, no data, never cached.
const STARTED = Date.now();
const VERSION = (process.env.RENDER_GIT_COMMIT || 'dev').slice(0, 7);
app.get('/healthz', (req, res) => res.set('Cache-Control', 'no-store').json({ ok: true, version: VERSION, uptimeSec: Math.round((Date.now() - STARTED) / 1000), online: live.size, tables: tables.size }));
app.get('/config', async (req, res) => res.set('Cache-Control', 'no-store').json({ iceServers: await iceServers() }));
// Mehfil's own errors from phones (what broke and where, never who), so they can be fixed. At most 30 a minute go to the
// log, each line cleaned of control characters and cut short.
let clientErrors = 0;
setInterval(() => { clientErrors = 0; }, 60 * 1000).unref();
app.post('/client-error', express.json({ limit: '2kb', type: () => true }), (req, res) => {
  if (clientErrors++ < 30) {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const one = s => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 300);
    console.warn(`client error: ${one(b.msg)} @ ${one(b.where)} [${one(b.screen)}] ${one(b.ua)}`);
  }
  res.status(204).end();
});

const httpServer = http.createServer(app);
const pems = selfsigned.generate([{ name: 'commonName', value: 'antakshari.local' }], { days: 365, keySize: 2048 });
const httpsServer = https.createServer({ key: pems.private, cert: pems.cert }, app);
const io = new Server({ maxHttpBufferSize: 6e6 });
// At most 30 connections from one address at once (a family on one Wi-Fi is fine; a script opening thousands is not).
const perIp = new Map();
const ipOf = sock => String(sock.handshake.headers['x-forwarded-for'] || sock.handshake.address || '').split(',')[0].trim();
io.use((sock, next) => {
  const ip = ipOf(sock), n = perIp.get(ip) || 0;
  const local = !sock.handshake.headers['x-forwarded-for'] && /^(::1|127\.|::ffff:127\.)/.test(ip); // this computer (tests)
  if (n >= 30 && !local) return next(new Error('Too many connections from your network. Close some Mehfil tabs.'));
  perIp.set(ip, n + 1);
  sock.on('disconnect', () => { const m = (perIp.get(ip) || 1) - 1; if (m > 0) perIp.set(ip, m); else perIp.delete(ip); });
  next();
});
io.attach(httpServer);
io.attach(httpsServer);

/* ---------- state ---------- */
const people = new Map();   // token -> person (people who used the app; saved to data.json)
const bots = new Map();     // id -> bot person (not saved)
const live = new Map();     // token -> socket id, for people connected right now
const tables = new Map();   // code -> table
const personTable = new Map(); // token -> table code
const invites = new Map();  // `${from}>${to}` -> timeout

makeBots().forEach(b => bots.set(b.id, { ...b, token: b.id, bot: true }));

function loadData() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    (d.people || []).forEach(p => people.set(p.token, p));
  } catch { /* first run */ }
}
// Saving: write a temporary file, then rename it over data.json, so a crash mid-write never leaves half a file
// (a half file would lose every profile on the next start).
let saveTimer = null;
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const tmp = `${DATA_FILE}.tmp`;
  try {
    // Only people who made a profile are kept (a visitor who never typed a name is not saved).
    fs.writeFileSync(tmp, JSON.stringify({ people: [...people.values()].filter(p => p.name) }));
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) { console.error('Could not save data:', err.message); }
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}
// An unexpected error in one handler is logged and the server keeps running, so the other tables carry on.
process.on('uncaughtException', err => console.error('Unexpected error (server kept running):', err));
process.on('unhandledRejection', err => console.error('Unexpected rejection (server kept running):', err));
// When the host stops the server (a deploy or restart sends SIGTERM), save what is waiting first.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    if (saveTimer) saveNow();
    try { sendKeeps(); } catch { /* the server is closing anyway */ }
    setTimeout(() => process.exit(0), 300); // a moment for the last copies to leave
  });
}
loadData();
let reports = [];
try { reports = JSON.parse(fs.readFileSync(REPORTS_FILE, 'utf8')); if (!Array.isArray(reports)) reports = []; } catch { /* none yet */ }

/* ---------- helpers ---------- */
// Invisible characters and text-direction overrides are removed (they can make a name look like someone else's).
// Joiners used by Hindi/Marathi typing and emoji (U+200C, U+200D) are kept.
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const firstLetter = s => (String(s).match(/[a-z]/i) || [''])[0].toUpperCase();
const VOWELS = 'aeiouy';
// The next letter by sound: skip trailing vowels, so "hai" gives H and "pyaar" gives R.
function nextLetter(word) {
  const w = String(word).toLowerCase().replace(/[^a-z]/g, '');
  let i = w.length - 1;
  while (i > 0 && VOWELS.includes(w[i])) i--;
  return (w[i] || '').toUpperCase();
}
// Days, streaks, the daily letter and the weekly board follow India time (the day changes at midnight IST, not 5:30 am).
const IST_MS = 5.5 * 3600e3;
const istNow = () => new Date(Date.now() + IST_MS);
const today = () => istNow().toISOString().slice(0, 10);
// A basic bad-word filter for chat, names, cities and bios (English and common Hindi/Marathi abuse).
// The word keeps its first letter; the rest becomes stars. Song titles are not filtered.
const BAD_WORDS = /\b(f+u+c+k+\w*|motherf\w*|sh[i1]t+(?:ty|s|head)?|b[i1]tch\w*|bastard\w*|assholes?|cunts?|dicks?|sluts?|whores?|chut[iy]+[aey]*|madarch[o0]+d\w*|maderch[o0]+d\w*|bh?e?h?enc?h[o0]+d\w*|bhosd\w*|g[a@]a?ndu|randi(?:ya|yan|baaz)?|laud[ae]\w*|lavd[ae]\w*|lund\w*|bhadw[ae]\w*|chinal\w*|zavady[ae]\w*|haraami\w*|harami\w*)\b/gi;
const tidy = s => String(s || '').replace(BAD_WORDS, w => w[0] + '*'.repeat(w.length - 1));
// Days in a row the person opened Mehfil, ending today (or yesterday, so the streak shows until they play today).
function streakOf(days = []) {
  const set = new Set(days);
  const d = istNow();
  if (!set.has(d.toISOString().slice(0, 10))) d.setUTCDate(d.getUTCDate() - 1);
  let n = 0;
  while (set.has(d.toISOString().slice(0, 10))) { n++; d.setUTCDate(d.getUTCDate() - 1); }
  return n;
}
const weekKey = () => {
  const d = istNow(); d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return `${d.getUTCFullYear()}-W${Math.ceil(((d - y0) / 86400000 + 1) / 7)}`;
};
const isHuman = token => !bots.has(token);
const personOf = token => bots.get(token) || people.get(token);
const isOnline = token => bots.has(token) || live.has(token);
const blockedEither = (a, b) => (people.get(a)?.blocks || []).includes(b) || (people.get(b)?.blocks || []).includes(a);
// Follower counts, kept up to date as people follow, unfollow and delete (counting everyone on every update froze big
// tables: about 0.5 s per update with 20,000 saved people).
const followerTally = new Map();
const tallyAdd = (tok, d) => { const n = (followerTally.get(tok) || 0) + d; if (n > 0) followerTally.set(tok, n); else followerTally.delete(tok); };
const followersOf = token => followerTally.get(token) || 0;
for (const p of people.values()) for (const f of p.follows || []) tallyAdd(f, 1);

const RESERVED = new Set(['admin', 'mehfil', 'support', 'official', 'moderator', 'mod', 'staff', 'team', 'help', 'antakshari']);
function uniqueHandle(want, token) {
  const base = clean(want, 24).toLowerCase().replace(/[^a-z0-9._]+/g, '').replace(/^[._]+|[._]+$/g, '') || 'singer';
  const taken = h => RESERVED.has(h) || [...people.values()].some(p => p.token !== token && p.handle === h) || [...bots.values()].some(b => b.handle === h);
  let h = base, n = 1;
  while (taken(h)) h = `${base}${++n}`;
  return h;
}

function parseImage(s) {
  return typeof s === 'string' && s.length <= MAX_IMG_CHARS && IMG_RE.test(s) ? s : null;
}

// Applies the profile the browser sent. Keeps the old photo if none is sent.
function applyProfile(person, p) {
  person.name = tidy(clean(p.name, 20));
  person.handle = uniqueHandle(p.handle || person.name, person.token);
  person.city = tidy(clean(p.city, 30));
  person.bio = tidy(clean(p.bio, 120));
  person.defaultSeed = person.name || 'Singer'; // the classic default avatar is the person's initials
  if (p.photo !== undefined) person.photo = parseImage(p.photo);
  if (Array.isArray(p.posts)) person.posts = p.posts.slice(0, MAX_POSTS).map(parseImage).filter(Boolean);
  person.ver = (person.ver || 0) + 1;
  save();
}

const signKeep = body => nodeCrypto.createHmac('sha256', KEEP_KEY).update(body).digest('base64url');
// What is worth keeping about a person (not photos: the browser keeps its own photo and sends it back).
const keepState = p => JSON.stringify({ v: 1, token: p.token, name: p.name, handle: p.handle, city: p.city || '', bio: p.bio || '',
  sung: p.sung || 0, wins: p.wins || 0, passes: p.passes || 0, follows: (p.follows || []).slice(-500), blocks: (p.blocks || []).slice(-500),
  weekly: Object.fromEntries(Object.entries(p.weekly || {}).sort().slice(-26)), days: (p.days || []).slice(-120),
  songs: (p.songs || []).slice(-8), dailyDone: p.dailyDone || null, createdAt: p.createdAt || Date.now(), hadPhoto: !!p.photo });
const keepOf = state => { const body = Buffer.from(state).toString('base64url'); return `${body}.${signKeep(body)}`; };
// Puts a person back from their signed copy. Only when the signature is ours and the copy is for this very id.
function restoreKeep(token, keep) {
  if (typeof keep !== 'string' || keep.length > 80000) return null;
  const i = keep.lastIndexOf('.');
  if (i < 1) return null;
  const body = keep.slice(0, i), sig = Buffer.from(keep.slice(i + 1)), want = Buffer.from(signKeep(body));
  if (sig.length !== want.length || !nodeCrypto.timingSafeEqual(sig, want)) return null;
  let d;
  try { d = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (!d || d.v !== 1 || d.token !== token || !clean(d.name, 20)) return null;
  const ids = a => (Array.isArray(a) ? a.filter(x => typeof x === 'string' && /^[a-f0-9]{32}$/.test(x)).slice(-500) : []);
  const num = n => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const p = newPerson(token);
  p.name = tidy(clean(d.name, 20));
  p.handle = uniqueHandle(d.handle || p.name, token);
  p.city = tidy(clean(d.city, 30)); p.bio = tidy(clean(d.bio, 120));
  p.defaultSeed = p.name;
  p.sung = num(d.sung); p.wins = num(d.wins); p.passes = num(d.passes);
  p.follows = ids(d.follows); p.blocks = ids(d.blocks);
  p.weekly = Object.fromEntries(Object.entries(d.weekly && typeof d.weekly === 'object' ? d.weekly : {}).filter(([k, v]) => /^\d{4}-W\d{1,2}$/.test(k) && Number.isFinite(v)).slice(-26).map(([k, v]) => [k, num(v)]));
  p.days = (Array.isArray(d.days) ? d.days : []).filter(x => /^\d{4}-\d\d-\d\d$/.test(x)).slice(-120);
  p.songs = (Array.isArray(d.songs) ? d.songs : []).slice(-8);
  p.dailyDone = typeof d.dailyDone === 'string' ? d.dailyDone.slice(0, 10) : null;
  p.createdAt = num(d.createdAt) || Date.now();
  p.wantPhoto = !!d.hadPhoto;
  p.ver = 1;
  return p;
}

function newPerson(token) {
  return { token, name: '', handle: '', city: '', bio: '', photo: null, defaultSeed: DEFAULT_SEEDS[0], posts: [],
    sung: 0, wins: 0, passes: 0, follows: [], blocks: [], weekly: {}, days: [], ver: 0, createdAt: Date.now() };
}

// A short friend code (MEH-XXXXX) made from the person's private token: easy to read out, no confusable letters.
const FC_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const friendCode = token => 'MEH-' + [...require('crypto').createHash('sha256').update('fc:' + token).digest()].slice(0, 5).map(b => FC_ALPHA[b % FC_ALPHA.length]).join('');
// The public view of a person, as seen by `viewer`.
function publicPerson(token, counts) {
  const p = personOf(token);
  if (!p) return null;
  const t = tables.get(personTable.get(token));
  const status = !t ? 'free' : t.state === 'playing' ? 'playing' : t.type === 'jam' ? 'jam' : 'room';
  const badges = badgesOf(p);
  const bot = bots.has(token);
  return {
    token, bot, name: p.name, handle: p.handle, city: p.city || '', bio: p.bio || (bot ? '' : 'Singing on Antakshari 🎶'),
    // AI singers are labelled as AI: no blue tick, no follower count.
    verified: !bot && !!p.verified, defaultSeed: p.defaultSeed,
    photo: bot ? p.photo : p.photo ? `/p/${token}/photo?v=${p.ver}` : null,
    posts: bot ? [] : (p.posts || []).map((_, i) => `/p/${token}/post/${i}?v=${p.ver}`),
    sung: p.sung || 0, wins: p.wins || 0, followers: bot ? 0 : counts ? counts.get(token) || 0 : followersOf(token), badges, status,
    streak: bot ? 0 : streakOf(p.days),
    recent: bot ? [] : (p.songs || []).slice(-8).reverse(),
    friendCode: bot ? null : friendCode(token),
    daily: bot ? null : { letter: dailyLetter(), done: p.dailyDone === today() },
    // A table's code is shared only if the table is open; link-only tables stay private.
    online: isOnline(token), tableCode: t && !t.settings.private ? t.code : null,
    tableType: t && !t.settings.private ? t.type : null,
  };
}

function badgesOf(p) {
  const badges = [];
  if (p.sung >= 1) badges.push('First song 🎤');
  if (p.sung >= 10) badges.push('Ten songs 🔟');
  if (p.wins >= 1) badges.push('Winner 🏆');
  if (p.sung >= 3 && p.passes === 0) badges.push('Never passed ✨');
  if ((p.days || []).length >= 5) badges.push('Regular 📅');
  return badges;
}
// Tells a person about badges they have just earned, and sends their updated profile.
function noteBadges(token, before) {
  const p = people.get(token);
  if (!p) return;
  badgesOf(p).filter(b => !before.includes(b)).forEach(b => emitTo(token, 'badge', b));
  emitTo(token, 'me:update', publicPerson(token));
}

// 72. Daily challenge: one letter a day for everyone.
const dailyLetter = () => START_LETTERS[Math.floor((Date.now() + IST_MS) / 86400000) % START_LETTERS.length];

/* ---------- photo routes ---------- */
function sendDataUrl(res, s) {
  if (!s) return res.sendStatus(404);
  const m = /^data:(image\/\w+);base64,(.+)$/.exec(s);
  res.type(m[1]).set({ 'Cache-Control': 'max-age=86400', 'X-Robots-Tag': 'noindex' }).send(Buffer.from(m[2], 'base64'));
}
app.get('/p/:token/photo', (req, res) => sendDataUrl(res, people.get(req.params.token)?.photo));
app.get('/p/:token/post/:i', (req, res) => sendDataUrl(res, people.get(req.params.token)?.posts?.[Number(req.params.i)]));

app.get('/qr/:code.svg', (req, res) => {
  const code = String(req.params.code || '').toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) return res.sendStatus(404);
  const origin = `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`;
  QRCode.toString(`${origin}/?t=${code}`, { type: 'svg', margin: 1, color: { dark: '#171a23', light: '#ffffff' } }, (err, svg) => {
    if (err) return res.sendStatus(500);
    res.type('image/svg+xml').set({ 'Cache-Control': 'max-age=3600', 'X-Robots-Tag': 'noindex' }).send(svg);
  });
});

app.get('/leaderboard', (req, res) => {
  const wk = weekKey();
  const rows = [...people.values()]
    .map(p => ({ token: p.token, name: p.name, handle: p.handle, points: p.weekly?.[wk] || 0 }))
    .filter(r => r.points > 0 && r.name)
    .sort((a, b) => b.points - a.points).slice(0, 10);
  // All time: every week's points added up.
  const all = [...people.values()]
    .map(p => ({ token: p.token, name: p.name, handle: p.handle, points: Object.values(p.weekly || {}).reduce((a, b) => a + b, 0) }))
    .filter(r => r.points > 0 && r.name && !bots.has(r.token))
    .sort((a, b) => b.points - a.points).slice(0, 10);
  res.set('Cache-Control', 'public, max-age=30').json({ week: wk, rows, all });
});

/* ---------- lobby broadcasts (filtered per viewer) ---------- */
// Load test (28 Nov 2026): with 200 singers online, every join or leave rebuilt the full list of everyone for
// everyone and recounted followers for each name, so sign-up took up to 32 s and tables never seated.
// Now one update is built per burst of changes, followers are counted once, and each person gets a short list:
// people they follow, the AI singers and up to LOBBY_PEOPLE other singers (free ones first), plus the totals.
// "Find a friend" searches everyone on the server ('find').
const LOBBY_PEOPLE = 30, LOBBY_TABLES = 20;
function followerCounts() { return followerTally; }
// Everyone who can show up in a lobby, built once per update.
function lobbyCrowd() {
  const counts = followerCounts();
  const view = token => {
    const x = publicPerson(token, counts);
    return x;
  };
  const humans = [...live.keys()].filter(t => people.get(t)?.name).map(view).filter(Boolean)
    .sort((a, b) => (a.status === 'free' ? 0 : 1) - (b.status === 'free' ? 0 : 1));
  const open = [...tables.values()]
    .filter(t => t.state !== 'hidden' && !t.settings.private && [...t.members.keys()].some(isHuman) && t.members.size < capacity(t));
  return { humans, open };
}
function peopleFor(viewer, crowd = lobbyCrowd()) {
  const follows = new Set(people.get(viewer)?.follows || []);
  const ok = x => x.token !== viewer && !blockedEither(viewer, x.token);
  const friends = [], others = [];
  for (const x of crowd.humans) {
    if (!ok(x)) continue;
    if (follows.has(x.token)) friends.push({ ...x, followed: true });
    else if (others.length < LOBBY_PEOPLE) others.push({ ...x, followed: false });
  }
  // AI singers stay out of the lobby: they make no sound, so they only sing in Practice.
  return [...friends, ...others];
}
const tableCard = t => ({ code: t.code, type: t.type, host: personOf(t.hostToken)?.name || 'Host',
  count: t.members.size, max: capacity(t), state: t.state, theme: THEMES[t.settings.theme]?.label || '',
  lang: t.type === 'game' ? ({ en: 'English', hi: 'हिन्दी', mr: 'मराठी' })[t.settings.lang] : '' });
function tablesFor(viewer, crowd = lobbyCrowd()) {
  return crowd.open.filter(t => ![...t.members.keys()].some(m => blockedEither(viewer, m)));
}
function lobbyFor(token, crowd = lobbyCrowd()) {
  const open = tablesFor(token, crowd);
  return { people: peopleFor(token, crowd), tables: open.slice(0, LOBBY_TABLES).map(tableCard),
    online: crowd.humans.filter(x => x.token !== token).length, tablesTotal: open.length };
}
// Many changes close together (a burst of joins) become one update: within 100 ms, or 1 s when it is busy.
let lobbyTimer = null;
function pushLobby() {
  if (lobbyTimer) return;
  lobbyTimer = setTimeout(() => {
    lobbyTimer = null;
    const crowd = lobbyCrowd();
    for (const [token, sid] of live) io.to(sid).emit('lobby', lobbyFor(token, crowd));
  }, live.size > 200 ? 1000 : 100);
}
// Find a friend: everyone online whose name or @username matches (up to 8, real people first).
function findPeople(viewer, q) {
  const s = clean(q, 30).toLowerCase().replace(/^@/, '');
  if (!s) return [];
  const counts = followerCounts();
  // A friend code finds that one person (when online).
  const fc = /^meh-?([a-z0-9]{5})$/.exec(s.replace(/\s+/g, ''));
  if (fc) {
    const want = 'MEH-' + fc[1].toUpperCase();
    const hit = [...live.keys()].find(t => t !== viewer && friendCode(t) === want && !blockedEither(viewer, t) && personOf(t)?.name);
    return hit ? [{ ...publicPerson(hit, counts), followed: (people.get(viewer)?.follows || []).includes(hit) }] : [];
  }
  const follows = new Set(people.get(viewer)?.follows || []);
  return [...live.keys()]
    .filter(t => t !== viewer && !blockedEither(viewer, t))
    .map(t => personOf(t)).filter(p => p?.name && (`${p.name} ${p.handle}`).toLowerCase().includes(s))
    .slice(0, 8).map(p => ({ ...publicPerson(p.token, counts), followed: follows.has(p.token) }));
}
function capacity(t) { return t.type === 'jam' ? JAM_MAX : GAME_MAX + LISTENER_MAX; }

/* ---------- tables ---------- */
function newCode() {
  let c;
  do { c = Array.from({ length: 6 }, () => CODE_ALPHA[Math.floor(Math.random() * CODE_ALPHA.length)]).join(''); }
  while (tables.has(c));
  return c;
}
function createTable(type, hostToken, settings = {}) {
  const t = {
    code: newCode(), type, hostToken, members: new Map(), order: [],
    state: type === 'jam' ? 'jam' : 'lobby',
    settings: { theme: 'classic', turnSec: 60, lives: 3, teams: false, lang: 'en', voice: 'call', private: false, botLevel: 'normal', ...pick(settings) },
    letter: null, turnIdx: 0, turnEndsAt: null, timer: null, botTimer: null, verifyTimer: null, verifying: null,
    trail: [], chat: [], claps: 0, clapTotals: new Map(), winnerToken: null, winnerTeam: null, crowdFav: null,
    queue: [], nowPlaying: null, stage: null, botSong: null, botSing: null, createdAt: Date.now(),
  };
  tables.set(t.code, t);
  return t;
}
const hasTheme = x => typeof x === 'string' && Object.hasOwn(THEMES, x);
function pick(s) {
  const out = {};
  if (hasTheme(s.theme)) { out.theme = s.theme; out.turnSec = THEMES[s.theme].turnSec; }
  if (TURN_OPTIONS.includes(Number(s.turnSec))) out.turnSec = Number(s.turnSec);
  if (Number.isInteger(Number(s.lives)) && s.lives >= 1 && s.lives <= 5) out.lives = Number(s.lives);
  if (typeof s.teams === 'boolean') out.teams = s.teams;
  if (['turns', 'call'].includes(s.voice)) out.voice = s.voice;
  if (LANGS.includes(s.lang)) out.lang = s.lang;
  if (typeof s.private === 'boolean') out.private = s.private;
  if (['easy', 'normal', 'hard'].includes(s.botLevel)) out.botLevel = s.botLevel;
  return out;
}
const turnMs = t => (t.settings.turnSec || 60) * 1000;
const currentToken = t => t.order[t.turnIdx];
const memberOf = (t, token) => t.members.get(token);
const singersIn = t => [...t.members.values()].filter(m => m.role === 'singer');

// Returns an error message, or null when `token` may join `t`.
function joinable(t, token) {
  if ([...t.members.keys()].some(m => blockedEither(token, m))) return "That table isn't available for you";
  if (t.members.size >= capacity(t)) return t.type === 'jam' ? `This jam is full (${JAM_MAX} people)` : 'This table is full';
  if (t.type === 'game' && t.state === 'playing' && t.members.size >= GAME_MAX + LISTENER_MAX) return 'Too many listeners right now';
  if (t.type === 'game' && t.state !== 'playing' && singersIn(t).length >= GAME_MAX) return `This table is full (${GAME_MAX} singers)`;
  return null;
}

function joinTable(t, token, opts = {}) {
  if (personTable.has(token)) {
    if (personTable.get(token) === t.code) return;
    leaveTable(token);
  }
  const role = t.type === 'game' && t.state === 'playing' ? 'listener' : 'singer';
  t.members.set(token, { token, role, online: true, lives: t.settings.lives, score: 0, team: null, graceTimer: null });
  personTable.set(token, t.code);
  if (isHuman(token)) { const p = people.get(token); if (p && p.name) addChat(t, null, `${p.name} joined the table`); }
  if (opts.silent !== true) pushTable(t);
  pushLobby();
}

function leaveTable(token, why = 'left') {
  const code = personTable.get(token);
  const t = code && tables.get(code);
  if (!t) return;
  const sid = live.get(token);
  if (sid) io.to(sid).emit('table', null);
  personTable.delete(token);
  const m = t.members.get(token);
  if (m?.graceTimer) clearTimeout(m.graceTimer);
  const idx = t.order.indexOf(token);
  t.members.delete(token);
  t.order = t.order.filter(x => x !== token);
  t.clapTotals.delete(token);
  if (t.stage === token) t.stage = null;
  if (t.verifying?.token === token) { t.verifying = null; clearTimeout(t.verifyTimer); }
  const name = personOf(token)?.name || 'Someone';
  dropCopy(token);
  if (!t.members.size || ![...t.members.keys()].some(isHuman)) {
    [...t.members.keys()].forEach(x => { personTable.delete(x); dropCopy(x); });
    clearTimeout(t.timer); clearTimeout(t.botTimer); clearTimeout(t.verifyTimer);
    tables.delete(t.code);
    pushLobby();
    return;
  }
  if (t.hostToken === token) t.hostToken = [...t.members.keys()].find(isHuman);
  if (why === 'kicked') addChat(t, null, `${name} was removed by the host`);
  else if (why === 'timeout') addChat(t, null, `${name} lost connection`);
  else addChat(t, null, `${name} left the table`);
  if (t.type === 'game' && t.state === 'playing') {
    // Was it the singer who left? (Checked before moving the turn, or the singer after them lost their turn.)
    const wasSinger = idx !== -1 && idx === t.turnIdx;
    if (idx !== -1 && idx < t.turnIdx) t.turnIdx--;
    if (wasSinger) {
      // the singer left: pass the letter on
      t.turnIdx = (t.turnIdx - 1 + t.order.length) % Math.max(1, t.order.length);
      clearTimeout(t.timer); clearTimeout(t.botTimer);
      if (!checkOver(t)) nextTurn(t);
    } else if (!checkOver(t)) pushTable(t);
  } else pushTable(t);
  pushLobby();
}

// Replace the table's chat with the new message, keeping the last 80.
// Links in chat: only Mehfil's own links are kept; other links are hidden (spam, scams).
const LINK_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|in|net|org|io|xyz|link|ly|me|co|app|site|online|info|biz)(?:\/\S*)?/gi;
const hideLinks = s => s.replace(LINK_RE, u => (/mehfil-antakshari\.onrender\.com/i.test(u) ? u : '🔗 link hidden'));
function addChat(t, from, text, extra = {}) {
  if (from) text = hideLinks(tidy(text));
  const msg = { id: `${Date.now()}${Math.random().toString(36).slice(2, 6)}`, from, name: from ? personOf(from)?.name : 'Table', text, at: Date.now(), ...extra };
  t.chat.push(msg);
  if (t.chat.length > 80) t.chat.shift();
  for (const m of t.members.keys()) {
    if (!isHuman(m) || !live.has(m) || (from && blockedEither(m, from))) continue;
    io.to(live.get(m)).emit('chat', { table: t.code, msg });
  }
}

function viewFor(t, token) {
  const members = [...t.members.values()].map(m => {
    const pub = publicPerson(m.token) || {};
    return { token: m.token, name: pub.name || 'Singer', handle: pub.handle || '', photo: pub.photo || null,
      defaultSeed: pub.defaultSeed, bot: !!pub.bot, online: m.online, role: m.role, lives: m.lives, score: m.score,
      team: m.team, passes: personOf(m.token)?.passes || 0, claps: t.clapTotals.get(m.token) || 0,
      isHost: m.token === t.hostToken, isStage: t.stage === m.token, cam: !!m.cam, followed: (people.get(token)?.follows || []).includes(m.token) };
  });
  const v = t.verifying;
  const teamTotals = t.settings.teams ? { A: 0, B: 0 } : null;
  if (teamTotals) for (const m of t.members.values()) if (m.team) teamTotals[m.team] += m.score;
  return {
    code: t.code, type: t.type, state: t.state, isHost: t.hostToken === token, hostToken: t.hostToken,
    settings: t.settings, themeLabel: THEMES[t.settings.theme]?.label, themeRule: THEMES[t.settings.theme]?.rule,
    letter: t.letter, deva: t.letter ? DEVA[t.letter] : null,
    turn: t.state === 'playing' ? currentToken(t) : null, upNext: t.state === 'playing' ? upNext(t) : [], turnEndsAt: t.turnEndsAt, now: Date.now(), turnMs: turnMs(t),
    botSong: t.botSong, botSing: t.botSing, members, trail: t.trail.slice(-40),
    chat: t.chat.filter(msg => !(msg.from && blockedEither(token, msg.from))).slice(-80),
    claps: t.claps, teamTotals,
    verifying: v ? { singer: v.token, song: v.song, lastWord: v.lastWord, next: v.next, ends: v.ends, dedic: v.dedic || null,
      up: [...v.votes.values()].filter(x => x === 'up').length, down: [...v.votes.values()].filter(x => x === 'down').length,
      myVote: v.votes.get(token) || null, canVote: v.eligible.has(token) } : null,
    queue: t.queue, nowPlaying: t.nowPlaying, stage: t.stage,
    winnerToken: t.winnerToken, winnerTeam: t.winnerTeam, crowdFav: t.crowdFav,
    quickChat: QUICK_CHAT, reactions: REACTIONS, practice: !!t.practice, tough: t.state === 'playing' && TOUGH.has(t.letter), extraLeft: !(t.extraUsed && t.extraUsed.has(token)),
    titles: t.state === 'playing' && currentToken(t) === token
      ? [...librarySongsFor(t.letter, []).map(x => x.title), ...(SONGS[t.letter] || [])] : [],
  };
}
// Table updates close together (a burst of claps and chat) go out as one, 30 ms later, built from the table as it
// is then. Load test, 28 Nov 2026: every clap sent the whole table (with its chat) to everyone at it.
function pushTable(t) {
  if (t.pushTimer) return;
  t.pushTimer = setTimeout(() => {
    t.pushTimer = null;
    if (tables.get(t.code) !== t) return;
    for (const m of t.members.keys()) {
      if (isHuman(m) && live.has(m)) io.to(live.get(m)).emit('table', viewFor(t, m));
    }
  }, 30);
}
function broadcast(t, ev, data) {
  for (const m of t.members.keys()) if (isHuman(m) && live.has(m)) io.to(live.get(m)).emit(ev, data);
}

/* ---------- game flow ---------- */
function startGame(t) {
  t.extraUsed = new Set();
  // All members become singers for a new game (listeners join in), and all of them get turns.
  t.members.forEach(m => { m.role = 'singer'; m.lives = t.settings.lives; m.score = 0; m.team = null; });
  const singers = singersIn(t).map(m => m.token);
  if (t.settings.teams && singers.length >= 2) {
    const A = singers.filter((_, i) => i % 2 === 0), B = singers.filter((_, i) => i % 2 === 1);
    A.forEach(x => memberOf(t, x).team = 'A');
    B.forEach(x => memberOf(t, x).team = 'B');
    t.order = A.flatMap((x, i) => [x, B[i]]).filter(Boolean);
  } else t.order = singers;
  t.state = 'playing';
  t.winnerToken = null; t.winnerTeam = null; t.crowdFav = null; t.clapTotals = new Map(); t.rematchAsked = null;
  t.trail = [];
  t.letter = t.forceLetter || START_LETTERS[Math.floor(Math.random() * START_LETTERS.length)];
  t.forceLetter = null;
  t.turnIdx = 0;
  addChat(t, null, `Game on! Letter ${t.letter} · ${DEVA[t.letter]}. ${THEMES[t.settings.theme].rule}`);
  t.trail.push({ system: true, text: `Game on! First letter is ${t.letter} · ${DEVA[t.letter]}` });
  startTurn(t);
  pushLobby();
}

function startTurn(t) {
  clearTimeout(t.timer); clearTimeout(t.botTimer); clearTimeout(t.verifyTimer);
  t.verifying = null; t.botSong = null; t.botSing = null; t.claps = 0;
  const tok = currentToken(t);
  t.turnEndsAt = Date.now() + turnMs(t);
  t.turnStartedAt = Date.now();
  t.timer = setTimeout(() => loseLife(t, tok, 'ran out of time'), turnMs(t));
  if (bots.has(tok)) botTurn(t, tok);
  pushTable(t);
}

// A bot chooses a real song for the letter (sometimes it gets stuck), then sings for a few seconds.
function botTurn(t, id) {
  const used = [...t.trail.filter(x => x.song).map(x => x.song)];
  // A bot sings a library song (lyrics shown and spoken) whenever one is free for this letter.
  const libOptions = librarySongsFor(t.letter, used);
  let song = null, sing = null;
  const stuck = { easy: 0.3, normal: 0.08, hard: 0.02 }[t.settings.botLevel] ?? 0.08;
  if (Math.random() < stuck) { /* this time the bot can't think of a song */ }
  else if (libOptions.length) {
    sing = libOptions[Math.floor(Math.random() * libOptions.length)];
    song = sing.title;
  } else {
    const usedLower = used.map(s => s.toLowerCase());
    const options = (SONGS[t.letter] || []).filter(s => !usedLower.includes(s.toLowerCase()));
    song = options.length && Math.random() < 0.9 ? options[Math.floor(Math.random() * options.length)] : null;
  }
  t.botSong = song;
  // A library song is sung for about 35 seconds (or less on quick turns), repeating its lines to fill the time.
  const perf = sing ? songPerformance(sing, Math.max(8, Math.min(35, turnMs(t) / 1000 - 10))) : null;
  t.botSing = sing ? { id: sing.id, title: sing.title, lang: sing.lang, lines: sing.lines, sing: perf.lines, voice: bots.get(id).voice, g: bots.get(id).g } : null;
  const ms = sing ? perf.seconds * 1000 : song ? 5000 + Math.random() * 6000 : 6000 + Math.random() * 4000;
  t.botTimer = setTimeout(() => botFinish(t, id), ms);
}
// The bot ends its turn: its song goes to the vote, or it loses a life if it had none.
function botFinish(t, id) {
  if (t.state !== 'playing' || currentToken(t) !== id || t.verifying) return;
  const song = t.botSong;
  if (song) {
    const err = submitAttempt(t, id, song, song.split(' ').pop());
    if (err) loseLife(t, id, "couldn't think of a song");
  } else loseLife(t, id, "couldn't think of a song");
}

// A singer submits a song. Other people vote before it counts (or bots only: it counts at once).
function submitAttempt(t, token, song, lastWord, dedic) {
  if (t.state !== 'playing' || t.verifying || currentToken(t) !== token) return 'Wait for your turn';
  song = clean(song, 80);
  lastWord = clean(lastWord, 30);
  if (song.length < 2) return 'Type the song you sang';
  if (firstLetter(song) !== t.letter) return `The song has to start with "${t.letter}"`;
  if (t.trail.some(x => x.song && x.song.toLowerCase() === song.toLowerCase())) return 'That song has already been sung, pick another';
  const next = nextLetter(lastWord);
  if (!next) return 'Type the last word you sang';
  const fast = t.turnEndsAt - Date.now() > turnMs(t) * 2 / 3;
  const tough = TOUGH.has(t.letter);
  const eligible = new Set([...t.members.keys()].filter(m => m !== token && (bots.has(m) || live.has(m))));
  const secs = Math.max(1, Math.round((Date.now() - (t.turnStartedAt || Date.now())) / 1000));
  // A song can be dedicated to someone else at the table.
  dedic = typeof dedic === 'string' && dedic !== token && t.members.has(dedic) ? dedic : null;
  t.verifying = { token, song, lastWord, next, fast, tough, secs, dedic, votes: new Map(), eligible, ends: Date.now() + VOTE_MS };
  clearTimeout(t.timer); clearTimeout(t.botTimer);
  eligible.forEach(m => { if (bots.has(m)) t.verifying.votes.set(m, 'up'); });
  if (t.verifying.votes.size === eligible.size) resolveVerify(t);
  else { t.verifyTimer = setTimeout(() => resolveVerify(t), VOTE_MS); pushTable(t); }
  return null;
}

function castVote(t, token, vote) {
  const v = t.verifying;
  if (!v || !v.eligible.has(token) || !['up', 'down'].includes(vote)) return;
  v.votes.set(token, vote);
  if (v.votes.size === v.eligible.size) resolveVerify(t);
  else pushTable(t);
}

function resolveVerify(t) {
  const v = t.verifying;
  if (!v) return;
  clearTimeout(t.verifyTimer);
  t.verifying = null;
  const ups = [...v.votes.values()].filter(x => x === 'up').length;
  const downs = [...v.votes.values()].filter(x => x === 'down').length;
  if (!t.members.has(v.token)) return nextTurn(t);
  if (downs > ups) {
    const m = memberOf(t, v.token);
    m.lives = Math.max(0, m.lives - 1);
    t.trail.push({ system: true, by: v.token, text: `"${v.song}" was rejected by the table and ${personOf(v.token)?.name} lost a ❤` });
    return nextTurn(t);
  }
  const points = 10 + (v.fast ? 5 : 0) + (v.tough ? 5 : 0);
  const singer = memberOf(t, v.token);
  singer.score += points;
  const p = people.get(v.token);
  if (p) {
    const before = badgesOf(p);
    p.sung++;
    p.songs = [...(p.songs || []), { s: v.song, at: Date.now() }].slice(-30); // the last 30, for "Songs I sang"
    if (!p.days.includes(today())) p.days.push(today());
    // The weekly board counts only songs a real person accepted (the computer in Practice accepts anything).
    if ([...v.votes].some(([k, x]) => x === 'up' && isHuman(k))) {
      const wk = weekKey();
      p.weekly = p.weekly || {};
      p.weekly[wk] = (p.weekly[wk] || 0) + points;
    }
    if (firstLetter(v.song) === dailyLetter() && p.dailyDone !== today()) {
      p.dailyDone = today();
      emitTo(v.token, 'toast', `🎯 Daily challenge done: a song on ${dailyLetter()}!`);
    }
    save();
    noteBadges(v.token, before);
    botCheer(t, v.token);
  }
  t.trail.push({ by: v.token, song: v.song, lastWord: v.lastWord, from: t.letter, next: v.next, points, deva: DEVA[v.next], secs: v.secs, dedic: v.dedic || undefined, fast: !!v.fast, tough: !!v.tough });
  if (v.dedic && isHuman(v.dedic)) emitTo(v.dedic, 'toast', `💐 ${personOf(v.token)?.name || 'Someone'} sang “${v.song}” for you`);
  t.letter = v.next;
  nextTurn(t);
}

// An AI singer at the table cheers a person's good song in chat, with a reaction.
const CHEERS = ['Wah wah! 👏', 'Kya baat hai! 🔥', 'Sur perfect 🎤', 'Bahut khoob 🙌', 'Ek aur! 🎶', 'Maza aa gaya 😄'];
function botCheer(t, singer) {
  const fans = [...t.members.keys()].filter(m => bots.has(m));
  if (!fans.length || Math.random() > 0.7) return;
  const fan = fans[Math.floor(Math.random() * fans.length)];
  setTimeout(() => {
    if (!t.members.has(fan) || !tables.has(t.code)) return;
    addChat(t, fan, CHEERS[Math.floor(Math.random() * CHEERS.length)]);
    broadcast(t, 'react', { from: fan, emoji: ['👏', '🔥', '🙌'][Math.floor(Math.random() * 3)] });
  }, 1200 + Math.random() * 1500);
}

// The next (up to) 3 singers after the current one, in turn order, skipping anyone out of lives.
function upNext(t) {
  const out = [];
  for (let k = 1; k < t.order.length && out.length < 3; k++) {
    const tok = t.order[(t.turnIdx + k) % t.order.length];
    if (tok !== currentToken(t) && memberOf(t, tok)?.lives > 0 && !out.includes(tok)) out.push(tok);
  }
  return out;
}
function nextTurn(t) {
  if (checkOver(t)) return;
  let i = t.turnIdx;
  for (let k = 0; k < t.order.length; k++) {
    i = (i + 1) % t.order.length;
    if (memberOf(t, t.order[i])?.lives > 0) break;
  }
  t.turnIdx = i;
  startTurn(t);
}

function loseLife(t, token, why, { passed = false } = {}) {
  if (t.state !== 'playing' || currentToken(t) !== token || t.verifying) return;
  const m = memberOf(t, token);
  if (!m) return;
  m.lives = Math.max(0, m.lives - 1);
  if (passed && people.get(token)) { people.get(token).passes++; save(); }
  t.trail.push({ system: true, by: token, text: `${personOf(token)?.name} ${why} and lost a ❤${m.lives === 0 ? ' — out of the game' : ''}` });
  nextTurn(t);
}

function addWin(token) {
  const p = people.get(token);
  if (!p) return;
  const before = badgesOf(p);
  p.wins++;
  noteBadges(token, before);
}

function checkOver(t) {
  const alive = t.order.filter(tok => memberOf(t, tok)?.lives > 0);
  const humansAlive = alive.filter(isHuman).length;
  const enough = t.settings.teams
    ? new Set(alive.map(tok => memberOf(t, tok).team)).size >= 2
    : alive.length >= 2;
  if (enough && humansAlive > 0) return false;
  clearTimeout(t.timer); clearTimeout(t.botTimer); clearTimeout(t.verifyTimer);
  t.verifying = null; t.botSong = null; t.botSing = null;
  t.state = 'over';
  t.turnEndsAt = null;
  if (t.settings.teams) {
    const totals = { A: 0, B: 0 };
    t.members.forEach(m => { if (m.team) totals[m.team] += m.score; });
    t.winnerTeam = totals.A === totals.B ? 'tie' : totals.A > totals.B ? 'A' : 'B';
    t.winnerToken = [...t.members.values()].filter(m => m.team === t.winnerTeam).sort((a, b) => b.score - a.score)[0]?.token || null;
    if (t.winnerTeam !== 'tie') t.members.forEach(m => { if (m.team === t.winnerTeam && isHuman(m.token)) addWin(m.token); });
  } else {
    t.winnerToken = alive[0] && alive.length === 1 ? alive[0] : [...t.members.values()].sort((a, b) => b.score - a.score)[0]?.token || null;
    if (t.winnerToken && isHuman(t.winnerToken)) addWin(t.winnerToken);
  }
  let best = null, bestN = 0;
  t.clapTotals.forEach((n, tok) => { if (n > bestN) { best = tok; bestN = n; } });
  t.crowdFav = best;
  save();
  addChat(t, null, `Game over! ${t.winnerTeam ? (t.winnerTeam === 'tie' ? 'It is a tie' : `Team ${t.winnerTeam} wins`) : `${personOf(t.winnerToken)?.name || 'Someone'} wins`}`);
  pushTable(t);
  pushLobby();
  return true;
}

/* ---------- presence and invites ---------- */
function goOnline(token) {
  for (const p of people.values()) {
    if (p.follows.includes(token) && live.has(p.token)) {
      io.to(live.get(p.token)).emit('toast', `🎶 ${people.get(token)?.name} is online now`);
    }
  }
}

function sendInvite(fromToken, toToken) {
  const from = people.get(fromToken), to = personOf(toToken);
  if (!from || !to) return 'That singer is not available';
  if (fromToken === toToken) return null;
  if (blockedEither(fromToken, toToken)) return 'That singer is not available';
  if (!isOnline(toToken)) return `${to.name} is offline right now`;
  if (personTable.has(toToken)) return `${to.name} is already at a table`;
  const mine = tables.get(personTable.get(fromToken));
  if (mine && mine.type === 'game' && mine.state !== 'playing' && singersIn(mine).length >= GAME_MAX) return 'Your table is full';
  if (mine && joinable(mine, toToken)) return joinable(mine, toToken);
  const key = `${fromToken}>${toToken}`;
  if (invites.has(key)) return `Already waiting for ${to.name}`;
  invites.set(key, setTimeout(() => {
    invites.delete(key);
    emitTo(fromToken, 'invite:gone', { fromToken, toToken });
    emitTo(toToken, 'invite:gone', { fromToken, toToken });
    emitTo(fromToken, 'toast', `${to.name} didn't answer`);
  }, INVITE_MS));
  emitTo(toToken, 'invite', { fromToken, name: from.name, avatar: null, photo: publicPerson(fromToken)?.photo, defaultSeed: from.defaultSeed, ms: INVITE_MS, table: mine?.code || null });
  emitTo(fromToken, 'invite:sent', { toToken });
  emitTo(fromToken, 'toast', `Invite sent to ${to.name}`);
  if (bots.has(toToken)) setTimeout(() => respondInvite(fromToken, toToken, true), 1000 + Math.random() * 1500);
  return null;
}

function respondInvite(fromToken, toToken, accept) {
  const key = `${fromToken}>${toToken}`;
  if (!invites.has(key)) return emitTo(toToken, 'toast', 'That invite has expired');
  clearTimeout(invites.get(key));
  invites.delete(key);
  emitTo(fromToken, 'invite:gone', { fromToken, toToken });
  emitTo(toToken, 'invite:gone', { fromToken, toToken });
  const to = personOf(toToken);
  if (!accept) return emitTo(fromToken, 'toast', `${to?.name} said not now`);
  if (!isOnline(fromToken) || !to) return emitTo(toToken, 'toast', 'That singer has gone offline');
  let t = tables.get(personTable.get(fromToken));
  if (!t) { t = createTable('game', fromToken); joinTable(t, fromToken); }
  const err = joinable(t, toToken);
  if (err) return emitTo(toToken, 'toast', err);
  joinTable(t, toToken);
  emitTo(fromToken, 'toast', `${to.name} joined your table`);
}

// AI singers not sitting at any table, in random order.
function freeBots() {
  return [...bots.keys()].filter(b => !bots.get(b).copy && !personTable.has(b)).sort(() => Math.random() - 0.5);
}
// AI singers for a table: free ones first; when all 20 are busy, stand-ins (a copy of one: same name, voice and
// picture) that exist only for that table. Before 28 Nov 2026 only 10 people could play with AI at once
// (2 singers each) and everyone else got "All AI singers are busy" (load test, 200 singers).
let copyNo = 0;
function aiSingers(n, avoid = []) {
  const picks = freeBots().filter(b => !avoid.includes(b)).slice(0, n);
  const used = new Set([...avoid, ...picks].map(b => bots.get(b)?.base || b));
  const originals = [...bots.keys()].filter(b => !bots.get(b).copy).sort(() => Math.random() - 0.5);
  for (const base of originals) {
    if (picks.length >= n) break;
    if (used.has(base)) continue;
    const id = `${base}~${++copyNo}`;
    bots.set(id, { ...bots.get(base), id, token: id, base, copy: true });
    picks.push(id); used.add(base);
  }
  return picks;
}
// A stand-in is removed once it leaves its table.
function dropCopy(token) { if (bots.get(token)?.copy) bots.delete(token); }

// Every few seconds, each person online whose saved details changed gets a fresh signed copy.
const keepSent = new Map(); // token -> the state last sent
function sendKeeps() {
  for (const [token, sid] of live) {
    const p = people.get(token);
    if (!p || !p.name) continue;
    const st = keepState(p);
    if (keepSent.get(token) === st) continue;
    keepSent.set(token, st);
    io.to(sid).emit('keep', keepOf(st));
  }
}
setInterval(sendKeeps, KEEP_EVERY_MS).unref();

function emitTo(token, ev, data) {
  const sid = live.get(token);
  if (sid) io.to(sid).emit(ev, data);
}

/* ---------- socket handlers ---------- */
io.on('connection', socket => {
  let token = null;
  // Every handler gets an object (never null, a number or an array) and one bad message never reaches the error log
  // as a crash.
  const rawOn = socket.on.bind(socket);
  socket.on = (ev, fn) => rawOn(ev, (p, ack) => {
    try { fn(p && typeof p === 'object' && !Array.isArray(p) ? p : {}, ack); } catch (e) { console.error(`handler ${ev} failed:`, e.message); }
  });
  const toast = msg => socket.emit('toast', msg);
  const myTable = () => tables.get(personTable.get(token));
  // Spam guard: at most `max` chat messages (or reactions) in `ms`; extra ones are dropped, with one gentle note.
  const flood = (max, ms, note) => {
    let times = [], warned = 0;
    return () => {
      const now = Date.now();
      times = times.filter(x => now - x < ms);
      if (times.length >= max) {
        if (note && now - warned > ms) { warned = now; toast(note); }
        return true;
      }
      times.push(now);
      return false;
    };
  };
  const chatFlood = flood(5, 5000, 'Slow down a little: wait a few seconds before the next message');
  const reactFlood = flood(12, 3000);
  let lastChat = { text: '', at: 0 };
  const profileFlood = flood(10, 60000, 'Wait a minute before changing your profile again.');
  const findFlood = flood(20, 10000);
  const inviteFlood = flood(10, 60000, 'Too many invites. Wait a minute before inviting more.');
  const createFlood = flood(5, 30000, 'You are opening tables very fast. Wait a few seconds.');
  const socialFlood = flood(30, 60000, 'Wait a minute, please.');
  const queueFlood = flood(6, 30000, 'Wait a little before adding more songs.');
  const rtcFlood = flood(400, 10000);
  const reportFlood = flood(5, 60000);
  const named = () => !!people.get(token)?.name;

  socket.on('hello',(p = {}) => {
    // One person per connection: a second hello as someone else is ignored (it left "ghost" seats behind).
    if (token) {
      if (typeof p.secret === 'string' && SECRET_RE.test(p.secret) && idOf(p.secret) === token) socket.emit('me', { token, profile: publicPerson(token), named: !!people.get(token)?.name });
      return;
    }
    // The browser proves who it is with its private key; a browser without one is given one.
    const issued = !(typeof p.secret === 'string' && SECRET_RE.test(p.secret));
    const secret = issued ? nodeCrypto.randomBytes(32).toString('hex') : p.secret;
    token = idOf(secret);
    socket.data.token = token;
    const firstTime = !live.has(token);
    live.set(token, socket.id);
    let person = people.get(token);
    if (!person) {
      person = restoreKeep(token, p.keep) || newPerson(token);
      if (person.name) { person.follows.forEach(f => tallyAdd(f, 1)); save(); }
    }
    people.set(token, person);
    const d = today();
    if (!person.days.includes(d)) { person.days.push(d); person.days = person.days.slice(-400); if (person.name) save(); }
    const me = { token, profile: publicPerson(token), named: !!person.name };
    if (issued) me.secret = secret;
    if (person.name) { const st = keepState(person); keepSent.set(token, st); me.keep = keepOf(st); }
    if (person.wantPhoto && !person.photo) me.needPhoto = true;
    socket.emit('me', me);
    const code = personTable.get(token);
    const t = code && tables.get(code);
    if (t) {
      const m = memberOf(t, token);
      if (m) { clearTimeout(m.graceTimer); m.graceTimer = null; m.online = true; }
      pushTable(t);
    }
    if (firstTime) goOnline(token);
    pushLobby();
  });

  socket.on('profile:update', (p = {}) => {
    if (!token) return;
    const person = people.get(token);
    if (!person || !clean(p.name, 20)) return toast('Your name can’t be empty');
    if (profileFlood()) return;
    applyProfile(person, p);
    socket.emit('profile:saved', { handle: person.handle, profile: publicPerson(token) });
    const t = myTable();
    if (t) pushTable(t);
    pushLobby();
  });

  socket.on('table:create', (p = {}) => {
    if (!token || !people.get(token)?.name) return toast('Create your profile first');
    if (createFlood()) return;
    const type = p.type === 'jam' ? 'jam' : 'game';
    leaveTable(token);
    const t = createTable(type, token, p.settings || {});
    joinTable(t, token); // the waiting room itself says what to do next, so no toast
  });

  // Play now: a game with two AI singers that starts at once.
  socket.on('table:quick', (p = {}) => {
    if (!token || !people.get(token)?.name) return toast('Create your profile first');
    if (createFlood()) return;
    // Practice: one easy AI singer, 90 s a turn, tips on screen.
    const picks = aiSingers(p.practice ? 1 : 2);
    leaveTable(token);
    const t = createTable('game', token, p.practice ? { private: true, botLevel: 'easy', turnSec: 90 } : { private: true, botLevel: p.level });
    if (p.practice) t.practice = true;
    if (p.daily) t.forceLetter = dailyLetter();
    joinTable(t, token, { silent: true });
    picks.forEach(b => joinTable(t, b, { silent: true }));
    addChat(t, null, p.practice ? `Practice round with ${personOf(picks[0]).name}: easy, 90 s a turn, tips on screen.` : `${picks.map(b => personOf(b).name).join(' and ')} joined. Let's sing!`);
    startGame(t);
  });

  // The host adds an AI singer to a game that has not started.
  socket.on('table:addbot', () => {
    const t = myTable();
    if (!t || t.hostToken !== token || t.type !== 'game' || t.state === 'playing') return;
    if (singersIn(t).length >= GAME_MAX) return toast(`This table is full (${GAME_MAX} singers)`);
    const [b] = aiSingers(1, [...t.members.keys()].filter(m => bots.has(m)));
    joinTable(t, b, { silent: true });
    addChat(t, null, `${personOf(b).name} (AI singer) joined the table`);
    pushTable(t);
  });

  socket.on('table:join', (p = {}) => {
    if (!token) return;
    if (!named()) return toast('Type your name first');
    // A code, or a whole pasted link (…/?t=CODE).
    const raw = clean(p.code, 200);
    const t = tables.get((/[?&]t=([a-z0-9]{6})/i.exec(raw)?.[1] || raw.slice(0, 6)).toUpperCase());
    if (!t) return toast('No table with that code');
    if (personTable.get(token) === t.code) return pushTable(t);
    const err = joinable(t, token);
    if (err) return toast(err);
    joinTable(t, token);
  });

  socket.on('table:leave', () => {
    if (!token) return;
    leaveTable(token);
  });

  socket.on('table:settings', (p = {}) => {
    const t = myTable();
    if (!t || t.hostToken !== token) return;
    if (typeof p.settings?.private === 'boolean' && (t.type === 'jam' || t.state === 'playing')) {
      t.settings.private = p.settings.private;
      pushTable(t); pushLobby();
      return;
    }
    if (['easy', 'normal', 'hard'].includes(p.settings?.botLevel)) {
      t.settings.botLevel = p.settings.botLevel;
      pushTable(t);
      return;
    }
    if (t.state === 'playing' || t.type !== 'game') return;
    const next = pick({ ...t.settings, ...p.settings, theme: p.settings?.theme ?? t.settings.theme, turnSec: p.settings?.turnSec ?? t.settings.turnSec });
    if (hasTheme(p.settings?.theme) && p.settings.turnSec === undefined) next.turnSec = THEMES[p.settings.theme].turnSec;
    t.settings = { ...t.settings, ...next };
    if (typeof p.settings?.teams === 'boolean') t.settings.teams = p.settings.teams;
    pushTable(t);
    if (typeof p.settings?.private === 'boolean') pushLobby();
  });

  socket.on('table:start', () => {
    const t = myTable();
    if (!t || t.hostToken !== token || t.state === 'playing' || t.type !== 'game') return;
    if (t.members.size < 2) return toast('You need at least 2 singers');
    startGame(t);
  });

  socket.on('table:kick', (p = {}) => {
    const t = myTable();
    if (!t || t.hostToken !== token || p.token === token || !t.members.has(p.token)) return;
    const sid = live.get(p.token);
    leaveTable(p.token, 'kicked');
    if (sid) io.to(sid).emit('kicked', { code: t.code });
  });

  socket.on('turn:done', (p = {}) => {
    const t = myTable();
    if (!t) return;
    const err = submitAttempt(t, token, p.song, p.lastWord, p.dedic);
    if (err) toast(err);
  });

  // +10 seconds, once per singer per game, on your own turn.
  socket.on('turn:extra', () => {
    const t = myTable();
    if (!t || t.state !== 'playing' || t.verifying || currentToken(t) !== token) return;
    t.extraUsed = t.extraUsed || new Set();
    if (t.extraUsed.has(token)) return toast('You already used your extra time this game');
    t.extraUsed.add(token);
    clearTimeout(t.timer);
    t.turnEndsAt += 10000;
    t.timer = setTimeout(() => loseLife(t, token, 'ran out of time'), t.turnEndsAt - Date.now());
    addChat(t, null, `${personOf(token)?.name} took 10 more seconds ⏱`);
    pushTable(t);
  });

  // 59. The host can skip an AI singer's turn: its song goes straight to the vote.
  socket.on('turn:skipbot', () => {
    const t = myTable();
    if (!t) return;
    if (t.hostToken !== token) return toast('Only the host can skip');
    if (t.state !== 'playing' || t.verifying || !bots.has(currentToken(t))) return;
    clearTimeout(t.botTimer);
    botFinish(t, currentToken(t));
  });

  // 73. After a game, anyone can ask the host for a rematch.
  socket.on('rematch', () => {
    const t = myTable();
    if (!t || t.state !== 'over' || t.hostToken === token || t.rematchAsked?.has(token)) return;
    (t.rematchAsked = t.rematchAsked || new Set()).add(token);
    const name = personOf(token)?.name || 'Someone';
    addChat(t, null, `${name} wants a rematch! 🔁`);
    emitTo(t.hostToken, 'toast', `🔁 ${name} wants a rematch. Press Play again!`);
    toast('Asked the host for a rematch');
  });

  // Video: off by default, at any table, at most CAM_MAX cameras. (At open tables the app asks the person first.)
  socket.on('cam', (p = {}, ack) => {
    const t = myTable(), m = t && memberOf(t, token);
    const answer = ok => { if (typeof ack === 'function') ack(ok); };
    if (!m) return answer(false);
    if (!p.on) { m.cam = false; pushTable(t); return answer(true); }
    if (!m.cam && [...t.members.values()].filter(x => x.cam).length >= CAM_MAX) { toast(`Up to ${CAM_MAX} people can be on video`); return answer(false); }
    m.cam = true;
    pushTable(t);
    answer(true);
  });

  socket.on('turn:pass', () => {
    const t = myTable();
    if (t) loseLife(t, token, 'passed', { passed: true });
  });

  socket.on('turn:hint', () => {
    const t = myTable();
    if (!t || t.state !== 'playing' || currentToken(t) !== token || t.verifying) return;
    const m = memberOf(t, token);
    const used = new Set(t.trail.filter(x => x.song).map(x => x.song.toLowerCase()));
    const lib = librarySongsFor(t.letter, [...used]).map(x => x.title);
    const film = (SONGS[t.letter] || []).filter(s => !used.has(s.toLowerCase()));
    const titles = [...lib.sort(() => Math.random() - 0.5).slice(0, 1), ...film.sort(() => Math.random() - 0.5)].slice(0, 3);
    if (!titles.length) return toast('No hints left for this letter');
    if (m.score < HINT_COST) return toast(`A hint costs ${HINT_COST} points`);
    m.score -= HINT_COST;
    socket.emit('hints', { letter: t.letter, titles });
    pushTable(t);
  });

  socket.on('vote', (p = {}) => {
    const t = myTable();
    if (t) castVote(t, token, p.vote);
  });

  socket.on('chat', (p = {}) => {
    const t = myTable();
    const text = clean(p.text, 200);
    if (!t || !text || !memberOf(t, token) || !named()) return;
    if (text === lastChat.text && Date.now() - lastChat.at < 10000) return;
    if (chatFlood()) return;
    lastChat = { text, at: Date.now() };
    addChat(t, token, text);
  });

  socket.on('react', (p = {}) => {
    const t = myTable();
    if (!t || !REACTIONS.includes(p.emoji) || !memberOf(t, token) || reactFlood()) return;
    if (t.state === 'playing' && currentToken(t) !== token && !t.verifying) {
      t.claps++;
      if (currentToken(t)) t.clapTotals.set(currentToken(t), (t.clapTotals.get(currentToken(t)) || 0) + 1);
    }
    for (const m of t.members.keys()) {
      if (isHuman(m) && live.has(m) && !blockedEither(m, token)) io.to(live.get(m)).emit('react', { from: token, emoji: p.emoji });
    }
    pushTable(t);
  });

  // jam table: stage and queue
  socket.on('stage:take', () => {
    const t = myTable();
    if (!t || t.type !== 'jam') return;
    if (t.stage === token) t.stage = null;
    else if (!t.stage || !t.members.has(t.stage)) {
      t.stage = token;
      addChat(t, null, `${personOf(token).name} took the stage 🎤`);
    } else return toast('Someone is already on the stage');
    pushTable(t);
  });
  socket.on('queue:add', (p = {}) => {
    const t = myTable();
    const title = clean(p.title, 80);
    if (!t || t.type !== 'jam' || !title || !memberOf(t, token)) return;
    // A short queue: at most 30 songs, 3 waiting from each person.
    if (t.queue.length >= 30 || t.queue.filter(q => q.by === token).length >= 3) return toast('The queue is full. Wait for your songs to be sung.');
    if (queueFlood()) return;
    t.queue.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title, by: token, name: personOf(token).name });
    pushTable(t);
  });
  socket.on('queue:next', () => {
    const t = myTable();
    if (!t || t.type !== 'jam') return;
    // Only the host, the person on stage or the person whose song is playing moves the queue on.
    if (!(t.hostToken === token || t.stage === token || t.nowPlaying?.by === token)) return toast('The host or the singer on stage plays the next song');
    t.nowPlaying = t.queue.shift() || null;
    if (t.nowPlaying) addChat(t, null, `Now singing: ${t.nowPlaying.title}`);
    pushTable(t);
  });

  socket.on('invite', (p = {}) => {
    if (!token || !named()) return;
    if (inviteFlood()) return;
    const err = sendInvite(token, p.token);
    if (err) toast(err);
  });
  socket.on('find', (p = {}, ack) => {
    if (token && typeof ack === 'function') ack(findFlood() ? [] : findPeople(token, p.q));
  });

  socket.on('invite:respond', (p = {}) => respondInvite(p.fromToken, token, !!p.accept));

  // After a restart the server has no photos: the person's own browser sends theirs back (only if none is set).
  socket.on('photo:restore', (p = {}) => {
    const me = people.get(token);
    if (!me || me.photo || !me.wantPhoto || profileFlood()) return;
    const img = parseImage(p.photo);
    me.wantPhoto = false;
    if (!img) return;
    me.photo = img; me.ver = (me.ver || 0) + 1;
    save();
    socket.emit('me:update', publicPerson(token));
    const t = myTable(); if (t) pushTable(t);
    pushLobby();
  });

  socket.on('profile:delete', () => {
    if (!token || !people.has(token)) return;
    leaveTable(token);
    (people.get(token).follows || []).forEach(f => tallyAdd(f, -1));
    people.delete(token);
    followerTally.delete(token);
    for (const p of people.values()) p.follows = p.follows.filter(x => x !== token);
    save();
    socket.emit('profile:deleted');
    pushLobby();
  });

  socket.on('follow', (p = {}) => {
    const me = people.get(token);
    if (!me || typeof p.token !== 'string' || p.token === token || !people.get(p.token)?.name || socialFlood()) return;
    if (!me.follows.includes(p.token) && me.follows.length >= 500) return toast('You follow 500 singers already');
    const on = !me.follows.includes(p.token);
    me.follows = on ? [...me.follows, p.token] : me.follows.filter(x => x !== p.token);
    tallyAdd(p.token, on ? 1 : -1);
    save();
    pushLobby();
    const t = myTable(); if (t) pushTable(t);
  });

  socket.on('block', (p = {}) => {
    const me = people.get(token);
    if (!me || typeof p.token !== 'string' || p.token === token || !people.has(p.token) || socialFlood()) return;
    if (!me.blocks.includes(p.token) && me.blocks.length >= 500) return toast('Your block list is full');
    me.blocks = me.blocks.includes(p.token) ? me.blocks.filter(x => x !== p.token) : [...me.blocks, p.token];
    save();
    pushLobby();
    const t = myTable(); if (t) pushTable(t);
    toast(me.blocks.includes(p.token) ? 'Blocked. You will not see each other.' : 'Unblocked');
  });

  socket.on('report', (p = {}) => {
    if (!token || typeof p.token !== 'string' || !personOf(p.token) || reportFlood()) return;
    const dayAgo = Date.now() - 86400000;
    if (!reports.some(r => r.by === token && r.of === p.token && Date.parse(r.at) > dayAgo)) {
      const r = { at: new Date().toISOString(), by: token, of: p.token, name: personOf(p.token)?.name || '', reason: clean(p.reason, 200) };
      reports.push(r);
      if (reports.length > 2000) reports.splice(0, reports.length - 2000);
      // Kept in a file and in the host's log (the free host wipes its disk on restart; the log stays readable).
      console.warn('report', JSON.stringify(r));
      try { fs.writeFileSync(`${REPORTS_FILE}.tmp`, JSON.stringify(reports, null, 2)); fs.renameSync(`${REPORTS_FILE}.tmp`, REPORTS_FILE); } catch { /* the log has it */ }
    }
    toast('Thank you. We will look into it.');
  });

  socket.on('rtc', (p = {}) => {
    const t = myTable();
    if (typeof p.to !== 'string' || p.to === token || !t || !memberOf(t, token) || !memberOf(t, p.to) || !live.has(p.to)) return;
    if (blockedEither(token, p.to) || rtcFlood() || JSON.stringify(p.data ?? null).length > 20000) return;
    io.to(live.get(p.to)).emit('rtc', { from: token, data: p.data });
  });

  socket.on('disconnect', () => {
    if (!token || live.get(token) !== socket.id) return;
    live.delete(token);
    keepSent.delete(token);
    const code = personTable.get(token);
    const t = code && tables.get(code);
    if (t) {
      const m = memberOf(t, token);
      if (m) {
        m.online = false;
        m.graceTimer = setTimeout(() => leaveTable(token, 'timeout'), GRACE_MS);
        pushTable(t);
      }
    }
    pushLobby();
  });
});

// Any other address: a friendly page with a way back, not Express's "Cannot GET".
app.use((req, res) => res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found · Mehfil</title><body style="font-family:Poppins,system-ui,sans-serif;background:#f5f6fa;color:#171a23;display:grid;place-items:center;min-height:90vh;text-align:center"><div><h1 style="font-size:24px">This page is not here</h1><p style="color:#5d6475">The link may be old or mistyped.</p><a href="/" style="display:inline-block;margin-top:12px;padding:12px 22px;border-radius:999px;background:#3c4fd6;color:#fff;text-decoration:none;font-weight:600">Open Mehfil</a></div></body>'));

// Errors: a short message for the visitor; details stay in the server log.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('Request failed:', err.message);
  res.status(status).type('text').send(status >= 500 ? 'Something went wrong. Please try again.' : 'Bad request');
});

// Lobby invites are answered by bots automatically (see sendInvite).
const lanIps = Object.values(os.networkInterfaces()).flat()
  .filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);

// On a hosting service the host gives the port and https, so only the plain server runs there.
module.exports = { findPeople, lobbyFor, app, io, tables, people, bots, live, sendInvite, respondInvite, createTable, joinTable, leaveTable, startGame, submitAttempt, castVote, loseLife, pushLobby, publicPerson, viewFor, DEVA, nextLetter, emitTo };

if (require.main === module) {
  if (process.env.PORT) {
    httpServer.listen(PORT, () => console.log(`🎤 Antakshari is live on port ${PORT}`));
  } else {
    httpServer.listen(PORT, () => {
      httpsServer.listen(SECURE_PORT, () => {
        console.log(`\n🎤 Antakshari is live`);
        console.log(`   This computer:   http://localhost:${PORT}`);
        lanIps.forEach(ip => console.log(`   Same Wi-Fi:      https://${ip}:${SECURE_PORT}  (accept the certificate warning)`));
        console.log('');
      });
    });
  }
}
