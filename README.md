# Comic Arena

[![License: MIT](https://img.shields.io/badge/License-MIT-ffc62e.svg)](LICENSE)
![Built on AWS Amplify Gen 3](https://img.shields.io/badge/AWS-Amplify%20Gen%203-ff3d8b.svg)

**A two-round comic battle you draw yourself.** A Black Card sets up a joke with a blank, you fill it with a White Card or your own drawing, sketch the gag and write an optional speech bubble, and an AI Rival does the same. Both panels are rendered live as real comic art, a tuxedo-cat Comic Critic judges them blind on three bars and roasts both, and the winner becomes canon. Every panel gets a yellow narrator caption box, so it reads like a real comic even with no speech bubble. Round 2 (1.5x points) continues the winning panel's own story with a narrator line written for it, and the match ends as a shareable two-panel comic strip.

Built for the AWS Amplify "Amplify Your Ideas" hackathon (`#personal-expression`).

**Play it:** https://comic-arena.amplify.app (production). The `preview` environment, https://preview-c624--comic-arena.amplify.app, gets each change first.

## How a match works (about 90 seconds)

1. **Title screen.** Pick **QUICK PLAY** to battle the AI Rival right away. No sign-up. (**1V1** and **PARTY MODE** preview the next update and jump into Quick Play.)
2. **Round 1 Black Card.** A fill-in-the-blank setup slams onto the screen, for example *"Medusa is at the hair salon, and the stylist tries to stay calm using _____."*
3. **Step 1: pick your play (no clock).** Tap one of three collectible White Cards and watch it slot into the blank, then hit **DRAW THIS →**. Or hit **FREESTYLE · DRAW ANYTHING** and your drawing fills the blank. Cards and freestyle score on equal terms.
4. **Step 2: draw and caption (60 seconds).** The clock starts now. The joke you are drawing stays pinned at the top (**← CARDS** goes back without losing your sketch). Sketch on the ring-bound pad (6 markers, 3 brush sizes, Undo, Clear; mouse, pen or finger), add an optional speech bubble (up to 70 characters) and hit **LOCK IN!**, or let the clock run out. On a phone the whole step fits one screen, so drawing never scrolls the page.
5. **Ink drying.** Your sketch drops onto the desk as a printing plate while both panels render in parallel and the Critic heckles.
6. **Showtime.** Each panel flips over with its yellow narrator caption box across the top (written by the Critic from what is actually drawn, so a silent panel still tells its story) and its speech bubble types out, the Critic types a roast while the three score bars (Visual gag 40, Comedy 35, Fit 25) fill, and the winner gets the starburst knockout and the **CANON LOCKED!** stamp. The loser gets **CUT!**
7. **Round 2: PANEL 2 · WHAT HAPPENS NEXT? (1.5x points).** Instead of a random card, Round 2 opens with a narrator line written for Canon Panel 1 that continues its own characters and action, with a blank to fill (*"FIVE SECONDS LATER, the spin instructor hits the emergency brake, revealing _____."*). Step 1 shows Canon Panel 1 next to that line, three fresh White Cards and **FREESTYLE**. Both players build Panel 2 on Canon Panel 1: same characters and art style, new poses, expressions and camera angle.
8. **The strip.** The finished two-panel comic, every panel topped by its caption box, gets a permanent link (`/comic/<id>`), the Critic's last word on the two published panels, a **PLAY THE STRIP** read-along (each caption in a deep narrator voice, then the speech bubble in the speaker's voice), a peek at the two cut panels, a PNG download with the captions drawn in, and a rematch button.

## Sound

Everything except the two music tracks is synthesized in the browser with the Web Audio API, so there are no voice or SFX files to load:

- **Critic speech blips** in the style of courtroom-drama games: each character of a typed line plays a short pitch-varied blip, with pauses on punctuation and a higher accent on `!` and `?`. Your speech bubble and the Rival's have their own blip voices, and the narrator caption boxes get a deeper narrator voice.
- **Comic SFX:** paper snaps on cards, a heavy desk-slam stamp for the Black Card, LOCK IN! and CUT!, a whoosh-and-sting on each panel flip, a knockout fanfare, and timer ticks in the last 10 seconds.
- **Music:** two original tracks made with Google Lyria 3.5 (a title theme and a sketch-sprint groove). Music ducks under reveals and typed lines.

Sound starts after your first click (browser autoplay rules). **Music** and **SFX** toggles sit in the corner of every screen.

## Architecture

```
Browser (Next.js 16 App Router, React 19)
  │  POST /api/duel/round   one round: sketch + card + speech bubble
  │  POST /api/comic        publish the finished strip
  │  GET  /comic/<id>       the shareable strip
  │  GET  /api/media/...    rendered panels, streamed from S3
  ▼
AWS Amplify Gen 3 (hosting + server compute; production and preview environments)
  ├── Amazon Bedrock  (first-party `bedrock` integration, Amazon Nova 2 Lite)
  │     AI Rival picks the card that fills the blank funniest, writes a line and a visual gag
  │     Comic Critic judges both rendered panels blind (vision): scores, roast, a caption per panel
  │       and, in Round 1, each panel's own Round 2 continuation, all in one reply
  │     Comic Critic signs off on the published strip, looking only at its 2 canon panels
  ├── Amazon S3       (first-party `s3` integration, private bucket)
  │     rendered panels, round results, published comic strips
  └── Gemini API      (server-side fetch, key stored as an Amplify secret)
        Nano Banana 3 renders each panel, using your sketch and Canon Panel 1 as references
```

What runs in parallel during one round: your panel starts rendering the moment you lock in; the Rival picks its move on Bedrock and its panel renders alongside yours; when both are done, the Critic judges both images. A round takes about 12 seconds on the deployed app.

Notes on the design:

- **No AWS keys anywhere.** Amplify Gen 3 integrations inject `BUCKET_NAME`, `BUCKET_REGION`, `BEDROCK_MODEL_ID` and `BEDROCK_REGION` and scope the app's runtime role to just that bucket and that model. `GEMINI_API_KEY` is an Amplify secret, read only by server code.
- **The canon cannot be faked.** Round results are written to S3 by the server. Round 2 reads Canon Panel 1 and its continuation line from the stored Round 1 result (the browser never sends prompt text), and a published strip is assembled only from stored results. Card text is looked up by id on the server.
- **Blind judging.** A coin flip decides which panel the Critic sees first. Both are labelled ENTRY 1 and ENTRY 2 with nothing saying who made them, and the scores are mapped back afterwards (`blindOrder` in each stored round). The rubric weighs the drawing first, and a silent visual gag counts as much as a witty caption.
- **Cost guardrail.** Each visitor IP gets 12 live rounds per hour (`RATE_LIMIT_ROUNDS_PER_HOUR`). A round that fails on the server is not counted.
- **Nothing crashes the reveal.** If the Critic call fails, the round still finishes with a simple fallback score and line, captions built from the card, and a stock continuation (*"FIVE SECONDS LATER, everything gets even worse because of _____."*). Strips stored before captions existed get the same card-based captions when they load. If Nano Banana 3 fails, the server retries once on the fallback image model.

### Models

| Job | Default | Override |
|---|---|---|
| Comic panels | `gemini-nano-banana-3` (4:3, 1K, thinking budget 256) | `GEMINI_IMAGE_MODEL`, `GEMINI_IMAGE_FALLBACK_MODEL` (default `gemini-3.1-flash-image`) |
| AI Rival + Comic Critic | `us.amazon.nova-2-lite-v1:0` (pinned by the Bedrock integration) | `BEDROCK_MODEL_ID` from the integration, or `AI_MODEL_ID` |

Amazon Nova 2 Lite is served through the `us.` inference profile in `us-east-1`, so the bare model id `amazon.nova-2-lite-v1:0` does not work on its own.

## Run it locally

You need Node.js 22 or later and npm.

```bash
git clone https://github.com/TheAlexYao/comic-arena.git
cd comic-arena
npm install
```

Create `.env.local` (it is gitignored):

```bash
GEMINI_API_KEY=your-gemini-api-key          # required: renders the panels
# Optional. Without a bucket, panels and comics are kept in memory and the game still plays.
BUCKET_NAME=your-s3-bucket
BUCKET_REGION=us-east-1
# Optional. Uses your local AWS credentials for Bedrock; without access the Critic falls back to simple scores.
BEDROCK_REGION=us-east-1
BEDROCK_MODEL_ID=us.amazon.nova-2-lite-v1:0
AWS_PROFILE=default
```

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
aws amplifygen3 deploy            # deploys to the preview environment and prints its URL

# production: connect the same integrations and secret, then deploy
aws amplifygen3 integration connect --name comic_media --env production
aws amplifygen3 integration connect --name comic_ai --env production
printf %s "$GEMINI_API_KEY" | aws amplifygen3 var set GEMINI_API_KEY --secret --env production
aws amplifygen3 deploy --env production
```

The build runs `npx @aws-amplifygen3/adapter-nextjs` (see `amplify.jsonc`). The commands this project actually ran, with their output, are in [docs/agent-toolkit-proof.md](docs/agent-toolkit-proof.md).

## Project layout

```
app/
  page.tsx                 title screen
  play/                    Quick Play match
  comic/[id]/              shareable strip
  api/duel/round/          one round: render, rival, critic, store
  api/comic/               publish a finished match
  api/media/[...key]/      stream panels from S3
components/                title screen, mode preview, sketch pad, cards, reveal stage, strip
lib/deck.ts                the comedy deck and dealing rules
lib/server/                Gemini, Bedrock, S3, prompts, rate limit
lib/client/audio.ts        Web Audio SFX, speech blips, music and ducking
data/comedy-deck.json      40 fill-in-the-blank Black Cards, 25 Plot Twists (no longer dealt), 120 White Cards (PG-13, no brands)
public/assets/             logo, Critic mascot, deck stickers, title-wall panels, music
```

## Credits and license

All art (logo, Critic mascot, deck stickers, title-wall panels) was generated for this project with Nano Banana 3, and both music tracks with Google Lyria 3.5. Fonts: Lilita One, Fredoka and JetBrains Mono (SIL Open Font License).

Code and assets are released under the [MIT License](LICENSE).
