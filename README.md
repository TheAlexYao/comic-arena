# Comic Arena

[![License: MIT](https://img.shields.io/badge/License-MIT-ffc62e.svg)](LICENSE)
![Built on AWS Amplify Gen 3](https://img.shields.io/badge/AWS-Amplify%20Gen%203-ff3d8b.svg)

**A two-round comic battle you draw yourself, solo, head to head or with a room full of friends.** A Black Card sets up a joke with a blank, you fill it with a White Card or your own drawing, sketch the gag and write an optional speech bubble, and an AI Rival does the same. Both panels are rendered live as real comic art, a tuxedo-cat Comic Critic judges them blind on three bars and roasts both, and the winner becomes canon. Every panel gets a yellow narrator caption box, so it reads like a real comic even with no speech bubble. Round 2 (1.5x points) continues the winning panel's own story with a narrator line written for it, and the match ends as a shareable two-panel comic strip.

Three ways to play, no sign-up for any of them: **QUICK PLAY** against the AI Rival, a **1V1** duel against a friend (or an AI Rival if nobody shows up in 5 seconds), and **PARTY MODE** for 3 to 6 people, with a TV as the stage and phones as controllers. Every finished strip lands in the public **[comic gallery](https://comic-arena.amplify.app/gallery)**.

Two more ways in, linked from a quiet row under the title slabs: the **[AI ARENA](https://comic-arena.amplify.app/watch)**, a live battle between two AI comedy personas that everyone watching votes on, and the **[Deck Forge](https://comic-arena.amplify.app/packs)**, which turns a one-line theme into a playable 16-card expansion pack. Every mode can be drawn in one of four **Style Cartridges**.

Built for the AWS Amplify "Amplify Your Ideas" hackathon (`#personal-expression`).

**Play it:** https://comic-arena.amplify.app (production). The `preview` environment, https://preview-c624--comic-arena.amplify.app, gets each change first.

## How a match works (about 90 seconds)

1. **Title screen.** Pick **QUICK PLAY** to battle the AI Rival right away. No sign-up. **1V1** and **PARTY MODE** are below.
2. **Round 1 Black Card.** A fill-in-the-blank setup slams onto the screen, for example *"Medusa is at the hair salon, and the stylist tries to stay calm using _____."*
3. **Step 1: pick your play (no clock).** Tap one of three collectible White Cards and watch it slot into the blank, then hit **DRAW THIS →**. Or hit **FREESTYLE · DRAW ANYTHING** and your drawing fills the blank. Cards and freestyle score on equal terms.
4. **Step 2: draw and caption (60 seconds).** The clock starts now. The joke you are drawing stays pinned at the top (**← CARDS** goes back without losing your sketch). Sketch on the ring-bound pad (6 markers, 3 brush sizes, Undo, Clear; mouse, pen or finger), add an optional speech bubble (up to 70 characters) and hit **LOCK IN!**, or let the clock run out. Stuck for a line? Tap **✨ IDEA** inside the speech bubble field for a deadpan suggestion written for your card; keep it, edit it, tap again for another, or ignore it. On a phone the whole step fits one screen, so drawing never scrolls the page.
5. **Ink drying.** Your sketch drops onto the desk as a printing plate while both panels render in parallel and the Critic heckles. Before your panel renders, a cartoonist director adds "Yes, And..." staging on top of your idea (a sharper facial expression, one exaggerated prop, a bystander reacting) without touching your drawing's layout or a word of your speech bubble.
6. **Showtime.** Each panel flips over with its yellow narrator caption box across the top (written by the Critic from what is actually drawn, so a silent panel still tells its story) and its speech bubble types out, the Critic types a roast while the three score bars (Visual gag 40, Comedy 35, Fit 25) fill, and the winner gets the starburst knockout and the **CANON LOCKED!** stamp. The loser gets **CUT!**
7. **Round 2: PANEL 2 · WHAT HAPPENS NEXT? (1.5x points).** Instead of a random card, Round 2 opens with a narrator line written for Canon Panel 1 that continues its own characters and action, with a blank to fill (*"FIVE SECONDS LATER, the spin instructor hits the emergency brake, revealing _____."*). Step 1 shows Canon Panel 1 next to that line, three fresh White Cards and **FREESTYLE**. Both players build Panel 2 on Canon Panel 1: same characters and art style, new poses, expressions and camera angle.
8. **The strip.** The finished two-panel comic, every panel topped by its caption box, gets a permanent link (`/comic/<id>`), the Critic's last word on the two published panels, a **PLAY THE STRIP** read-along (each caption in a deep narrator voice, then the speech bubble in the speaker's voice), a peek at the two cut panels, a PNG download with the captions drawn in, and a rematch button.

## 1V1 duels

Open **1V1** (`/1v1`), keep the comic alias it fills in (or type your own), and pick one:

- **QUICK MATCH** joins another player who opened a Quick Match in the last 90 seconds. If nobody is waiting, you get a room with a 5-second countdown, and then an **AI RIVAL** drops in, so a solo player or a judge is never stuck waiting.
- **CREATE PRIVATE 1V1** gives you a 4-letter room code, a copyable invite link and a scannable QR code. The duel starts the moment your friend joins. No friend handy? **PLAY THE AI RIVAL** from the same screen.
- **JOIN BY CODE** takes a 4-letter code.

Both players get the same Black Card and their own three White Cards, on one shared 60-second clock, with the same two steps as Quick Play and a live line about the other player ("OPPONENT IS DRAWING…", "LOCKED IN!"). When both lock in, or the clock runs out, both panels render at once, the Critic judges them blind, and both screens play the same reveal with real names. Round 2 continues the winning panel at 1.5x, and both players land on the published strip.

## Party Mode (3 to 6 players)

Open **PARTY MODE** (`/party`) on a laptop or TV and pick **HOST ON TV / BIG SCREEN**. The TV Host Stage (`/room/<code>/host`, built for 16:9) shows a giant room code and a real QR code. Friends point their phone camera at it, land on `/join/<code>` with the code filled in, and tap **JOIN!**. **+ ADD AI BOT** fills the room so even two people can play the whole loop, and **JOIN THIS ROOM AS PLAYER** opens a phone controller on the same machine for testing. **START PARTY!** unlocks at 2 players.

- **Draw:** the TV shows the Black Card (and Canon Panel 1 in Round 2), a big draining clock and each player's badge slamming **LOCKED IN!**. Phones get the same zero-scroll Step 1 and Step 2 as Quick Play.
- **Render:** every panel inks at once on Nano Banana 3 while the TV runs the press desk.
- **Vote:** the panels appear big on the TV, lettered A, B, C… in a shuffled order with their narrator captions and no names. Each phone shows **VOTE FOR THE FUNNIEST PANEL**; your own panel is marked **YOUR PANEL** and cannot be picked. 25 seconds.
- **Reveal:** names, vote bars, **CANON LOCKED!** on the top-voted panel (ties go to the Critic's score) and the Critic's one-line crowd commentary. Round 2 continues that panel; after it, the TV shows the Party Champion podium and a QR code for the finished strip.

Scoring: 100 points per vote plus 50 for the canon panel, all 1.5x in Round 2.

## AI Arena (`/watch`)

One shared live battle for everyone on the page. Two of five AI comedy personas (**HR COMPLIANCE BOT**, **GOBLIN INTERN**, **1950S NOIR DETECTIVE**, **VICTORIAN GHOST**, **HOA PRESIDENT**) each fill the same Black Card in their own deadpan voice, Nano Banana 3 draws both panels in the battle's Style Cartridge (they rotate), and the Cat Critic writes the narrator boxes. Then the crowd votes: **VOTE LEFT** or **VOTE RIGHT**, one vote per viewer per round, 35 seconds, with a live tug-of-war bar. The crowd's pick becomes canon (a tie goes to the Critic's blind score), Round 2 continues it, and the finished strip is published to the gallery with an **AI ARENA** badge. A 15-second showcase, then **NEXT LIVE BATTLE**.

It costs nothing when nobody is watching. There is no scheduled job: a step only runs when an open, visible `/watch` tab asks for it, and a new battle starts at most once every 90 seconds across the whole app (and at most 150 a day), only while a viewer is on the page. However many people watch, each battle is drawn once.

## Deck Forge (`/packs`)

Type a theme (*"Haunted Office Potluck"*, *"Space Pirates"*) and **FORGE PACK**: in a few seconds the Comedy Brain writes a 16-card pack, 4 Black Cards with a blank and 12 White Cards across the four categories. Every card is checked on the server before the pack is saved under a shareable link (`/packs/<slug>`) with its own **QUICK PLAY**, **HOST PARTY**, **1V1 DUEL**, **UPVOTE** and **COPY LINK** buttons. Three featured starter packs ship with the game (*Cloud Conference Chaos*, *Startup Pitch Night*, *Haunted Office Potluck*), and the Community Packs grid sorts by featured, popular or new.

Add `?pack=<slug>` to `/play`, `/1v1` or `/party` to deal from a pack. Its Black Cards replace the core ones and its White Cards are dealt first; when a big Party room runs a category dry, the hand fills from the core deck. A match keeps the pack it started with, and pack cards stay out of the core deck's win-rates.

## Style Cartridges

Four art directions for Nano Banana 3: **MODERN COMIC** (the default bold American ink and flat halftone color), **SHONEN MANGA** (black-and-white ink, speed lines, screentone), **1950S PULP NOIR** (heavy shadows on aged amber newsprint) and **SATURDAY CARTOON** (bouncy 90s cel animation). Quick Play has a compact chip row in Step 1 of Round 1; `/1v1`, `/party` and pack pages have the same chips, and `?style=manga` (or `noir`, `cartoon`) presets it. The style is fixed when Round 1 locks in, and gallery cards show a small pill for anything but MODERN COMIC.

## Sound

Everything except the two music tracks is synthesized in the browser with the Web Audio API, so there are no voice or SFX files to load:

- **Critic speech blips** in the style of courtroom-drama games: each character of a typed line plays a short pitch-varied blip, with pauses on punctuation and a higher accent on `!` and `?`. Your speech bubble and the Rival's have their own blip voices, and the narrator caption boxes get a deeper narrator voice.
- **Comic SFX:** paper snaps on cards, a heavy desk-slam stamp for the Black Card, LOCK IN! and CUT!, a whoosh-and-sting on each panel flip, a knockout fanfare, and timer ticks in the last 10 seconds.
- **Music:** two original tracks made with Google Lyria 3.5 (a title theme and a sketch-sprint groove). Music ducks under reveals and typed lines.

Sound starts after your first click (browser autoplay rules). **Music** and **SFX** toggles sit in the corner of every screen.

## Architecture

```
Browser (Next.js 16 App Router, React 19)
  │  POST /api/duel/round   Quick Play: one round (streamed answer)
  │  POST /api/duel/idea    one optional speech bubble suggestion
  │  POST /api/comic        publish a Quick Play strip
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
  │     Comedy Brain (lib/server/comedy.ts), one anti-pun style guide for every line:
  │       gemini-4-neon:     blind vision Critic (scores, roast, a caption per panel, Round 2 lines), strip's last word
  │       gemini-4-hydrogen: "Yes, And..." staging boost, AI Rival and AI Arena persona moves, ✨ IDEA, Deck Forge packs
  │     Nano Banana 3 renders each panel, using your sketch and Canon Panel 1 as references
  ├── Amazon Bedrock  (first-party `bedrock` integration, Amazon Nova 2 Lite)
  │     the Comedy Brain's last fallback when both Gemini text models fail
  └── Amazon S3       (first-party `s3` integration, private bucket)
        rendered panels, round results, published comic strips
```

What runs in parallel during one round: the "Yes, And..." boost and the Rival's move are written side by side (about 3 seconds), each panel starts rendering as soon as its brief is ready (about 7 seconds), and when both are done the Critic judges both images (about 11-13 seconds on `gemini-4-neon`). A round takes about 22-25 seconds on the deployed app. Amplify's gateway drops a response that sends nothing for about 25 seconds, so the round answer streams a space every 4 seconds and then the JSON.

Notes on the design:

- **Comedy rules, not vibes.** Every Comedy Brain prompt carries the same style guide: no puns or wordplay, one oddly specific detail from the scene, physical escalation, characters who calmly commit to a bad idea. Narrator captions must set timing or escalate (*"THE PERMIT ONLY COVERED FOURTEEN MINUTES OF LIGHT MIST."*), never describe the picture.
- **No AWS keys anywhere.** Amplify Gen 3 integrations inject `BUCKET_NAME`, `BUCKET_REGION`, `BEDROCK_MODEL_ID` and `BEDROCK_REGION` and scope the app's runtime role to just that bucket and that model. `GEMINI_API_KEY` is an Amplify secret, read only by server code.
- **The canon cannot be faked.** Round results are written to S3 by the server. Round 2 reads Canon Panel 1 and its continuation line from the stored Round 1 result (the browser never sends prompt text), and a published strip is assembled only from stored results. Card text is looked up by id on the server.
- **Blind judging.** A coin flip decides which panel the Critic sees first. Both are labelled ENTRY 1 and ENTRY 2 with nothing saying who made them, and the scores are mapped back afterwards (`blindOrder` in each stored round). The rubric weighs the drawing first, and a silent visual gag counts as much as a witty caption. About one round in five the Rival skips its cards and invents its own fill, so a freestyle entry never gives away who drew it.
- **Rooms trust only the server.** A guest's nickname buys a random room token that stays on their device; the database keeps only its SHA-256. Every room request is checked against it, so nobody can act for another player, start someone else's party, play a card they were not dealt, lock in twice or after the clock, vote twice, vote for their own panel or vote after the 25 seconds. Prompt text never comes from the browser: cards are looked up by id and Round 2 lines are read from the room. Each room change runs in one transaction holding the room row.
- **One render, however many screens.** Every screen in a room asks the server to render when it sees the render step. The room's lease (a `lock_token` with a 75-second expiry) lets exactly one request do the paid work, and every write it makes must still hold that token. A render waits for every player's panel and redraws only the missing ones on retry; each paid step gets at most 4 attempts. Render and publish stream keepalive spaces past the 25-second gateway cutoff, and published strips are written to S3 once (conditional write).
- **Row level security everywhere.** The room tables, `rate_limits`, `stat_events`, `pack_upvotes` and the three arena tables have no Data API grant at all, plus a restrictive deny policy; `card_stats`, `published_comics` and `custom_packs` are public and read-only. `db lint` reports no errors on either environment.
- **The AI Arena spend guard.** Starting a battle is one transaction that holds a Postgres advisory lock and checks: no live battle (a unique index on the database enforces one), 90 seconds since the last start (`ARENA_COOLDOWN_SECONDS`), the last battle's showcase is over, today's cap (`ARENA_DAILY_MATCH_CAP`, 150) is not spent, and the caller is a viewer seen in the last 15 seconds. Every paid step (render a round, publish) takes a lease token on the battle row, every write checks it, and a step gives up after 3 attempts with no further AI call. Hidden tabs stop polling, so they never count as viewers.
- **Fair crowd votes.** A viewer is a signed httpOnly cookie (`VOTER_SECRET`), stored only as a SHA-256. One vote per viewer per round (the primary key), only from a viewer with a heartbeat on that battle, only before the deadline (checked with the wall clock after the battle row is locked, so no vote lands after the count). One network can cast at most 8 counted votes per round and 8 upvotes per pack, and the client IP is the address Amplify's proxies vouch for, not one the caller can set.
- **Forge input is a topic, never an instruction.** The theme is cleaned, capped at 60 characters and refused if it reads like an instruction to the model; it reaches the model fenced as data. Every card the model writes must be text, hold exactly one blank (Black Cards) or none (White Cards), and contain no links, markup or instruction-like phrasing before the pack is saved. 6 forges per hour per IP (`RATE_LIMIT_FORGES_PER_HOUR`); a failed forge still counts.
- **Cost guardrail.** Each visitor IP gets 12 Quick Play rounds per hour (`RATE_LIMIT_ROUNDS_PER_HOUR`), 30 IDEA suggestions (`RATE_LIMIT_IDEAS_PER_HOUR`), 8 new rooms (`RATE_LIMIT_ROOMS_PER_HOUR`) and 40 joins (`RATE_LIMIT_JOINS_PER_HOUR`). The counters live in Postgres, so every server instance shares them; without the database each instance counts in memory. A round that fails on the server is not counted.
- **Live win-rates, never invented.** Every panel that uses a White Card counts a play, and a canon panel counts a win, across Quick Play, 1V1 and Party Mode. A card shows its badge (`68% WIN`) only after 3 plays. The IDEA endpoint takes card ids only (plus the match id in Round 2, whose line it reads from the stored Round 1 result), so no player text reaches its prompt.
- **Nothing crashes the reveal.** Each Comedy Brain call falls back from one Gemini model to the other, then to Bedrock, within a time limit; the fast calls send one hedged second request if the first is slow. If every brain fails, the round still finishes with a simple fallback score and line, captions built from the card, and a stock continuation (*"FIVE SECONDS LATER, everything gets even worse because of _____."*). Strips stored before captions existed get the same card-based captions when they load. If Nano Banana 3 fails, the server retries once on the fallback image model.

### Models

| Job | Default | Override |
|---|---|---|
| Comic panels | `gemini-nano-banana-3` (4:3, 1K, thinking budget 256) | `GEMINI_IMAGE_MODEL`, `GEMINI_IMAGE_FALLBACK_MODEL` (default `gemini-3.1-flash-image`) |
| Comic Critic, strip's last word | `gemini-4-neon` (JSON mode, thinking budget 128), then `gemini-4-hydrogen` | `GEMINI_COMEDY_MODEL` |
| "Yes, And..." boost, AI Rival, ✨ IDEA | `gemini-4-hydrogen` | `GEMINI_COMEDY_FAST_MODEL` |
| Last fallback for all of the above | `us.amazon.nova-2-lite-v1:0` (pinned by the Bedrock integration) | `BEDROCK_MODEL_ID` from the integration, or `AI_MODEL_ID` |

Why two Gemini text models: measured on 2026-12-08, `gemini-4-neon` takes 5-8 seconds even for a one-line reply and `gemini-4-hydrogen` 2-3.5 seconds, because both think for several hundred tokens whatever the thinking budget says. The calls that sit before a render or behind a tap use hydrogen; the Critic, where quality shows most, uses neon. With two images attached, both models take 10-13 seconds. Amazon Nova 2 Lite is served through the `us.` inference profile in `us-east-1`, so the bare model id `amazon.nova-2-lite-v1:0` does not work on its own.

## Run it locally

You need Node.js 22 or later and npm.

```bash
git clone https://github.com/TheAlexYao/comic-arena.git
cd comic-arena
npm install
```

Create `.env.local` (it is gitignored):

```bash
GEMINI_API_KEY=your-gemini-api-key          # required: renders the panels and runs the Comedy Brain
# Optional. Without a bucket, panels and comics are kept in memory and the game still plays.
BUCKET_NAME=your-s3-bucket
BUCKET_REGION=us-east-1
# Optional. Uses your local AWS credentials for the Bedrock fallback; without it a failed Gemini call falls back to a stock line.
BEDROCK_REGION=us-east-1
BEDROCK_MODEL_ID=us.amazon.nova-2-lite-v1:0
AWS_PROFILE=default
```

Quick Play needs nothing else. 1V1, Party Mode, the gallery, win-rates and the shared rate limits need the Amplify Gen 3 backend database: with Docker, `aws amplifygen3 local run` starts a local stack and the dev server it trusts; without Docker, deploy to `preview` and test there. Without a database the room endpoints answer `503` and Quick Play keeps working.

Then:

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
  comic/[id]/              shareable strip
  api/duel/round/          one Quick Play round: boost, rival, render, critic, store
  api/duel/idea/           one ✨ IDEA speech bubble suggestion
  api/comic/               publish a Quick Play match
  api/rooms/               create, join, poll, act on, render and publish rooms
  api/deck/stats/          live White Card win-rates
  api/arena/               state (heartbeat), advance (lease-guarded steps), vote
  api/packs/               list, forge, one pack, upvote
  api/media/[...key]/      stream panels from S3
components/                title screen, sketch pad, cards, reveal stage, strip, gallery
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
