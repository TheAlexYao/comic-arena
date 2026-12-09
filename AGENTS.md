<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Comic Arena project notes

- Checks before any deploy: `npx tsc --noEmit`, `npm run lint`, `npm run build`.
- AWS: always `--profile default --region us-east-1` (never the `beatlibrary` profile). Deploy `preview` first (`aws amplifygen3 deploy -e preview`), production only with Alex's approval.
- Backend: Amplify Gen 3 managed Postgres (`amplify.jsonc` `"backend": {}`). Schema changes are new files from `aws amplifygen3 local migration create --description "..."`; write the SQL before any deploy runs (a deploy applies whatever is in `migrations/`, an empty file included) and never edit an applied file. `20261209032840_comic_arena_multiplayer.sql` is an applied empty scaffold and must stay byte-for-byte.
- Every new table: `enable row level security`, explicit grants, policies. Room tables are server-only (no Data API grants + restrictive deny policy); server code reaches Postgres through `@aws-amplifygen3/db-js` (`lib/server/db.ts`).
- Without Docker: name a psql 16+ for cloud `db` commands (`AWS_AMPLIFY_PSQL_BIN=/opt/homebrew/bin/psql` or `--psql`). Dry-run a migration on preview with `aws amplifygen3 db query "begin; <sql> rollback;" --env preview`; audit with `aws amplifygen3 db lint --env <env>` and `aws amplifygen3 migration list --env <env>`.
- Local dev against the preview database works without Docker: put the deployment's plaintext `AMPLIFY_BACKEND_BRANCH_ARN`, `AMPLIFY_BACKEND_URL` and `AMPLIFY_DATABASE_HOST/PORT/NAME` (from `aws amplifygen3 deployment get --id <id> --env preview --output json`) into a gitignored `.env.development.local`, with `AWS_PROFILE=default`. Remove it when done so `next dev` does not keep writing to preview.
- AI Arena (`/watch`) spends only while a visible tab polls it: close every test tab (including headless dev-browser pages) when done, or battles keep starting (at most one per 90s, 150/day; `ARENA_COOLDOWN_SECONDS`, `ARENA_DAILY_MATCH_CAP`). Scripted arena tests must keep a cookie jar and call `/api/arena/state` before `advance` or `vote` (a viewer is the signed `ca_voter` cookie with a heartbeat in the last 15s).
- `VOTER_SECRET` (Amplify secret, both environments) signs the voter cookie; rotating it resets every viewer and upvote identity.
- Client IP: Amplify adds 3 proxy entries to `X-Forwarded-For`; `clientIp()` reads the 4th from the end (`AMPLIFY_TRUSTED_PROXY_HOPS` overrides). Never trust the first entry.
- `/watch` and `/play` are static pages that load client-only chunks: after a deploy, check layout with a cache-busted URL (`?fresh=<ts>`) or a fresh browser, or you may see the previous build's CSS.
- `aws amplifygen3 backend info` and other app-scoped commands infer the app from the working directory: run them from this repo (or pass `--app comic-arena`).
- Every mode plays one 4-panel round (`format: "strip4"`): the Showrunner script (`writePlayerStrip` / `writeRivalStrip`), `renderStrip` (1:1 2K) with a hard cutoff from `renderDeadline(started)`, `storeStrip` (2K original plus a `-t` 1024px JPEG preview through sharp) and `judgeStrips` on the previews. Older 2-panel rooms, arena matches and strips keep their `strip2` code paths; do not remove them while stored strips exist.
- Measured on the deployed app (2026-12-09, comedy on `gemini-4-argon`): script 8-12s, 2K strip 10-16s, Critic on two previews 8-12s, ✨ IDEA 4-9s, Quick Play showdown 35-41s. Under heavy parallel load an argon call can stall past 20s, so scripts, Critic, IDEA and forge send a `gemini-4-neon` spare after a few seconds (`hedgeMs` in `lib/server/comedy.ts`); keep the Showrunner cap (22s) small enough for a render plus one retry before `renderDeadline`. A strip costs two scripts plus two 2K renders plus one Critic call; a Party room renders one strip per player.
- 4-panel strips (`strip4`) never show a narrator caption anywhere; only legacy `strip2` strips keep the yellow `NarratorBox`.
- UI checks without AI spend: the `dev-browser` sandbox cannot run `page.route` or `addInitScript`. Use `playwright-core` from `~/.bun/install/global/node_modules/playwright-core` with `executablePath` set to the cached `chromium_headless_shell-1255` binary, and replay a stored round JSON through `page.route`.
