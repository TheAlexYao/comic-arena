# AWS Agent Toolkit Proof

Installed on 2026-12-08 via `aws agent-toolkit add-skill --skill-name aws-amplify --profile default`.

```json
{
    "skills": [
        {
            "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
            "name": "aws-amplify",
            "path": "/Users/alexyao/.agents/skills/aws-amplify/SKILL.md"
        },
        {
            "agent": "Claude Code",
            "name": "aws-amplify",
            "path": "/Users/alexyao/.claude/skills/aws-amplify/SKILL.md"
        },
        {
            "agent": "Cline",
            "name": "aws-amplify",
            "path": "/Users/alexyao/.cline/skills/aws-amplify/SKILL.md"
        },
        {
            "agent": "Cursor",
            "name": "aws-amplify",
            "path": "/Users/alexyao/.cursor/skills/aws-amplify/SKILL.md"
        },
        {
            "agent": "Kiro",
            "name": "aws-amplify",
            "path": "/Users/alexyao/.kiro/skills/aws-amplify/SKILL.md"
        },
        {
            "agent": "OpenClaw",
            "name": "aws-amplify",
            "path": "/Users/alexyao/.openclaw/skills/aws-amplify/SKILL.md"
        },
        {
            "agent": "Pi",
            "name": "aws-amplify",
            "path": "/Users/alexyao/.pi/agent/skills/aws-amplify/SKILL.md"
        }
    ]
}

```

## Building and deploying with the skill (2026-12-08)

The coding agent loaded the installed `aws-amplify` skill (`SKILL.md` plus `references/getting-started.md`, `references/integration-aws.md` and `references/core-var.md`) and followed it to create the app, connect AWS integrations, store the Gemini key as a secret and deploy to the `preview` environment. Output below is copied from the terminal. The AWS account id is replaced with `<account-id>`; no secret value was ever printed.

### 1. Create the Amplify Gen 3 app

```text
$ aws amplifygen3 app get --app comic-arena --profile default --region us-east-1
App 'comic-arena' not found.

$ aws amplifygen3 create --name comic-arena --profile default --region us-east-1
Waiting for IAM role to become available...

✓ App 'comic-arena' created successfully.

Configuration file created:
    amplify.jsonc

Added /.amplify/ to .gitignore (build output).

Website URL will be created after the first deployment.

Environments created:
  - preview  (default)
  - production
```

### 2. Connect Amazon S3 and Amazon Bedrock (first-party integrations, no AWS keys)

The bucket was created private (public access blocked, SSE-S3 encryption, a bucket policy that refuses plain HTTP) before connecting, as the skill's S3 section asks. Bedrock is pinned to the Amazon Nova 2 Lite inference profile, so the runtime role can call only that model.

```text
$ aws amplifygen3 integration connect s3 --name comic_media --id comic-arena-media-<account-id> --env preview
✓ Created S3 integration 'comic_media' (arn:aws:s3:::comic-arena-media-<account-id>)
  Bucket:     arn:aws:s3:::comic-arena-media-<account-id>
✓ Connected to preview

$ aws amplifygen3 integration connect bedrock --name comic_ai --arn arn:aws:bedrock:us-east-1:<account-id>:inference-profile/us.amazon.nova-2-lite-v1:0 --env preview
✓ Created Bedrock integration 'comic_ai'
  Model:      us.amazon.nova-2-lite-v1:0
✓ Connected to preview
```

### 3. Store the Gemini key as an encrypted secret

The key was read from the password manager into a shell variable and piped on stdin, so it never appeared in a command line, a file in the repository or a log.

```text
$ printf %s "$GEMINI_API_KEY" | aws amplifygen3 var set GEMINI_API_KEY --secret --env preview --profile default --region us-east-1
✓ Set GEMINI_API_KEY in preview environment

$ aws amplifygen3 var list --all -e preview
BEDROCK_MODEL_ID=us.amazon.nova-2-lite-v1:0  # integration: comic_ai
BEDROCK_REGION=us-east-1  # integration: comic_ai
BUCKET_NAME=comic-arena-media-<account-id>  # integration: comic_media
BUCKET_REGION=us-east-1  # integration: comic_media
GEMINI_API_KEY=******
```

### 4. Deploy to preview

```text
$ aws amplifygen3 deploy --profile default --region us-east-1
Deploying to App "comic-arena"
→ Uploading files
✓ Files uploaded in 2.1s

DeploymentID v7guq00yk4 created in Environment preview!
  → Queued...
  → In progress...
  ✓ Built in 17s
  ✓ Deployed in 9.6s
  ✓ Deployment succeeded! (29s)

  Visit:    https://preview-c624--comic-arena.amplify.app
✓ https://preview-c624--comic-arena.amplify.app answers 200 after 1s
```

### 5. Live check against the deployed preview

A scripted match against the live URL (both rounds, publish, shareable page):

```text
GET / -> 200
GET /play -> 200
POST /api/duel/round r1 -> 200 in 12.7s   (rival move 0.9s, both Nano Banana 3 panels by 8.6s, Bedrock Critic by 11.2s)
POST /api/duel/round r2 -> 200 in 11.5s   (built on Canon Panel 1 from round 1)
POST /api/comic -> 200 {"url":"/comic/<match-id>"}
GET /comic/<match-id> -> 200
GET /api/media/panels/<match-id>/r1-a.jpg -> 200 (974 KB, served from S3)
```

### 6. Final preview deployment for Slice 1

After an independent code review (Codex), the round API was hardened and redeployed. The same live checks passed again, plus the new guards:

```text
$ aws amplifygen3 deploy --profile default --region us-east-1
DeploymentID 7ox3cwbvkx created in Environment preview!
  ✓ Deployment succeeded! (22s)
  Visit:    https://preview-c624--comic-arena.amplify.app
✓ https://preview-c624--comic-arena.amplify.app answers 200

POST /api/duel/round r1 -> 200 in 12.7s
POST /api/duel/round r2 -> 200 in 12.0s
POST /api/comic -> 200, GET /comic/<match-id> -> 200
malformed hand / bubble / sketch -> 400 before any model call
same round asked twice -> 200 in 0.2s with the stored result (no second render)
round after the comic is published -> 409
```

### 7. Playtest update: fill-in-the-blank cards, 2-step turn, blind Critic (2026-12-08)

Built from Alex's phone playtest, reviewed by Codex, then deployed to `preview` only:

```text
$ aws amplifygen3 deploy -e preview --profile default --region us-east-1
DeploymentID 1as6tlx9h8 created in Environment preview!
  ✓ Deployment succeeded! (20s)
  Visit:    https://preview-c624--comic-arena.amplify.app

POST /api/duel/round r1 -> 200, blindOrder "ab", degraded []
POST /api/duel/round r2 -> 200, blindOrder "ab", degraded [] (built on Canon Panel 1)
earlier run on the same build line: r1 blindOrder "ab", r2 blindOrder "ba"
POST /api/comic -> 200 in 1.7s, Critic last word written from the 2 canon panels only
Headless Chromium, full 2-round match, 1280x800 and 390x844: zero console errors;
  Step 1 shows all 3 cards, FREESTYLE and DRAW THIS without scrolling;
  Step 2 fits pad, tools, speech bubble and LOCK IN! in the screen (scrollHeight = innerHeight)
```

### 8. Narrator caption boxes and a tailored Round 2 (2026-12-08)

Every panel now carries a yellow narrator caption box, and Round 2 continues Canon Panel 1's own story instead of dealing a random Plot Twist card. The Critic writes both in the same single judging reply, so there is no extra model call. Reviewed by Codex (3 minor findings, all fixed), then deployed to `preview` only:

```text
$ aws amplifygen3 deploy -e preview --profile default --region us-east-1
DeploymentID h9q6d5p4tc created in Environment preview!
  ✓ Deployment succeeded! (23s)
✓ https://preview-c624--comic-arena.amplify.app answers 200

Scripted round against the live URL (Round 1 freestyle with no speech bubble):
POST /api/duel/round r1 -> 200 in 14.3s, blindOrder "ba", degraded []
  nextPrompt: "FIVE SECONDS LATER, the guard spots the bees, shouting _____"
  silent panel caption: "Grandma pushes a golden alpaca in a stroller through the museum."
POST /api/duel/round r2 with fake prompt fields in the body -> 200 in 12.7s
  twistCard equals the stored Round 1 nextPrompt (the fake text was ignored)
POST /api/comic -> 200, GET /comic/<id> -> 200 with both captions rendered
GET /comic/f457309a-381e-457a-ad33-1f78755d8753 (stored before captions) -> 200, fallback captions, no console errors

Headless Chromium, two full 2-round matches through the UI (1280x800 and 390x844):
  Round 1 blank-speech-bubble turn captioned from the drawing; Round 2 slam, Step 1 card and server
  prompt all show the same continuation; blind order seen as both "ab" and "ba"
  Step 1 and Step 2 fit 390x844 in both rounds (scrollHeight = innerHeight); Round 2 Step 1 fits 1280x800
  PLAY THE STRIP: narrator caption types first, then the speech bubble; DOWNLOAD PNG includes both captions
  zero console errors
```

### 9. Production deployment (2026-12-08)

Approved by Alex. `production` uses the same S3 bucket integration (`comic_media`), the same pinned Bedrock inference profile (`comic_ai`, `us.amazon.nova-2-lite-v1:0`) and its own `GEMINI_API_KEY` secret, all on the personal `default` profile in `us-east-1`:

```text
$ aws amplifygen3 integration connect --name comic_ai -e production --profile default
$ aws amplifygen3 integration connect --name comic_media -e production --profile default
$ printf %s "$GEMINI_API_KEY" | aws amplifygen3 var set GEMINI_API_KEY --secret -e production --profile default
✓ Set GEMINI_API_KEY in production environment
$ aws amplifygen3 var list --all -e production --profile default
BEDROCK_MODEL_ID, BEDROCK_REGION, BUCKET_NAME, BUCKET_REGION, GEMINI_API_KEY (values not shown)

$ aws amplifygen3 deploy -e production --profile default --region us-east-1
DeploymentID zfcnq3du57 created in Environment production!
  ✓ Deployment succeeded! (31s)
  Visit:    https://comic-arena.amplify.app
✓ https://comic-arena.amplify.app answers 200 after 1s

GET / -> 200, GET /play -> 200, GET /comic/f457309a-381e-457a-ad33-1f78755d8753 -> 200
POST /api/duel/round r1 -> 200 in 21.0s, degraded [] (narrator captions + nextPrompt returned)
POST /api/duel/round r2 -> 200 in 11.6s, degraded [], twistCard equals the stored Round 1 nextPrompt
POST /api/comic -> 200, GET /comic/<id> -> 200, panel image from S3 -> 200
Server log: models=gemini-nano-banana-3,gemini-nano-banana-3 for both rounds, degraded=none, lastWord=critic
Headless Chromium on production at 390x844: Step 1 fits (scrollHeight = innerHeight), zero console errors
```

### 10. Comedy Brain on Gemini 4, "Yes, And..." staging and the ✨ IDEA chip (2026-12-08)

Every joke the game writes (Rival move, Critic scores and roast, narrator captions, Round 2 lines, the strip's last word, and the new staging boost and IDEA suggestions) now comes from `lib/server/comedy.ts` under one anti-pun style guide. The Critic and last word run on `gemini-4-neon`; the boost, Rival and IDEA calls run on `gemini-4-hydrogen` for speed; every chain falls back to the pinned Bedrock model (`comic_ai`, unchanged). Three Codex reviews: 3 findings, then none, then 2 minor; all fixed.

The first preview smoke test showed the Amplify gateway cuts off a response that sends nothing for about 25 seconds (a sleep probe returned `504` at 25.2s for a 27s handler, and the handler still finished). Rounds with the Gemini Critic take 22-25 seconds, so the round answer now streams whitespace every 4 seconds before its JSON; the same probe with heartbeats returned `200` after 40 seconds.

```text
$ aws amplifygen3 deploy -e preview --profile default --region us-east-1
DeploymentID 67jk14f3o6 created in Environment preview!
  ✓ Deployment succeeded! (21s)
✓ https://preview-c624--comic-arena.amplify.app answers 200

Scripted match against preview (raccoon jetpack card, "A fog machine nobody can turn off", bubble "Nobody panic, I have a permit"):
POST /api/duel/idea x3 -> 200 in 3.3-4.6s, model gemini-4-hydrogen
  "Do we bill this to Parks or Aviation?"
POST /api/duel/idea with an unknown card id or free text as the card -> 400
POST /api/duel/round r1 -> 200 in 21.8s, degraded []
  models: playerBoost + rivalMove gemini-4-hydrogen, critic gemini-4-neon, both panels gemini-nano-banana-3
  timings: rivalMove 2.5s, playerBoost 3.5s, panels 9.2s, critic 21.4s
  captions: "THE PERMIT ONLY COVERED FOURTEEN MINUTES OF LIGHT MIST." / "THE FOURTH-FLOOR WASPS WERE STILL ON BACKORDER."
  Rival bubble: "Release the third-floor bees."
POST /api/duel/round r2 (freestyle sketch, bubble "fishy fingers") -> 200 in 23.8s, degraded []
POST /api/comic -> 200 in 9.8s, last word from gemini-4-neon:
  "The Mayor keeping a spare jetpack behind the podium suggests this is not the first raccoon to breach the chamber."

Headless Chromium at 390x844, Step 2: the IDEA chip sits inside the speech bubble field, page scrollHeight = innerHeight = 844,
  a tap fills the bubble in 33-69ms because the next idea is fetched ahead of time, zero console errors

$ aws amplifygen3 deploy -e production --profile default --region us-east-1
DeploymentID z9nm2tgslo created in Environment production!
  ✓ Deployment succeeded! (21s)
✓ https://comic-arena.amplify.app answers 200

GET / -> 200, GET /play -> 200, GET /comic/prod-81b01799-919c-4631-8 -> 200
POST /api/duel/idea x3 -> 200 in 2.7-3.1s, x-comedy-model gemini-4-hydrogen
  "It's a load-bearing folding table."
POST /api/duel/idea with an unknown card id -> 400
```
