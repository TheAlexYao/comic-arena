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
