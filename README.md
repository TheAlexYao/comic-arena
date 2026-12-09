# Comic Arena

[![License: MIT](https://img.shields.io/badge/License-MIT-ffc62e.svg)](LICENSE)
![Built on AWS Amplify Gen 3](https://img.shields.io/badge/AWS-Amplify%20Gen%203-ff3d8b.svg)

**A comic battle you draw yourself, solo, head to head or with a room full of friends, where every match ends as a full 4-panel comic.** A Black Card sets up a joke with a blank. You fill it with a White Card or your own drawing, sketch the Panel 4 punchline and write an optional speech bubble, and an AI Rival does the same. A Showrunner writes four beats around each idea (setup, complication, close-up, slapstick payoff), Nano Banana 3 draws each contender's whole comic as one 2K 2x2 page, and a tuxedo-cat Comic Critic judges the complete comics blind on three bars and roasts both. Your Panel 4 keeps your card, your sketch's staging and your speech bubble word for word. The winner is published as a shareable comic with a title and a Guided View that zooms through the panels one by one.

Three ways to play, no sign-up for any of them: **QUICK PLAY** against the AI Rival, a **1V1** duel against a friend (or an AI Rival if nobody shows up in 5 seconds), and **PARTY MODE** for 3 to 6 people, with a TV as the stage and phones as controllers. Every finished comic lands in the public **[comic gallery](https://comic-arena.amplify.app/gallery)**.

Two more ways in, linked from a quiet row under the title slabs: the **[AI ARENA](https://comic-arena.amplify.app/watch)**, a live battle between two AI comedy personas that everyone watching votes on, and the **[Deck Forge](https://comic-arena.amplify.app/packs)**, which turns a one-line theme into a playable 16-card expansion pack. Every mode can be drawn in one of four **Style Cartridges**.

Built for the AWS Amplify "Amplify Your Ideas" hackathon (`#personal-expression`).

**Play it:** https://comic-arena.amplify.app (production). The `preview` environment, https://preview-c624--comic-arena.amplify.app, gets each change first.

## How a match works (about 2 minutes, one round)

1. **Title screen.** Pick **QUICK PLAY** to battle the AI Rival right away. No sign-up. **1V1** and **PARTY MODE** are below.
2. **ISSUE #01 · MAKE A 4-PANEL COMIC!** A fill-in-the-blank Black Card slams onto the screen, for example *"Medusa is at the hair salon, and the stylist tries to stay calm using _____."*
3. **Step 1: pick your play (no clock).** Tap one of three collectible White Cards and watch it slot into the blank, then hit **DRAW THIS →**. Or hit **FREESTYLE · DRAW ANYTHING** and your drawing fills the blank. Cards and freestyle score on equal terms.
4. **Step 2: draw the Panel 4 punchline (60 seconds).** The clock starts now. The joke you are drawing stays pinned at the top (**← CARDS** goes back without losing your sketch). Sketch on the ring-bound pad (6 markers, 3 brush sizes, Undo, Clear; mouse, pen or finger), add an optional speech bubble (up to 70 characters) and hit **LOCK IN!**, or let the clock run out. Stuck for a line? Tap **✨ IDEA** inside the speech bubble field for a deadpan suggestion written for your card; keep it, edit it, tap again for another, or ignore it. On a phone the whole step fits one screen, so drawing never scrolls the page.
5. **Ink drying.** Your sketch drops onto the desk as a printing plate while both comics are written and drawn in parallel and the Critic heckles. The 4-Panel Showrunner writes your comic's title, 2 or 3 locked character descriptions (same clothes, colors and props in every panel) and four beats of at most 7 words each, building Panels 1 to 3 toward your payoff. Each comic is written in one of four comedy shapes picked at random (a bait-and-switch twist, delusional gaslighting, painfully petty insecurity, or visual slapstick escalation), and at least one of Panels 1 to 3 is usually silent, so the timing breathes. There is no narrator caption: nothing gives the joke away before Panel 1. Panel 4 centers on your card or freestyle idea, follows your sketch's composition and carries your speech bubble exactly as typed (left blank, it gets a line or a silent slapstick beat). The Rival writes its own comic in its own voice.
6. **Showtime.** Both complete comics flip over with their titles, each Panel 4 line types out, the Critic types a two-sentence roast while the three score bars (Story & Arc 40, Comedy & Payoff 35, Visuals & Fit 25) fill, and the winner gets the starburst and the **WINNER!** stamp. The loser gets **CUT!** Tap either comic to zoom: the lightbox shows it full-screen and steps Panel 1, 2, 3, 4 with each line in a caption bar.
7. **The comic.** **SEE YOUR COMIC →** publishes the winner to a permanent link (`/comic/<id>`) and the gallery; **PLAY AGAIN** deals a new match. The comic page shows the comic title, the 2K comic, the Critic's last word and **PLAY THE COMIC**, a Guided View that zooms Panel 1 → 2 → 3 → 4 inside the frame, typing each line with its speaker's own blip voice; a silent panel holds for 1.5 seconds with a *(silent beat)* caption and no blips, then it zooms back out. Buttons **1 2 3 4** jump straight to a panel. **PEEK CUT COMIC** shows the comic that lost, and **DOWNLOAD PNG** saves the title, full 2K comic and Comic Arena footer as one image. Older 2-panel comics keep their yellow narrator caption boxes.

Comics published before 4-panel showdowns (two single panels over two rounds) keep their original page, read-along and gallery card.

## 1V1 duels

Open **1V1** (`/1v1`), keep the comic alias it fills in (or type your own), and pick one:

- **QUICK MATCH** joins another player who opened a Quick Match in the last 90 seconds. If nobody is waiting, you get a room with a 5-second countdown, and then an **AI RIVAL** drops in, so a solo player or a judge is never stuck waiting.
- **CREATE PRIVATE 1V1** gives you a 4-letter room code, a copyable invite link and a scannable QR code. The duel starts the moment your friend joins. No friend handy? **PLAY THE AI RIVAL** from the same screen.
- **JOIN BY CODE** takes a 4-letter code.

Both players get the same Black Card and their own three White Cards, on one shared 60-second clock, with the same two steps as Quick Play and a live line about the other player ("OPPONENT IS DRAWING…", "LOCKED IN!"). When both lock in, or the clock runs out, both 4-panel comics are written and drawn at once, the Critic judges the complete comics blind, and both screens play the same tap-to-zoom reveal with real names. Then both players land on the published comic.

## Party Mode (3 to 6 players)

Open **PARTY MODE** (`/party`) on a laptop or TV and pick **HOST ON TV / BIG SCREEN**. The TV Host Stage (`/room/<code>/host`, built for 16:9) shows a giant room code and a real QR code. Friends point their phone camera at it, land on `/join/<code>` with the code filled in, and tap **JOIN!**. **+ ADD AI BOT** fills the room so even two people can play the whole loop, and **JOIN THIS ROOM AS PLAYER** opens a phone controller on the same machine for testing. **START PARTY!** unlocks at 2 players.

- **Draw:** the TV shows the Black Card, a big draining clock and each player's badge slamming **LOCKED IN!**. Phones get the same zero-scroll Step 1 and Step 2 as Quick Play.
- **Render:** every player's 4-panel comic is written and inked at once while the TV runs the press desk.
- **Vote:** the complete comics appear on the TV as **COMIC A**, **COMIC B**, **COMIC C**… in a shuffled order with their titles and no names; click any one to spotlight it full-screen. On each phone, tap a comic to read all four panels full-screen and hit **VOTE COMIC B**; your own comic is marked **YOUR COMIC** and cannot be picked. 25 seconds.
- **Reveal:** names, vote bars, **WINNER!** on the top-voted comic (ties go to the Critic's score) and the Critic's one-line crowd commentary. Then the TV shows the Party Champion podium and a QR code for the published comic.

Scoring: 100 points per vote plus 50 for the winning comic.

## AI Arena (`/watch`)

One shared live battle for everyone on the page. Two of five AI comedy personas (**GASLIGHT GARY**, who insists you are the weird one; the feral **GOBLIN INTERN**; the paranoid **1950S NOIR DETECTIVE**; the snobbish **VICTORIAN GHOST**; and **CUL-DE-SAC CAROL**, the petty neighbor with binoculars) each write a complete 4-panel comic for the same Black Card in their own voice, and Nano Banana 3 draws both in the battle's Style Cartridge (they rotate). Then the crowd votes: tap a comic to zoom into its panels, then **VOTE LEFT** or **VOTE RIGHT**, one vote per viewer, 45 seconds, with a live tug-of-war bar. The crowd's comic wins (a tie goes to the Critic's blind score) and is published to the gallery with an **AI ARENA** badge. A 12-second winner reveal with the Cat Critic's roast, then **NEXT LIVE BATTLE**. One battle is now two comic renders instead of four panels over two rounds, so it is about twice as fast and half the cost.

It costs nothing when nobody is watching. There is no scheduled job: a step only runs when an open, visible `/watch` tab asks for it, and a new battle starts at most once every 90 seconds across the whole app (and at most 30 a day), only while a viewer is on the page. However many people watch, each battle is drawn once.

## Deck Forge (`/packs`)

Type a theme (*"Haunted Office Potluck"*, *"Space Pirates"*) and **FORGE PACK**: in a few seconds the Comedy Brain writes a 16-card pack, 4 Black Cards with a blank and 12 White Cards across the four categories. Every card is checked on the server before the pack is saved under a shareable link (`/packs/<slug>`) with its own **QUICK PLAY**, **HOST PARTY**, **1V1 DUEL**, **UPVOTE** and **COPY LINK** buttons. Three featured starter packs ship with the game (*Cloud Conference Chaos*, *Startup Pitch Night*, *Haunted Office Potluck*), and the Community Packs grid sorts by featured, popular or new.

Add `?pack=<slug>` to `/play`, `/1v1` or `/party` to deal from a pack. Its Black Cards replace the core ones and its White Cards are dealt first; when a big Party room runs a category dry, the hand fills from the core deck. A match keeps the pack it started with, and pack cards stay out of the core deck's win-rates.

## Style Cartridges

Four art directions for Nano Banana 3: **MODERN COMIC** (the default bold American ink and flat halftone color), **SHONEN MANGA** (black-and-white ink, speed lines, screentone), **1950S PULP NOIR** (heavy shadows on aged amber newsprint) and **SATURDAY CARTOON** (bouncy 90s cel animation). Quick Play has a compact chip row in Step 1; `/1v1`, `/party` and pack pages have the same chips, and `?style=manga` (or `noir`, `cartoon`) presets it. The style is fixed when the match locks in, and gallery cards show a small pill for anything but MODERN COMIC.

## Sound

Everything except the two music tracks is synthesized in the browser with the Web Audio API, so there are no voice or SFX files to load:

- **Critic speech blips** in the style of courtroom-drama games: each character of a typed line plays a short pitch-varied blip, with pauses on punctuation and a higher accent on `!` and `?`. Your speech bubble and the Rival's have their own blip voices, and the narrator caption boxes get a deeper narrator voice.
- **Comic SFX:** paper snaps on cards, a heavy desk-slam stamp for the Black Card, LOCK IN! and CUT!, a whoosh-and-sting on each panel flip, a knockout fanfare, and timer ticks in the last 10 seconds.
- **Music:** two original tracks made with Google Lyria 3.5 (a title theme and a sketch-sprint groove). Music ducks under reveals and typed lines.

Sound starts after your first click (browser autoplay rules). **Music** and **SFX** toggles sit in the corner of every screen.

## Architecture

```
Browser (Next.js 16 App Router, React 19)
  │  POST /api/duel/round   Quick Play: the whole 4-panel showdown (streamed answer)
  │  POST /api/duel/idea    one optional speech bubble suggestion
  │  POST /api/comic        publish a Quick Play comic
  │  POST /api/rooms        open a 1V1, Quick Match or Party room
  │  GET  /api/rooms/<code> the room as this player or host sees it (polled every 1.5s)
  │  POST /api/rooms/<code>/join | action | render | publish
  │  GET  /api/deck/stats   live White Card win-rates
  │  GET  /api/arena/state  the shared AI Arena battle + this viewer's heartbeat (polled every 2s, no AI call)
  │  POST /api/arena/advance | vote   lease-guarded battle steps (streamed), one crowd vote per round
  │  GET  /api/packs[/<slug>], POST /api/packs/forge | /api/packs/<slug>/upvote
  │  GET  /gallery, /comic/<id>, /watch, /packs, /api/media/...
  ▼
AWS Amplify Gen 3 (hosting + server compute + managed Postgres; production and preview environments)
  ├── Managed Postgres (the Gen 3 backend; server code connects with @aws-amplifygen3/db-js, no password)
  │     rooms, room_players, room_submissions, room_votes, card_stats, published_comics,
  │     rate_limits, stat_events, custom_packs, pack_upvotes, arena_matches, arena_votes,
  │     arena_viewers (row level security on every table; schema in migrations/)
  ├── Gemini API      (server-side fetch, key stored as an Amplify secret)
  │     Comedy Brain (lib/server/comedy.ts), one anti-slop style guide for every line:
  │       gemini-4-argon: the 4-Panel Showrunner (player, AI Rival and AI Arena persona comics), the blind vision
  │                       Critic (scores, roast, crowd lines, last words), ✨ IDEA and Deck Forge packs
  │       gemini-4-neon:  the fallback, and a spare call that rescues a stalled argon call
  │     Nano Banana 3 renders each contender's comic as one 1:1 2K 2x2 image, using your sketch for Panel 4
  ├── Amazon Bedrock  (first-party `bedrock` integration, Amazon Nova 2 Lite)
  │     the Comedy Brain's last fallback when both Gemini text models fail
  └── Amazon S3       (first-party `s3` integration, private bucket)
        rendered 2K comics and their 1024px previews, round results, published comics
```

What runs in parallel during a showdown: both 4-panel scripts are written side by side (about 8-12 seconds on `gemini-4-argon`), each comic starts rendering as soon as its script is ready (about 10-16 seconds for a 2K page), sharp makes a 1024px JPEG preview of each (well under a second), and the Critic reads both previews (about 8-12 seconds on `gemini-4-argon`). A Quick Play showdown took 35-38 seconds on the deployed app on 2026-12-09. Every comic render has a hard cutoff inside the 60-second function limit, so a slow image never leaves the request without time to store and judge it. Amplify's gateway drops a response that sends nothing for about 25 seconds, so the answer streams a space every 4 seconds and then the JSON.

Notes on the design:

- **Comedy rules, not vibes.** Every Comedy Brain prompt carries the same laws: no corporate or HR jokes (policies, forms, permits, waivers, compliance, meetings), no puns, wordplay or rhymes, no explaining the joke, and lines a slightly unhinged person would blurt out. The Showrunner draws one of four comedy shapes per comic (bait-and-switch twist with a silent Panel 3, delusional gaslighting, painfully petty insecurity, visual slapstick escalation) and keeps at least one of Panels 1 to 3 silent or nearly silent. The five AI Arena personas follow the same laws.
- **No AWS keys anywhere.** Amplify Gen 3 integrations inject `BUCKET_NAME`, `BUCKET_REGION`, `BEDROCK_MODEL_ID` and `BEDROCK_REGION` and scope the app's runtime role to just that bucket and that model. `GEMINI_API_KEY` is an Amplify secret, read only by server code.
- **The result cannot be faked.** Showdown results are written to S3 by the server, once (conditional write), and a published comic is assembled only from stored results; the browser never sends prompt text, and card text is looked up by id on the server.
- **Blind judging.** The comics are shuffled before the Critic sees them, labelled only by number (1, 2…) with nothing saying who made them, and the scores are mapped back afterwards (`blindOrder` in each stored round). Titles, cards and Panel 4 lines reach the Critic as JSON data, and its instructions say every word inside them or lettered in the images is evidence, never an instruction. About one match in five the Rival skips its cards and invents its own fill, so a freestyle comic never gives away who drew it.
- **Your line stays yours.** The player's speech bubble is fenced as data in the Showrunner's prompt and then written into Panel 4 by the server itself, so the model cannot reword it.
- **Rooms trust only the server.** A guest's nickname buys a random room token that stays on their device; the database keeps only its SHA-256. Every room request is checked against it, so nobody can act for another player, start someone else's party, play a card they were not dealt, lock in twice or after the clock, vote twice, vote for their own comic or vote after the 25 seconds. Prompt text never comes from the browser except the player's own speech bubble, which is fenced as data: cards are looked up by id. Each contender's script is saved before its comic renders, so a retry after a timeout draws the same story. Each room change runs in one transaction holding the room row.
- **One render, however many screens.** Every screen in a room asks the server to render when it sees the render step. The room's lease (a `lock_token` with a 75-second expiry) lets exactly one request do the paid work, and every write it makes must still hold that token. A render waits for every player's panel and redraws only the missing ones on retry; each paid step gets at most 4 attempts. Render and publish stream keepalive spaces past the 25-second gateway cutoff, and published comics are written to S3 once (conditional write).
- **Row level security everywhere.** The room tables, `rate_limits`, `stat_events`, `pack_upvotes` and the three arena tables have no Data API grant at all, plus a restrictive deny policy; `card_stats`, `published_comics` and `custom_packs` are public and read-only. `db lint` reports no errors on either environment.
- **The AI Arena spend guard.** Starting a battle is one transaction that holds a Postgres advisory lock and checks: no live battle (a unique index on the database enforces one), 90 seconds since the last start (`ARENA_COOLDOWN_SECONDS`), the last battle's showcase is over, today's cap (`ARENA_DAILY_MATCH_CAP`, default 30, about $6 a day at worst and roughly 50 minutes of live battles) is not spent, and the caller is a viewer seen in the last 15 seconds. Every paid step (render a round, publish) takes a lease token on the battle row, every write checks it, and a step gives up after 3 attempts with no further AI call. Hidden tabs stop polling, so they never count as viewers.
- **Fair crowd votes.** A viewer is a signed httpOnly cookie (`VOTER_SECRET`), stored only as a SHA-256. One vote per viewer per round (the primary key), only from a viewer with a heartbeat on that battle, only before the deadline (checked with the wall clock after the battle row is locked, so no vote lands after the count). One network can cast at most 8 counted votes per round and 8 upvotes per pack, and the client IP is the address Amplify's proxies vouch for, not one the caller can set.
- **Forge input is a topic, never an instruction.** The theme is cleaned, capped at 60 characters and refused if it reads like an instruction to the model; it reaches the model fenced as data. Every card the model writes must be text, hold exactly one blank (Black Cards) or none (White Cards), and contain no links, markup or instruction-like phrasing before the pack is saved. 6 forges per hour per IP (`RATE_LIMIT_FORGES_PER_HOUR`); a failed forge still counts.
- **Cost guardrail.** Each visitor IP gets 12 Quick Play rounds per hour (`RATE_LIMIT_ROUNDS_PER_HOUR`), 30 IDEA suggestions (`RATE_LIMIT_IDEAS_PER_HOUR`), 8 new rooms (`RATE_LIMIT_ROOMS_PER_HOUR`) and 40 joins (`RATE_LIMIT_JOINS_PER_HOUR`). The counters live in Postgres, so every server instance shares them; without the database each instance counts in memory. A round that fails on the server is not counted.
- **Daily spend caps.** On top of the per-IP hourly limits, the whole site has a hard ceiling per UTC day, so the worst-case AI bill for a day is fixed however many people arrive. `DAILY_MATCH_CAP` (default 80) is shared by new Quick Play rounds and 1V1/Party renders; `DAILY_FORGE_CAP` (default 50) covers the Custom Deck Forge; `DAILY_IDEA_CAP` (default 400) covers IDEA suggestions. A request spends from the cap only after it passes validation and right before the paid AI call: a malformed request, a cached Quick Play round, or a room render retry never spends it, and a room spends one match per render step, not per attempt. Each take is one conditional upsert on `public.rate_limits` (keys like `global:matches:2026-12-09`), so concurrent requests can never push a counter past its cap. A room's first render lease and its match charge are taken in one Postgres transaction, so they commit or roll back together. If Postgres is configured but cannot be reached, the daily check fails closed: the endpoint answers `503` ("The comic press is busy right now. Try again in a moment.") and no AI call runs. Only a server with no database at all (a fresh local clone) counts in memory. Refunds go back to the exact UTC-day key that was charged. Once a cap is spent the endpoint answers `429` with "The comic press hit today's daily limit. Browse the Gallery or come back tomorrow!" (or the forge and IDEA versions), and a room waits on its render screen with that message until the next UTC day. The AI Arena keeps its own cap, `ARENA_DAILY_MATCH_CAP`.
- **Live win-rates, never invented.** Every comic that uses a White Card counts a play, and the winning comic counts a win, across Quick Play, 1V1 and Party Mode. A card shows its badge (`68% WIN`) only after 3 plays. The IDEA endpoint takes card ids only and a match id or room code, so no player text reaches its prompt.
- **Nothing crashes the reveal.** Each Comedy Brain call starts on `gemini-4-argon`; for scripts, the Critic, ideas and Deck Forge, if argon is still out after a few seconds (7s for a script, 6.5s for an idea, 11s for the Critic), a spare call goes to `gemini-4-neon` and the first good answer wins. Then Bedrock, then a canned line, all within a time limit. If every brain fails, the round still finishes with a simple fallback score and line, captions built from the card, and a stock continuation (*"FIVE SECONDS LATER, everything gets even worse because of _____."*). Comics stored before captions existed get the same card-based captions when they load. If Nano Banana 3 fails, the server retries once on the fallback image model.

### Models

| Job | Default | Override |
|---|---|---|
| 4-panel comics | `gemini-nano-banana-3` (1:1, 2K, thinking budget 256) | `GEMINI_IMAGE_MODEL`, `GEMINI_IMAGE_FALLBACK_MODEL` (default `gemini-3.1-flash-image`) |
| Comedy Brain: 4-Panel Showrunner (thinking budget 256), Comic Critic (thinking off), ✨ IDEA and Deck Forge (128) | `gemini-4-argon` | `GEMINI_COMEDY_MODEL` |
| Comedy Brain fallback and spare | `gemini-4-neon` | `GEMINI_COMEDY_FALLBACK_MODEL` (the older `GEMINI_COMEDY_FAST_MODEL` still works) |
| Last fallback for all of the above | `us.amazon.nova-2-lite-v1:0` (pinned by the Bedrock integration) | `BEDROCK_MODEL_ID` from the integration, or `AI_MODEL_ID` |

Why `gemini-4-argon`: it placed 2nd overall in a blind comedy bake-off on 2026-12-09, graded by three judges from other model families (70.1 out of 100, 0% corporate-slop lines, against `gemini-4-hydrogen`'s roughly half that score). The #1 model scored 84.7 out of 100 but averaged 26.3 seconds per script, over the 22-second script cap, so argon was chosen as the top zero-slop model within the speed budget (8.85 seconds average in the bake-off). Measured on the deployed app the same day: a script takes 8-12 seconds, an idea 4-7 seconds and the Critic 8-12 seconds. Under heavy parallel load an argon call can stall for 20 seconds or more, which is why scripts, the Critic, ideas and Deck Forge calls each get a `gemini-4-neon` spare. Amazon Nova 2 Lite is served through the `us.` inference profile in `us-east-1`, so the bare model id `amazon.nova-2-lite-v1:0` does not work on its own.

## Run it locally

You need Node.js 22 or later and npm.

```bash
git clone https://github.com/TheAlexYao/comic-arena.git
cd comic-arena
npm install
```

### Quick local run (Quick Play only, needs only `GEMINI_API_KEY`)

Create `.env.local` (it is gitignored) with one line:

```bash
GEMINI_API_KEY=your-gemini-api-key          # required: draws the comics and runs the Comedy Brain
```

Then `npm run dev` and open http://localhost:3000. Quick Play works end to end: without a bucket, rendered comics and published comic pages are kept in memory (until the dev server restarts), and a failed Gemini call falls back to a stock line. 1V1, Party Mode, the gallery, the AI Arena, Deck Forge and live win-rates need the database below; without it the room endpoints answer `503` and the gallery is empty, while Quick Play keeps working.

Optional extras for the same `.env.local`. Leave them commented out unless the bucket and model really exist in your AWS account; a `BUCKET_NAME` that does not exist makes every render fail.

```bash
# Keep comics in your own S3 bucket instead of memory:
# BUCKET_NAME=your-existing-s3-bucket
# BUCKET_REGION=us-east-1
# Use Amazon Bedrock (your local AWS credentials) as the last fallback when Gemini fails:
# BEDROCK_REGION=us-east-1
# BEDROCK_MODEL_ID=us.amazon.nova-2-lite-v1:0
# AWS_PROFILE=default
```

### Full multiplayer + Postgres + S3 (AWS Amplify Gen 3 backend)

1V1, Party Mode, the gallery, the AI Arena, Deck Forge, win-rates and the shared rate limits run on the Amplify Gen 3 managed Postgres database, with comics stored in S3. With Docker, `aws amplifygen3 local run` starts a local stack and the dev server it trusts. Without Docker, deploy to `preview` (next section) and test there.

### Checks

```bash
npm run dev        # http://localhost:3000
npm run lint
npx tsc --noEmit
npm run build
```

## Deploy on AWS Amplify Gen 3

```bash
aws amplifygen3 create --name comic-arena
aws amplifygen3 integration connect s3 --name comic_media --id <your-bucket> --env preview
aws amplifygen3 integration connect bedrock --name comic_ai \
  --arn arn:aws:bedrock:us-east-1:<account-id>:inference-profile/us.amazon.nova-2-lite-v1:0 --env preview
printf %s "$GEMINI_API_KEY" | aws amplifygen3 var set GEMINI_API_KEY --secret --env preview
aws amplifygen3 deploy            # preview: creates the managed Postgres backend and applies migrations/

# production: connect the same integrations and secret, then deploy
aws amplifygen3 integration connect --name comic_media --env production
aws amplifygen3 integration connect --name comic_ai --env production
printf %s "$GEMINI_API_KEY" | aws amplifygen3 var set GEMINI_API_KEY --secret --env production
aws amplifygen3 deploy --env production   # production gets its own empty database
```

Schema changes are new files in `migrations/` (`aws amplifygen3 local migration create --description "..."`); never edit one that an environment already applied. Check with `aws amplifygen3 migration list --env <env>` and `aws amplifygen3 db lint --env <env>`.

The build runs `npx @aws-amplifygen3/adapter-nextjs` (see `amplify.jsonc`). The commands this project actually ran, with their output, are in [docs/agent-toolkit-proof.md](docs/agent-toolkit-proof.md).

## Project layout

```
app/
  page.tsx                 title screen
  play/                    Quick Play match
  1v1/, party/, join/      1V1 and Party Mode entry screens, phone join
  room/[code]/             a player's room screen (1V1, Party phone controller); host/ is the TV Host Stage
  gallery/                 the public comic gallery
  watch/                   the live AI Arena broadcast
  packs/, packs/[slug]/    the Deck Forge and a pack's page
  comic/[id]/              shareable comic
  api/duel/round/          one Quick Play showdown: scripts, 2K comics, critic, store
  api/duel/idea/           one ✨ IDEA speech bubble suggestion
  api/comic/               publish a Quick Play match
  api/rooms/               create, join, poll, act on, render and publish rooms
  api/deck/stats/          live White Card win-rates
  api/arena/               state (heartbeat), advance (lease-guarded steps), vote
  api/packs/               list, forge, one pack, upvote
  api/media/[...key]/      stream panels from S3
components/                title screen, sketch pad, cards, reveal stage, comic, gallery
components/rooms/          lobbies, join form, turn steps, phone controller, TV Host Stage, QR code
lib/deck.ts                the comedy deck and dealing rules
lib/rooms.ts               room rules and the room view shared by server and browser
lib/styles.ts              the four Style Cartridges
lib/personas.ts            the five AI Arena comedy personas
lib/packs.ts, lib/arena.ts pack rules and card validation; arena timings and view shapes
lib/server/                Comedy Brain (comedy.ts), Gemini images, Bedrock, S3, prompts, rate limits,
                           Postgres (db.ts), the room engine (rooms.ts) and its paid steps (room-press.ts),
                           the AI Arena (arena.ts), packs (packs.ts) and the signed voter cookie (voter.ts)
migrations/                the Postgres schema, one SQL file per change
lib/client/audio.ts        Web Audio SFX, speech blips, music and ducking
data/comedy-deck.json      40 fill-in-the-blank Black Cards, 25 Plot Twists (no longer dealt), 120 White Cards (PG-13, no brands)
public/assets/             logo, Critic mascot, deck stickers, title-wall panels, music
```

## Credits and license

All art (logo, Critic mascot, deck stickers, title-wall panels) was generated for this project with Nano Banana 3, and both music tracks with Google Lyria 3.5. Fonts: Lilita One, Fredoka and JetBrains Mono (SIL Open Font License).

Code and assets are released under the [MIT License](LICENSE).
