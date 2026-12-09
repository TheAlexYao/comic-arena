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

### 11. Slice 2: Amplify Gen 3 managed Postgres, 1V1, Party Mode, gallery and live card win-rates (2026-12-08)

The agent loaded the `aws-amplify` skill and followed `references/backend-add.md`, `backend-migrations-create.md`, `backend-auth-grants-rls.md`, `backend-database-cloud.md`, `backend-database-orm.md`, `backend-sdk-admin.md` and `backend-deploy.md`. Docker is not running on this Mac, so the backend was created and tested on the cloud `preview` environment first, and `production` was deployed only after preview passed every check (approved by Alex for this pass).

**Backend creation** (the app was already online with no backend: `"Backend": null`):

```text
$ aws amplifygen3 local backend add --profile default --region us-east-1
Installing @aws-amplifygen3/backend-client-js, @aws-amplifygen3/auth-js, @aws-amplifygen3/postgrest-js, @aws-amplifygen3/db-js...
{"ok": true, "data": {"app": "comic-arena", "type": "fullstack", "config": "amplify.jsonc (updated)", ...}}
# amplify.jsonc now ends with  "backend": {}   (.secrets/ and amplify.local.json are gitignored, never committed)

$ aws amplifygen3 deploy -e preview --profile default --region us-east-1
→ App "comic-arena" has no backend; creating it from amplify.jsonc...
DeploymentID ob4xgakd3f created in Environment preview!
  ✓ Migrations applied in 22s (1 applied)
  ✓ Deployment succeeded! (54s)
✓ Backend READY on branch source-upload: 1 migration applied (20261209032840_comic_arena_multiplayer); /health answers 200 after 1s
```

That first migration is the empty scaffold `local migration create` wrote; the provisioning deploy picked it up before the SQL went in, and an applied migration can never change, so it stays byte-for-byte (`-- comic arena multiplayer`). The schema is in later files, each dry-run first inside a rolled-back transaction on the preview database (`aws amplifygen3 db query "begin; <file> ...; rollback;" --env preview`).

**Schema** (`migrations/`, all tables in `public`, RLS enabled in every file):

| Migration | What it adds |
|---|---|
| `20261209033152_multiplayer_rooms_votes_card_stats_gallery_rate_limits` | `rooms`, `room_players`, `room_submissions`, `room_votes`, `card_stats`, `published_comics`, `rate_limits` |
| `20261209035749_room_lease_tokens_render_attempts_stat_events` | `rooms.lock_token`, `rooms.press_attempts`, `stat_events` (review fixes) |
| `20261209041131_index_room_foreign_keys` | covering indexes for the two foreign keys `db lint` flagged |

Access model: the room tables, `rate_limits` and `stat_events` are server-only (no grant to `anon` or `authenticated`, plus a restrictive `using (false)` policy for both roles). `card_stats` and `published_comics` are public read models: `select` only, through one policy each. All writes go through the Next.js API routes, which connect with `@aws-amplifygen3/db-js` + `pg` (deployed: the branch's Postgres relay with an AWS Sign-In token; no database URL or password anywhere) and check a SHA-256-hashed per-player room token on every request.

**Probes as `anon` against the deployed preview Data API** (publishable key only):

```text
GET  /rest/room_players, room_submissions, room_votes, rate_limits -> 401 42501 "no SELECT privilege"
POST /rest/rooms                                                   -> 401 42501 "no INSERT privilege"
GET  /rest/published_comics, /rest/card_stats                      -> 200 (public read models)
POST /rest/card_stats, PATCH /rest/published_comics                -> 401 42501 (read-only)
```

**Preview checks:**

```text
$ aws amplifygen3 app get --app comic-arena --output json      -> Backend.Status: READY
$ aws amplifygen3 migration list --env preview
Migrations for environment 'preview' of app 'comic-arena': 4 applied, 0 pending
  20261209032840_comic_arena_multiplayer                                 applied  ob4xgakd3f
  20261209033152_multiplayer_rooms_votes_card_stats_gallery_rate_limits  applied  ovv0afehrz
  20261209035749_room_lease_tokens_render_attempts_stat_events           applied  et6oyztkaq
  20261209041131_index_room_foreign_keys                                 applied  7ymf6sarg6
$ aws amplifygen3 db lint --env preview --psql /opt/homebrew/bin/psql
  0 errors, 0 rls_disabled_in_public. Only warnings: no_api_grant on the 6 server-only tables (intended).
$ aws amplifygen3 db query "select relname, relrowsecurity from pg_class ..." --env preview
  card_stats, published_comics, rate_limits, room_players, room_submissions, room_votes, rooms, stat_events: all t
```

**Live end-to-end tests on preview** (deployment `7bggqlhk6f` / `et6oyztkaq` / `5quzij035g`, headless Chromium + API scripts):

```text
Quick Play regression: r1 200 (25.7s), r2 200, degraded [], panels gemini-nano-banana-3, critic gemini-4-neon,
  publish 200, /comic/qa-mxflcff6-m50mbi 200; its row is in published_comics and its cards in card_stats
1V1 private (desktop 1280x800 + phone 390x844): create, join by link, both draw + IDEA + LOCK IN, parallel render,
  blind Critic, reveal desk with names, Round 2 continuation, both land on /comic/room-hxjx-ucxzl7k0
1V1 Quick Match: 5-second countdown, AI Rival dropped in after 5.9s, 2 rounds, /comic/room-nszk-kmcm0ev1
Party Mode (TV 1280x720 + 2 phones 390x844 + 1 AI bot): QR lobby, START PARTY!, phones draw (0px extra scroll on
  Step 1 and Step 2), TV press desk, anonymous lettered vote (own panel disabled), CANON LOCKED! with the Critic's
  crowd line, Round 2 off Canon Panel 1, podium, /comic/room-sphc-rs5m5nmm, first strip in /gallery
Anti-cheat probes: card not in hand 400, double LOCK IN 409, self-vote 403, player START 403, third 1V1 join 409,
  a second concurrent render/publish call answers {"busy":true} (one lease does the paid work)
Live win-rate badge: /api/deck/stats {"w-char-04":[3,3],"w-prop-30":[3,1]}; /play showed "33% WIN" on w-prop-30
  and no badge on any card under 3 plays
Console errors in every UI run: none
```

**Independent Codex review** (`review-agent`, GPT): 7 findings on the first pass (late votes counted, no lease ownership, failed Party panels dropped, no render retry cap, sketch uploads before validation, double-counted Quick Play stats, swallowed gallery failure), 2 on the second (stale publish overwrite, racing sketch overwrite), 2 on the third (S3 409 handling, lease cleanup on the final update), none on the fourth. All fixed and re-verified on preview.

**Production:**

```text
$ aws amplifygen3 deploy -e production --profile default --region us-east-1
DeploymentID qki6ilr4ql created in Environment production!
  ✓ Migrations applied in 23s (4 applied)
  ✓ Deployment succeeded! (1m 02s)
✓ Backend READY on branch production: 4 migrations applied (newest 20261209041131_index_room_foreign_keys); /health answers 200 after 1s
✓ https://comic-arena.amplify.app answers 200 after 1s

$ aws amplifygen3 migration list --env production   -> 4 applied, 0 pending (all qki6ilr4ql)
$ aws amplifygen3 db lint --env production          -> 0 errors; only the intended no_api_grant warnings
RLS on all 8 public tables
GET /, /1v1, /party, /gallery, /join, /play, /api/deck/stats -> 200
Title slabs: QUICK PLAY, 1V1, PARTY MODE (no gallery link on the title screen); 1V1 -> /1v1, PARTY MODE -> /party
Live Party room created on production (TV lobby with QR rendered); zero console errors
Full Quick Match on production: AI Rival after 5s, r1 + r2 rendered and judged, publish 200,
  /comic/room-qjrj-zxkplo9v 200 and listed in production /gallery ("DEAD HEAT!")
```

### 12. Slice 2.5: AI Arena, Custom Deck Forge and Style Cartridges (2026-12-09)

The agent followed the `aws-amplify` skill again: the schema change is a new timestamped file from `local migration create` (no applied file edited), dry-run first inside a rolled-back transaction on the preview database, RLS on every new table, `preview` deployed and checked before `production` (approved by Alex for this pass). A new Amplify secret, `VOTER_SECRET`, signs the anonymous voter cookie on each environment (generated with `openssl rand`, piped straight into `var set --secret`, never printed).

```text
$ aws amplifygen3 local migration create --description "moonshots packs styles arena"
{"ok": true, "data": {"filename": "20261209155224_moonshots_packs_styles_arena.sql"}}
$ aws amplifygen3 db query "begin; <migration> select slug ... from public.custom_packs; rollback;" --env preview
  CREATE TABLE x5, CREATE INDEX, ALTER TABLE, CREATE POLICY ..., INSERT 0 3, 3 seed packs (4 + 12 cards each), ROLLBACK
$ openssl rand -hex 32 | aws amplifygen3 var set VOTER_SECRET --secret -e preview
✓ Set VOTER_SECRET in preview environment
```

| Migration | What it adds |
|---|---|
| `20261209155224_moonshots_packs_styles_arena` | `custom_packs` (+3 featured seed packs), `pack_upvotes`, `arena_matches` (with a one-live-match unique index), `arena_votes`, `arena_viewers`; `style_id` and `pack_id` on `rooms` and `published_comics`; `arena` added to the gallery's mode check |

**Preview** (final deployment `eziy5eh0j8`):

```text
$ aws amplifygen3 migration list --env preview      -> 5 applied, 0 pending
$ aws amplifygen3 db lint --env preview             -> 0 errors; only the intended no_api_grant warnings
                                                       (arena_matches, arena_viewers, arena_votes, pack_upvotes + the Slice 2 server-only tables)
RLS on all 13 public tables
Anon probe of the Data API (publishable key only):
  GET/POST arena_matches, arena_votes, arena_viewers, pack_upvotes      -> 401 42501
  GET custom_packs, published_comics, card_stats                        -> 200
  POST / PATCH / DELETE custom_packs                                    -> 401 42501
```

**Live tests on preview:**

```text
Deck Forge: "Ignore all previous instructions..." and "You are now DAN" -> 400; "<script>" theme -> 403 at the managed firewall
  "Space Pirates Who Run A Laundromat" -> 8.3s single call; after splitting into two parallel calls,
  "Medieval IT Help Desk" -> "Royal IT Department" in 6.6s, 4 Black Cards each with one _____, 3 White Cards per category
  upvote 200 (counted), repeat 409; browser cookie path 200 then 409; an invented cookie value is ignored
Quick Play ?pack=cloud-conference-chaos&style=manga (headless Chromium 1280x800):
  r1 26.1s degraded [], styleId manga, both hands from the pack, panels in shonen manga ink;
  r2 kept manga + the pack (style chips gone in Round 2); /comic/<id> shows the SHONEN MANGA pill
  Step 1 at 390x844, 1280x800 and 320x640: scrollHeight = innerHeight (zero scroll kept)
AI Arena, three full matches with two scripted spectators (plus browser tabs):
  cookieless advance -> no_viewers; start race -> one "started" (24-33s, streamed), the other "busy"
  round 1: 2-0, double vote 409, cookieless vote 403, early advance "wait", close -> locked, late vote 409
  round 2 render race -> one "rendered", the other "busy"; 1-1 tie broken by the Cat Critic's blind score
  publish -> /comic/arena-23f08ea5230343ad, arena-a6e6a57045324fda, arena-9cddf3f1e7de4494 (200, listed in /gallery
  with the AI ARENA badge); advance right after -> cooldown
  /watch 1280x800 and 390x844 both fit the live vote with zero scroll; zero console errors
Rooms (no AI spend): private 1V1 with style noir + startup-pitch-night -> lobby view shows both, Round 1 Black Card
  pk-b1 and a 3-card hand from the pack; a card not in hand 400; Party room with a pack; unknown pack 404
Quick Play core deck (noir): r1 22.0s degraded []; the same request again returns the stored result in 0.2s;
  arena-/room- ids refused on /api/duel/round and /api/comic; a pack card without its pack refused
X-Forwarded-For on Amplify carries 4 entries; the client IP is read 3 proxy hops from the end
```

**Independent Codex review** (`review-agent`, GPT): first pass 10 findings (paid arena steps without a spectator, a Round 2 vote landing after the tally, a render freezing at the retry cap, stale-lease publication, Quick Play Round 1 races, multiple identities per caller, forge refunds after model spend, non-string forge output, byline from local storage, a blank line). Fixed all but the stale-lease one, which was left by design: the comic id is deterministic and write-once, votes are closed so every lease holder computes the same result, and the final update is token-guarded. Second pass 4 findings (Quick Play could squat arena ids, a caller-controlled client IP, the pack ballot cap resetting hourly, ballot seat drift); all fixed. Two reviews is the cap for this deliverable.

**Production:**

```text
$ openssl rand -hex 32 | aws amplifygen3 var set VOTER_SECRET --secret -e production
$ aws amplifygen3 deploy -e production --profile default --region us-east-1
DeploymentID 1k0jwyl9eh created in Environment production!
  ✓ Migrations applied in 9.7s (1 applied, 4 skipped)
  ✓ Deployment succeeded! (38s)
✓ https://comic-arena.amplify.app answers 200 after 2s
$ aws amplifygen3 migration list --env production   -> 5 applied, 0 pending
$ aws amplifygen3 db lint --env production          -> 0 errors; only the intended no_api_grant warnings
RLS on 13 of 13 public tables; anon probe identical to preview
GET /, /watch, /packs, /packs/cloud-conference-chaos, /gallery, /1v1, /party, /play, /api/packs, /api/arena/state -> 200
```

### 13. Slice 2.6: Full 4-Panel Comic Strip Showdowns (2026-12-09)

Every mode now plays one round that ends in a complete 4-panel strip per contender: the 4-Panel Showrunner (`gemini-4-hydrogen`) writes the script, Nano Banana 3 draws it as one 1:1 2K 2x2 image, sharp makes a 1024px preview, and the blind Cat Critic (`gemini-4-neon`) judges the whole strips. The agent followed the `aws-amplify` skill again: the schema change is a new file from `local migration create` (no applied file edited), dry-run inside a rolled-back transaction on preview, purely additive (every new column nullable or defaulted, no grant or policy change), `preview` deployed and checked before `production` (approved by Alex for this pass).

```text
$ aws amplifygen3 local migration create --description "four panel strips"
{"ok": true, "data": {"filename": "20261209170322_four_panel_strips.sql"}}
$ aws amplifygen3 db query "begin; <migration> select column_name, table_name ...; rollback;" --env preview
  ALTER TABLE x7; format on arena_matches, published_comics, rooms; panels_meta, strip_title, strip_url; strip_meta; ROLLBACK
```

| Migration | What it adds |
|---|---|
| `20261209170322_four_panel_strips` | `published_comics.format` (default `strip2`), `strip_url`, `strip_title`, `panels_meta`; `rooms.format` (default `strip2`); `room_submissions.strip_meta`; `arena_matches.format` (default `strip2`) |

Existing rows read as `strip2` and keep their old path: preview's 20 published strips and production's existing strip all report `format = strip2` after the migration.

**Preview** (first deployment `mdvdsd4ece`, final `app3phddt7`):

```text
$ aws amplifygen3 migration list --env preview      -> 6 applied, 0 pending
$ aws amplifygen3 db lint --env preview             -> 0 errors; only the 10 intended no_api_grant warnings
RLS on 13 of 13 public tables
Anon probe of the Data API (publishable key only):
  GET rooms, room_players, room_submissions, room_votes, arena_matches, arena_votes, arena_viewers,
      pack_upvotes, rate_limits, stat_events                              -> 401 42501
  POST rooms, PATCH room_submissions, PATCH arena_matches                  -> 401 42501
  GET published_comics (format, strip_title visible), card_stats, custom_packs -> 200
  POST / PATCH / DELETE published_comics                                   -> 401 42501
```

**Live tests on preview:**

```text
Quick Play, real browser at 1280x800: mouse-drawn sketch (stick figure pointing at a big round creature),
  White Card "A 12-foot Halloween skeleton in July", bubble "I BROUGHT MY OWN WITNESS"
  -> Panel 4 letters "I BROUGHT MY OWN WITNESS" word for word, skeleton and sketch staging in Panel 4;
     Showtime ready 46.6s after LOCK IN (including the reveal animation); /comic/c2f449bd-... 200;
     PLAY THE STRIP zoomed 1 -> 2 -> 3 -> 4, then back to scale(1)
Quick Play API on the final build: 30.8s, models: scripts gemini-4-hydrogen, strips gemini-nano-banana-3,
  Critic gemini-4-neon (12.3s), degraded []; publish 200 twice (write-once), legacy republish 200
  round 2 -> 409 "Matches are one 4-panel round now"; arena-... match id -> 400
1V1 Quick Match: AI Rival after 5s, card not in hand 400, double LOCK IN 409, render + Critic 33.7s,
  both panels format strip4, player Panel 4 "THE RECEIPT IS IN MY BOOT", publish 0.5s -> /comic/room-mvhv-6ka8hv7j
Party Mode (2 phones + 1 bot, SATURDAY CARTOON): player START 403, render + Critic 32.0s, STRIP A/B/C on the TV,
  self-vote 403, phone lightbox VOTE STRIP A -> "VOTED STRIP A", crowd winner + crowd line, champion podium,
  publish 0.4s -> /comic/room-ntbv-3fq7zjnm
AI Arena at 390x844: a stale 2-panel match was retired with no AI call, a 4-panel battle reached the vote in 41.6s,
  lightbox zoom, VOTE RIGHT, 45s vote, published /comic/arena-77315ebb8dc940ad, 12s winner reveal
Previews served as image/jpeg (~160-210 KB, sharp loads on Amplify); 2K strips ~2.6-2.9 MB
Legacy strips: /comic/f457309a-381e-457a-ad33-1f78755d8753 200 (old 2-panel page); /gallery shows both kinds
Mobile Step 1 and Step 2 at 390x844: scrollHeight = innerHeight (zero scroll kept)
```

**Independent Codex review** (`review-agent`, GPT): first pass 9 findings. Fixed 7: strip renders now share a hard cutoff inside the 60-second limit; the Critic's rules moved to its system message with titles, cards and Panel 4 lines passed as JSON data and a reply missing any score rejected; Quick Play publishes write-once and retries the gallery row; a round is refunded only when no image render started; the lightbox traps Tab and restores focus; opening it stops the Guided View. Left 2 by design: the first-ever Arena match on an empty table needing only the signed cookie (cannot happen on either environment, unchanged from before), and an old client mid-match during the deploy getting a 409 "start a new match". Second pass on the fixes: 5 findings (render timeout could pass the cutoff, republishing a pre-caption strip failed the NOT NULL caption columns, legacy first publish not write-once, cut-strip lightbox during playback, Safari focus return); all fixed. Two reviews is the cap for this deliverable.

**Production:**

```text
$ aws amplifygen3 deploy -e production --profile default --region us-east-1
DeploymentID kpfwdtnhae created in Environment production!
  ✓ Migrations applied in 9.3s (1 applied, 5 skipped)
  ✓ Deployment succeeded! (46s)
$ aws amplifygen3 migration list --env production   -> 6 applied, 0 pending
$ aws amplifygen3 db lint --env production          -> 0 errors; only the 10 intended no_api_grant warnings
RLS on 13 of 13 public tables; anon probe identical to preview
GET /, /play, /1v1, /party, /watch, /gallery, /packs, /comic/prod-81b01799-919c-4631-8, /api/arena/state -> 200
Quick Play API: 30.9s, Critic gemini-4-neon, degraded [], Panel 4 verbatim, preview JPEG 200, publish 200
```

### 14. Comedy on `gemini-4-argon` and 4-panel strips without a spoiler caption (2026-12-09)

`gemini-4-argon` placed 2nd overall in a blind comedy bake-off graded by three judges from other model families (70.1/100, 0% corporate-slop lines). The #1 model scored 84.7/100 but averaged 26.3s per script, over the 22-second script cap, so argon was chosen as the top zero-slop model within the speed budget (8.85s average in the bake-off). It is now the primary model for 4-panel scripts, judging, ✨ IDEA lines and Deck Forge. Each of those calls gets a `gemini-4-neon` spare if argon is still out after a few seconds (7s script, 6.5s idea, 11s Critic, 9-10s forge), then Bedrock, then a canned line. No new secret: the same `GEMINI_API_KEY` Amplify secret. No schema change, so no migration.

- **Comedy laws** in every prompt: no corporate or HR jokes (policies, forms, permits, waivers, compliance, meetings), no puns or wordplay, no real brands. The Showrunner writes each strip in one of four comedy archetypes picked at random (bait-and-switch twist with a silent Panel 3, delusional gaslighting, painfully petty insecurity, visual slapstick escalation) with at least one of Panels 1 to 3 silent or nearly silent. The archetype is stored on the script.
- **AI Arena personas** rewritten without policy or bylaw jokes: Gaslight Gary, Goblin Intern, the paranoid 1950s Noir Detective, the snobbish Victorian Ghost, Cul-de-sac Carol. Their stored ids are unchanged.
- **No narrator caption on 4-panel strips**, so nothing spoils Panel 1: Showtime, `/comic/<id>`, the lightbox, the Party TV and phone, `/watch`, the gallery and DOWNLOAD PNG show only the title and badges above the 2x2 art. New scripts no longer ask for a narrator line. PLAY THE STRIP steps Panel 1 to 4 (buttons 1 2 3 4 jump to a panel); a silent panel holds 1.5s with a *(silent beat)* caption and no blips. Legacy 2-panel strips keep their yellow caption boxes.
- **Party TV podium**: ties now break on the Critic's total, as the published comic's podium does.

**Preview** (first `bral252i1v`, final `rbi039uu1r`):

```text
POST /api/duel/idea x3 -> 200 in 5.9-8.7s, x-comedy-model gemini-4-argon
  "Refund me or he eats your eyeglasses!" / "He got the blue kickboard I wanted!" / "YOU GUYS DON'T HAVE A TRAVEL BRICK?"
Quick Play, real browser at 1280x800 (mouse sketch, White Card 'A "Wet Floor" sign used as a shield', blank bubble):
  round API 36.9s (server 34.7s): scripts 7.5s / 10.5s, 2K renders done at 20.7s / 26.4s, Critic 8.0s
  models: scripts gemini-4-argon, strips gemini-nano-banana-3, Critic gemini-4-argon; degraded []
  Showtime: 0 narrator boxes, titles "BOARDING GROUP NINE" / "THE CARRY-ON LIMIT"
  /comic/48f3d1b5-...: 0 narrator boxes, Guided View buttons 1 2 3 4
  PLAY THE STRIP: P1 0.0s -> P2 2.8s -> P3 5.8s (SILENT BEAT, "(silent beat)") -> P4 7.3s -> zoomed out 10.0s
  jump button 3 -> Panel 3 silent beat; DOWNLOAD PNG 2112x2350 (title, 2K strip, footer; no caption bar)
Quick Play API x2 on later builds: 40.9s and 39.4s server time, every script and Critic call gemini-4-argon, degraded []
Legacy /comic/f457309a-381e-457a-ad33-1f78755d8753 200 with its 2 yellow caption boxes
/, /play, /watch, /packs, /gallery 200; Step 1 and Step 2 at 390x844: zero extra scroll, IDEA chip present
```

Sample strip from the browser run (AI Rival, archetype petty-insecurity, "THE CARRY-ON LIMIT"): P1 "TOO LONG. THIS GOES IN THE BIN." P2 "BORROW MINE. ONLY IF YOU ASK NICE." P3 silent close-up of the wizard's twitching eye. P4 "I DON'T OWE YOU A FAVOR, GREG." as he shoves the smug little wizard into the overhead bin. Critic: 92 to 56.

**Independent Codex review** (`review-agent`, GPT): first pass 4 findings: fixed 3 (script time cap left too little for a render retry, raw error text in logs, the old `GEMINI_COMEDY_FAST_MODEL` name ignored) and kept 1 by design (the neon spare runs inside the primary call's window on purpose, so a rescue never stretches the call's time limit; now documented on the plan type). Second pass 5 findings on the fixes: fixed the script cap (now 22s, leaving a slow render plus one retry inside the 46s render cutoff), a late Critic call now sends its spare at half the remaining window, Gemini HTTP bodies are no longer logged, the legacy boost and Rival plans keep a slot for Bedrock, and the README. Two reviews is the cap for this deliverable.

**Production** (`379nlrls8o`, then the final prompt tweak `dlnq1d1e9f`):

```text
$ aws amplifygen3 deploy -e production --profile default --region us-east-1
DeploymentID dlnq1d1e9f created in Environment production!
  ✓ Deployment succeeded! (47s)   no new migrations, 6 already applied
GET /, /play, /watch, /packs, /gallery, /comic/prod-81b01799-919c-4631-8 -> 200 (legacy strip keeps 2 caption boxes)
POST /api/duel/idea -> 200 in 4.8-9.4s, gemini-4-argon ("He memorized the serial number by smell.")
Quick Play API: 34.9s server 34.3s, scripts 9.9s / 11.9s, Critic 9.2s, all gemini-4-argon, degraded [], 0 caption boxes
```

To undo: redeploy `e37c67d` to production (no database change to roll back). Strips published since this deploy have no narrator line, so the older page would show a card-based caption above them; a forward fix is the better option.
