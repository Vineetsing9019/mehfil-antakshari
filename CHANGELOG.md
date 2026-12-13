# What's new in Mehfil

Newest first. Every change is also in the [commit history](https://github.com/Vineetsing9019/mehfil-antakshari/commits/main).

## 13 December 2026

- **Nobody can take over your profile.** Each device now has a private key that only the server sees. Before, the id that everyone could see was also the key, so anyone could have signed in as anyone.
- **Your profile and points survive a server restart.** The free host wipes its disk whenever it restarts, which used to send everyone back to "What should we call you?" with zero points. Now your own device keeps a copy signed by the server, and the server puts you back when you return (name, username, points, streak, people you follow, your photo).
- **Safer and steadier for launch.** One connection can no longer fill a table with fake seats; the jam queue has a limit and only the host or the singer on stage moves it on; reports are never lost; songs the computer accepts in Practice no longer count on the weekly board; when the person seated before the singer leaves, the singer keeps their turn; people who joined mid-game get turns in the next game; days, streaks, the daily letter and the weekly board follow India time (midnight, not 5:30 am). Big tables no longer slow the whole server. The Daily challenge is now a Practice round.
- **Clearer words.** "Friends only" and "Link only" are one setting now, called Private, and it says truthfully who can join and see video. The Friend code Copy button copies your friend code (it copied the table code).
- **Voices connect more reliably.** You hear the table straight away, even before you answer the microphone question (or if you say no). When your phone switches between Wi-Fi and mobile data, the call finds a new route instead of going silent; a dropped link reconnects at once. Every voice now goes out at the same quality both ways, listeners no longer open lines to each other, "Tap to hear" stays until every voice really plays, and sound starts again when you come back from a phone call or another app. The old free voice relay was switched off by its owner; Mehfil now uses Cloudflare's free relay once its two keys are set on the host.

## 12 December 2026

- **Real people only.** AI singers make no sound, so they are gone from Home, from the Singers list, from Find a friend and from the waiting room. They stay only in Practice, the solo learning round. The big button on Home is now **Play with friends**.
- **The table code is easy to find.** The waiting room, Sing together and the Singers sheet all show the code in big letters with Copy, next to the WhatsApp invite. Friends type it under "Have a code?" on Home.
- **Sing together keeps its invite.** The WhatsApp invite used to disappear once a second person joined. It now stays, so the group can keep growing (up to 8).

## 5 December 2026

Things no other singing app does:

- **Party mode**: one phone passed around, no internet needed. Type the singers' names, pick 30, 60 or 90 seconds a turn, and everyone gets 3 ❤. The next letter comes from the song name, or you tap the letter the song ended on. It opens from Home, from the first screen, or when Mehfil can't connect.
- **Sur meter**: the note being sung shows live as Sa Re Ga under the stage, with a pitch line and how much of it was in tune. Sa is the singer's first steady note, so it fits any voice. It runs on your phone; nothing is sent.
- **Instant replay**: hear the singer's turn again on the vote card before you vote. The sound stays on your phone only until the vote ends.
- **Dedicate a song** to someone at the table. The vote card says who it is for, and they get a 💐 when the table accepts it.
- **Tough letters** (F, I, Q, U, V, X) are worth 5 more points. The next-letter picker marks them, so giving one to the next singer is a real choice.
- **Song chain** on the results: every letter, and the song that carried it to the next one. The share picture shows the letter chain too.
- **TV mode**: a big stage for a TV or laptop, with the QR code and table code in the corner, so everyone joins and sings from their own phone.
- **The traditional opener**, "Baithe baithe kya karein… leke prabhu ka naam!", over the 3-2-1 at the start of every game.

Simpler, like the apps you already use:

- A tab bar at the bottom: Home, Leaderboard, Practice, Party and Profile (with your photo).
- Profiles like Instagram: photo, songs, wins and followers in a row, then Photos · Songs · Badges tabs.
- Your turn is just the song box, Done and ⋯ More (word ideas, next letter, hint, 10 more seconds, dedicate, pass).
- Settings in three short sections; the rarely used ones fold under More settings.
- Swipe a sheet down to close it, chat in bubbles, double-tap the stage to clap, long-press a seat to see the singer, and a bell for invites you missed.
- Phone system fonts (faster to load), softer avatar colours, and titles without emoji.

Fixes:

- The 3-2-1 at the start of a game never showed (a new game's trail already held its "Game on!" line).
- Screens now change at once when Mehfil is in a background tab.
- Party mode results show on the pass screen instead of pop-ups over the next name.

Polished and measured (the same evening):

- **The stage never overlaps.** A new check measures it on 390 and 360 px phones, on your turn and others': it found 25 overlaps (the top singer over "Start with", text on the ring's line) and now finds none. The letter's other script sits beside it, the sound bars move softly behind it, and on your turn the middle shows just the letter and the time.
- **Edit profile like Instagram**: Cancel · Edit profile · Save stay at the top while you scroll.
- **Points count up** on a singer's seat instead of jumping.
- **A thin green ring** around whoever is making sound, like a video call.
- **Faster and smoother on slow phones** (Lighthouse performance 93 → 98): the first screen shows about 30% sooner, the logo is 3 KB instead of 16 KB, and a game runs without hitches on a phone 6× slower than a laptop. On slow 3G a first visit is ready in under 4 s; later visits open in under half a second.
- **Accessibility**: a scan of every screen in light and dark finds 0 problems (it found 5): the welcome cards work by keyboard, buttons say what they show, the AI badge and small button text are readable in dark mode, and each screen has a heading for screen readers.
- **iPhone**: tall sheets fit the part of the screen you can see, even with Safari's address bar showing.
- **When the connection drops** mid-game, Mehfil says "Reconnecting… your seat is kept" and comes back by itself to the same game, seat, points and hearts (a new test cuts the connection for 8 seconds to prove it).
- **If something ever breaks**, one calm note offers Reload, and the server log gets what broke (never who), so it can be fixed.

## 3 December 2026

20 changes to make Mehfil easier:

- **Practice round** with one easy AI singer, 90 seconds a turn and tips on screen.
- **Back to table**: closed the app by mistake? Home offers to take you back for 10 minutes.
- Say the table code out loud; **Word ideas** when you are stuck; **Undo** for 2.5 seconds after Done; **10 more seconds** once per game.
- **"Did you mean …?"** for a song name with a typo, and **swipe to vote** (right 👍, left 👎).
- The screen stays on during a game, and **Bigger text** makes the whole app 15% larger.
- **Songs I sang** on your profile, **Sing again** with the same friends, and **best moments** on the results.
- **Plan a mehfil for later** with a calendar reminder, **friend codes** (MEH-…), and "Tell me when online".
- **Help on every screen**, the app in **हिन्दी and मराठी**, and **Low-data mode** for slow connections.

## 29 November 2026

- **AI singers no longer sing out loud**: their song shows on screen instead.
- **30 polish changes**: welcome cards, loading placeholders, sliding screens, one icon set, one type scale, bigger tap targets, dark mode that follows your phone, friendly empty screens.
- **In the game**: a timer ring around the singer, a big "Your turn" card, a bigger start letter, confetti for your song, reactions with names, a Next up row, a 3-2-1 countdown and a results podium.
- **Social**: a Following feed, new profiles (cover colour, stats, badge tiles), a weekly and all-time leaderboard, a Friends only switch in the waiting room, a new share picture, streaks on the daily challenge, and other tables offered when one is full.
- **Trust and polish**: Block asks first, Report thanks you, a reconnecting spinner, settings in sections, Add to home screen, tap vibration, keyboard and screen-reader fixes, and a faster first load.

## 28 November 2026

- **Ready for 1,000 singers at once** (new load test, node tests/load-test.js 1000): all sign up in about 2 s and get a seat; before, 200 singers already took up to 32 s and most never got a table.
- **Play now never says "AI singers are busy"**: stand-in AI singers when all 20 are at tables.
- Find a friend searches everyone online on the server.
- **Cleaner look**: white cards and choices (no grey), visible outlines, white pop-ups, small avatars on the result card, full rematch button.
- New looks and styles reach phones on the next visit.
- 94 server checks and 8 design checks, all passing.

## 23 November 2026

- **Safer server.** Safety headers on every page (no MIME sniffing, no framing by other sites, camera and microphone only for Mehfil), and the server no longer says it runs Express.
- **Spam guard.** At most 5 chat messages in 5 seconds (with one gentle "slow down" note) and 12 reactions in 3 seconds per person.
- **Profiles can't be lost on a crash.** data.json is written to a temporary file and then renamed, and anything waiting is saved when the host stops the server (deploys and restarts).
- **Health check** at /healthz for Render, instead of pinging /config.
- **Faster repeat visits.** Icons and pictures are kept by the browser for a week; the page and script still update at once.
- The installed app's splash and status bar use the light theme colours (they were still the old dark purple).
- package.json now has a real description, repository, homepage and Node version.
- 87 server checks and 6 design checks, all passing.

## 17 November 2026

- **Mehfil is 16+.** Every time the app is opened it asks "Are you 16 or older?". Yes opens the app; No shows a kind message and nothing else works. The app does not even connect to the server until someone says yes, so an invite link cannot seat anyone who has not answered.
- Added an MIT license.

## 15 November 2026 (late night)

- **New versions show up at once.** Before, the first visit after a deploy showed the copy saved on the phone. Now the app notices a newer version and refreshes itself on home, or right after you leave a table (never in the middle of a song).
- 79 server checks and 121 browser checks (including a simulated deploy), all passing.

- **Video at every table.** Anyone can turn their camera on (still off by default, at most 4 cameras). At an open table you are asked first, because anyone who joins can see you; at link-only tables it turns on straight away.

## 15 November 2026 (night)

- **Fixed: signing up did nothing on the live site** when you pressed "Let's sing" before the connection was ready (the name was sent before the app said hello to the server, so the server ignored it). Every action now waits until the server has answered, then goes in order. Same fix for pressing Play now right after opening the app.
- New browser check on a slow connection catches this; it failed on the old live site and passes now.
- Test browsers run muted.
- Link preview shows both: the Mehfil logo beside the name, and the big V in the ring.
- 80 server checks and 115 browser checks, all passing.

## 15 November 2026 (evening)

- **Find a friend** on home: type a name or @username to see who is online, then Invite them, or Join them if they are at an open table.
- Privacy fix: the code of a link-only table is no longer sent to everyone on the home screen, so nobody can join it without the link.
- 80 server checks and 113 browser checks, all passing.

## 15 November 2026

**Looks and feel**
- New Mehfil logo (म in the stage ring) for the app icon, browser tab, home-screen icon and link preview.
- First screen shows a 5-second demo of AI singers passing the letter along, so the game explains itself.
- Screens cross-fade into each other.
- Home fits on one phone screen: one big "Play now", two smaller choices, one row of singers.
- After a game, Share makes a picture of the result (winner, scores, songs) for WhatsApp status or Instagram.

**Playing**
- Play now: a game with 2 AI singers that starts at once. Daily challenge: one letter a day for everyone.
- Your turn: type only the song. The next letter comes from its last word, or pick any letter A to Z. Pass sits next to Done.
- Say the song name with the 🎤 button instead of typing (Chrome, Edge, Android).
- Title suggestions after 2 letters (they help with spelling, not with the answer).
- "+15 ⚡ fast" points pop-up, badge pop-ups with confetti, a tick in the last 5 seconds.
- Hindi and Marathi tables show the Devanagari letter big. The vote question follows the theme (90s, actor, tune).
- Songs sung are listed at Game over; non-hosts can ask for a rematch.

**AI singers**
- 20 AI singers, each with its own voice setting; every one is clearly marked AI.
- 101 original Mehfil songs (Hindi, Marathi, English), each with a verse and a chorus. Lyrics light up line by line, karaoke style.
- Soft tanpura under their voice; the host can Skip; Easy / Normal / Hard levels; they cheer good songs in chat.
- Leaving a table stops their voice at once.

**Video calling**
- Turn your camera on at a link-only table and see each other above the stage. Cameras are off by default, never shown at open tables (strangers), and at most 4 at a table. Making a table public turns every camera off.

**Friends and safety**
- Invite by name from inside a table, even mid-game (the friend listens and sings next round).
- Tables can be link-only. Mute one person, only for yourself. Tap a name in chat to block or report.
- Bad-word filter for chat, names, cities and bios (it leaves real names alone).
- Day streaks, a crown for the week's top singer, QR code to join in the same room.

**Speed and reliability**
- First screen in about 0.8 s on a first visit and 0.4 s after that (simulated 4G, phone-speed processor).
- Files are compressed, fonts don't hold up the page, and the app opens from a saved copy on later visits.
- Works offline: the app opens and says plainly that it will reconnect.
- 78 server checks and 107 browser checks (including a two-person video call), all passing.

## 14 November 2026

- Every table is a voice call: everyone talks and hears everyone. Fixed one-way audio between two phones.
- Table screen redesigned: bottom bar (Mic, Chat, React, Singers, Settings) with small sheets.
- AI singers sing original Mehfil songs, with the lyrics on screen.

## 13 November 2026

- First version: lobby, table links for WhatsApp, Antakshari games with lives, votes, hints and teams.
- Sing together tables (up to 8 people) with a song queue, chat and emoji reactions.
- Profiles with photos, follows, blocks and reports, weekly leaderboard, installable on phones.
- Published on Render; Google can find it (title, description, link preview, structured data).
