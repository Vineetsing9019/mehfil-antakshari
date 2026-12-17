# मेहफ़िल Mehfil: Antakshari online, with friends

[![CI](https://github.com/Vineetsing9019/mehfil-antakshari/actions/workflows/ci.yml/badge.svg)](https://github.com/Vineetsing9019/mehfil-antakshari/actions/workflows/ci.yml)
![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-010101?logo=socketdotio&logoColor=white)
![WebRTC](https://img.shields.io/badge/WebRTC-voice%20%26%20video-333333?logo=webrtc&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)

**Live:** https://mehfil-antakshari.onrender.com · free, no download, works on any phone or computer

Antakshari is India's favourite singing game: you sing a song that starts with the last letter of the song before.
Mehfil puts it online. Send a link on WhatsApp and your friends join with one tap, talk and sing like a phone call,
vote on each other's songs and chat. New to the game? **Practice** teaches you in a calm solo round, with the
computer's songs lighting up line by line.

<table>
  <tr>
    <td><img src="docs/screenshots/1-first-visit.png" width="210" alt="First visit: just your name"></td>
    <td><img src="docs/screenshots/2-home.png" width="210" alt="Home: Play with friends, and a tab bar"></td>
    <td><img src="docs/screenshots/3-your-turn.png" width="210" alt="Your turn: the letter, the time and the song box"></td>
  </tr>
  <tr>
    <td align="center">First visit: just a name</td>
    <td align="center">Home: one big Play with friends</td>
    <td align="center">Your turn</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/5-ai-singer.png" width="210" alt="Practice: the computer's song, karaoke style"></td>
    <td><img src="docs/screenshots/8-party-mode.png" width="210" alt="Party mode: one phone passed around"></td>
    <td><img src="docs/screenshots/9-profile.png" width="210" alt="Profile like Instagram"></td>
  </tr>
  <tr>
    <td align="center">Practice: karaoke lyrics</td>
    <td align="center">Party mode: no internet</td>
    <td align="center">Profile like Instagram</td>
  </tr>
</table>

## What it does

- **Play in seconds.** First visit asks only for a name. Play with friends opens a table: invite on WhatsApp, or read out the table code. Practice is a calm solo round with tips on screen.
- **Find a friend.** Search a name on home, then invite them or join their open table.
- **Play with friends.** Share a table link on WhatsApp (or a QR code in the same room). Everyone talks like a call, and anyone can turn on video (WebRTC). A thin green ring shows who is making sound.
- **Fair and fun.** The table votes on every song. Lives, points, a fast-answer bonus, tough letters (F, I, Q, U, V, X) worth 5 more, hints, teams, themes (90s, actor, tune), Hindi and Marathi letters.
- **Practice.** A solo round against the computer, which shows its songs on screen (101 original songs, verse and chorus) and makes no sound. That is why it lives only in Practice: every other table is real people.
- **Your turn is easy.** Type or say the song name; the next letter is worked out for you, or pick any letter A to Z. Everything else waits under ⋯ More.

Things no other singing app does:

- **Party mode, no internet.** One phone passed around the room: names, a turn timer, hearts, and the next letter worked out for you.
- **Sur meter.** The note being sung shows live as Sa Re Ga, with how much of it was in tune. It is worked out on the phone; nothing is sent.
- **Instant replay.** Hear the singer's turn again before you vote. The sound stays on your phone only until the vote ends.
- **Dedicate a song** to someone at the table; they get a 💐 when the table accepts it.
- **Song chain.** Game over shows every letter and the song that carried it to the next; the share picture shows the chain too.
- **TV mode.** A big stage for a TV or laptop with the QR code in the corner; everyone sings from their own phone.
- **The traditional opener**, "Baithe baithe kya karein… leke prabhu ka naam!", over the 3-2-1.

And:

- **Rewards.** Points that count up, badges, a daily challenge letter, day streaks, a weekly leaderboard and a shareable result picture.
- **Safe by default.** For ages 16 and up (asked every time the app opens), link-only tables, mute one person, block and report, and a bad-word filter that leaves real names alone.
- **Fast, smooth and installable.** First screen in under a second on 4G and under 4 seconds on slow 3G; later visits open from a saved copy in half a second, even offline. Smooth on a phone 6× slower than a laptop, and installs like an app.
- **Accessible.** An axe scan of every screen, in light and dark, finds no problems: keyboard, screen readers and readable contrast.
- **Keeps going.** If the connection drops mid-game, Mehfil reconnects by itself to the same game, seat, points and hearts. If something ever breaks, one calm note offers Reload.

What changed and when: [CHANGELOG.md](CHANGELOG.md). How it works inside, and the hard problems solved: [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md).

## Built with

| Part | What |
|------|------|
| Server | Node.js, Express, Socket.IO (real-time game state), compression, qrcode |
| Voice and video | WebRTC peer-to-peer audio and video between players, STUN/TURN for mobile data |
| Browser app | Plain JavaScript, HTML and CSS (no framework), Web Audio (pitch detection for the Sur meter), MediaRecorder (instant replay), Web Speech ("say the song" with your mic), Canvas (result picture), View Transitions, Web Animations |
| App features | Service worker (instant reopen and offline), web app manifest (install on phones) |
| Tests | 121 server acceptance checks and 13 design checks (`npm test`, also run by GitHub Actions on every push), 229 end-to-end checks in headless Chrome with Puppeteer (`npm run e2e`), including a two-person video call, a connection cut mid-game and a check that nothing on the stage overlaps |

```mermaid
flowchart LR
  P1[Phone: app.js] -- Socket.IO --> S[Node.js server<br>game rules, votes, AI singers]
  P2[Friend's phone] -- Socket.IO --> S
  P1 <-. WebRTC voice and video .-> P2
  S --> D[(data.json<br>profiles, scores)]
  S --> L[songlib.js + chorus.js<br>101 original songs]
```

## Run it on your computer

```bash
npm install
npm start          # http://localhost:5090 (and https on your Wi-Fi address, port 5443, for phones)
npm test           # 121 server checks + 13 design checks
npm run e2e        # end-to-end checks in headless Chrome (start the server first)
```

## Put it online (free)

1. Push this repo to GitHub.
2. On render.com, create a **Web Service** from it; `render.yaml` has the build and start commands.
3. For voices on mobile data, add your own TURN relay and set `ICE_SERVERS` to its JSON.

## Honest limits

- The free host sleeps after 15 minutes without visitors (the next visit waits about 30 seconds) and resets saved profiles on restart.
- Voice on mobile data uses a free public relay; a launch needs its own.

## Files

- `server.js`: lobby, tables, game rules, votes, AI singers, invites, safety, persistence.
- `songlib.js`, `chorus.js`: the 101 original songs. `bots.js`: the 20 AI singers.
- `public/`: the web app (`index.html`, `app.js`, `app.css`), service worker, manifest, icons.
- `tests/flow-test.js`: server checks. `tests/e2e/`: browser checks.
- `scripts/`: make the icons and the link-preview picture.
