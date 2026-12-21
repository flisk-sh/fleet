# AGENTS.md

Fleet is a Cloudflare Worker (`src/index.js`) with the shared D1 database `flisk-inference` (fleet tables are prefixed `fleet_`). It stores users' provider keys encrypted and runs commands on their pods, so a wrong change is costly.

## Check before you push

- `bun test` after `bun install --frozen-lockfile --ignore-scripts` (one dependency: `jose`, for service tokens).
- `bunx wrangler@4 deploy --dry-run --outdir dist-worker` bundles the Worker without deploying. CI runs both.

## Never run without asking the user

- Changing or rotating `PROVIDER_KEYS_SECRET` (`wrangler secret put PROVIDER_KEYS_SECRET`): every stored provider key becomes unreadable and every user has to reconnect. See the comment in `wrangler.toml`.
- `wrangler d1 execute flisk-inference --remote`: it changes the live schema and data. Edit `schema.sql` (new tables and indexes) or add a file in `migrations/` (new columns); the deploy after the merge applies it.
- `wrangler deploy` by hand and any other `wrangler secret` command. Merging to `main` deploys by itself (`.github/workflows/deploy.yml`), so a merge is a release.

`.claude/settings.json` makes Claude Code ask before these.

## Other rules

- Never write a provider key, a provider token or a fleet key to the database, a log or a test fixture. Only SHA-256 hashes of fleet keys are stored.
- A change to the tools in `src/mcp.js` needs its annotations (`readOnlyHint`, `destructiveHint`, `openWorldHint`) kept right.
