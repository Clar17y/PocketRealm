# Deployment Reference

PocketRealm is deployed as a split stack: the Next.js web app on Vercel and the Express API on Render, backed by Neon Postgres and Upstash/Render Redis.

## Services

### Frontend (Vercel)
- Auto-deploys from `main` branch
- Build: `npm run build:web`
- Output: `.next` (Next.js 16, webpack)
- Required env: see [Environment Variables](#environment-variables)

### Backend (Render)
- Web Service, Node 20 environment
- Build: `npm install --include=dev && npm run build:api && npx -w packages/database prisma migrate deploy`. The last part applies new migrations.
- Start: `npm run start:api`. The script sets `--max-semi-space-size` (in `apps/api/package.json`), because on a server with 512 MB Node allows only 1 MB per semi-space and has to clear its short-lived data all the time. With 16 MB, this data takes up to 48 MB in each thread.
- Health check path: `/health/live` (see [Health Check Endpoints](#health-check-endpoints))
- Background timers: none fixed-cadence. Boss and expedition rounds resolve via an in-process `setTimeout` registry keyed by `nextRoundAt`, rehydrated from DB on boot. Run exactly one API worker while `ROUND_TIMER_WORKER_MODE=single`. Other maintenance work is activity-triggered or lazy-on-touch. See `docs/superpowers/specs/2026-04-11-event-driven-scheduling-design.md`.
- Rate limits count visitors by the second address from the end of `X-Forwarded-For` (`trust proxy` in `apps/api/src/app.ts`), because Render puts two proxies in front of a paid service. Its free plan has three.
- Metrics logger (60 s, in-memory only; does not touch Postgres)

### Other Backends (Render)
- `rattle.pocketrealm.gg` and `blood.pocketrealm.gg` show the same Vercel deployment, but talk to a server with the same API written in Rattle or Blood. `apps/web/src/lib/backends.ts` maps these hostnames to their API. Every other hostname uses `NEXT_PUBLIC_API_URL`.
- `render.yaml` describes both services. They share Postgres, Redis, the keys for sessions, mail, push and Stripe, and the webhook for support tickets with the API above, and copy these secrets from its service. After a change there, sync the Blueprint again.
- Unlike the API they don't deploy on a commit. Start a deploy at Render when a new version should go live.
- The server where something happens sends the push messages for it, so all of them need the same `VAPID_*` keys.
- Players can buy Champion days on each website. Its server opens Stripe's page and credits the purchase when the player comes back. Stripe itself reports every purchase only to the API, whose webhook credits it too, for players who don't come back. Whichever comes second changes nothing. So only the API has `STRIPE_WEBHOOK_SECRET`. The others answer signed calls of their webhook route with 503, and warn when they start that players who don't come back are not credited. That isn't true here, because the API credits them.
- The Discord bot is only set up for the API. If another server gets the bot's routes too, it needs the same key for signing link codes.
- Each server has its own timers for boss and raid rounds. A guarded update in Postgres, for bosses also a lock in Redis, lets only one of them play a round. [One world, several servers](https://github.com/Clar17y/PocketRealm-Rattle/blob/main/realm/online/SHARED.md) has these rules and the known gaps.
- One login counts on all three websites. `apps/web/src/lib/session.ts` keeps it in a cookie for `pocketrealm.gg`, so every backend has to accept the tokens of the others, which takes the same `JWT_SECRET`. With another one, players would have to log in again after every switch to or from that website. Every subdomain can read this cookie, so never give one to somebody else's service.
- To add a backend: a service in `render.yaml` with its own `CORS_ORIGINS` and `APP_URL`, an entry in `backends.ts`, its hostname in the `noindex` rule of `next.config.mjs`, the domain in Vercel, and DNS records for the website and the API.

### Discord Bot Worker (Render)
- Background Worker, Node 20 environment
- Build: `npm install && npm run build:discord-bot`
- Start: `npm run start:discord-bot`
- Discord Developer Portal privileged intents: enable Server Members Intent and Message Content Intent.
- Install with the `bot` and `applications.commands` scopes. Bot permissions: View Channels, Send Messages, Read Message History, Manage Channels, Manage Roles, Create Public Threads, Create Private Threads, Manage Threads, Send Messages in Threads, and Manage Server for AutoMod setup.
- Do not grant Kick Members or Ban Members.

### Database (Neon Postgres)
- Managed Postgres with daily automated backups — see [Backup Verification & Restore](#backup-verification--restore)
- Migrations: `npm run db:migrate` (dev) / `npm run db:migrate:deploy` (prod/CI)
- Connection pooling: see [Database Connection Pool](#database-connection-pool)

### Cache (Redis)
- Used for rate limiting, equipment stats cache, guild modifier cache, drop table cache, active player tracking, and Socket.IO fan-out
- After a change of zones, monsters, items, loot or recipes in the database, nothing has to be flushed: see [numbers that change without a deploy](game-constants.md#numbers-that-change-without-a-deploy). Only the equipment stats of a player can stay old for up to ten minutes. A [restored database](#restoring-from-backup) needs one statement

---

## Runtime Topology

Production currently supports horizontal socket fan-out through the Socket.IO Redis adapter, but round ownership is intentionally single-worker. Keep the Render API service at one process/instance and set `ROUND_TIMER_WORKER_MODE=single` until a distributed timer lease is implemented.

What scales today:
- Multiple browser clients connected to one API instance.
- Socket.IO room fan-out through Redis when a second API instance is introduced for non-timer traffic.
- Stateless request handlers that rely on Postgres/Redis for shared state.

What must remain single-owner today:
- Boss encounter and guild expedition round timers. The registry is in-process and rehydrates `nextRoundAt` rows on boot.
- Any deployment shape that runs more than one API process without a timer lease risks duplicate round resolution. Use one Render instance/worker for the API until that lease exists. The [other backends](#other-backends-render) may run beside it, one process of each.
- The queue in which the actions of one account wait for each other. It is in-process too, see [Simultaneous Requests](./design-decisions.md#simultaneous-requests).

## Environment Variables

All variables are required in production unless marked optional. Set them in Render (API and Discord bot worker) and Vercel (web) dashboards. Never commit secrets to git - `.env.local` is gitignored for local dev.

### API (Render)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | yes | — | Neon Postgres connection string, **must include pool params** — see [Database Connection Pool](#database-connection-pool) |
| `REDIS_URL` | yes | — | Redis connection string (e.g. `rediss://default:pass@host:6379`) |
| `JWT_SECRET` | yes | — | HMAC secret for JWT signing. 32+ random bytes. Rotate requires invalidating all sessions. |
| `NODE_ENV` | yes | — | `production` on Render, `development` locally, `test` in vitest |
| `PORT` | no | `4000` | HTTP listen port. Render sets this automatically. |
| `CORS_ORIGINS` | yes | `http://localhost:3002,http://127.0.0.1:3002` | Comma-separated allowed web origins. Production: the Vercel domain. |
| `LOG_LEVEL` | no | `info` (prod), `debug` (dev/test) | pino log level — see [Logging](#logging) |
| `APP_VERSION` | no | (root `package.json#version`) | Override for the Sentry release tag and API startup log. If unset, the API reads root `package.json#version` at runtime — see [Release Versioning](#release-versioning) |
| `ROUND_TIMER_WORKER_MODE` | no | `single` | Timer ownership mode. Only `single` is supported today; keep one API worker/instance until distributed leases exist. |
| `SENTRY_DSN` | yes (prod), no (dev) | — | Server-side Sentry project DSN. Leave unset to disable Sentry. See [Sentry Error Tracking](#sentry-error-tracking). |
| `SENTRY_ENVIRONMENT` | no | `NODE_ENV` | Overrides `NODE_ENV` for the Sentry environment tag (`production` / `staging`). |
| `SENTRY_AUTH_TOKEN` | yes (web build-time) | — | Sentry CLI token used by `next build` to upload web source maps. Not read by the API. |
| `DISCORD_INTERNAL_API_KEY` | yes | - | Shared internal auth key for Discord bot API requests and link-code signing. Must match the bot worker value. Use 32+ random bytes. |
| `DISCORD_SUPPORT_TRIAGE_WEBHOOK_URL` | no | - | Optional Discord incoming webhook fallback for private support triage notifications. Leave unset to disable webhook mirroring. |
| `VAPID_PUBLIC_KEY` | yes | — | Web Push VAPID public key |
| `VAPID_PRIVATE_KEY` | yes | — | Web Push VAPID private key |
| `VAPID_SUBJECT` | yes | — | `mailto:` contact for Web Push |
| `RESEND_API_KEY` | yes | — | Transactional email sender (password resets, verification) |
| `EMAIL_FROM` | yes | `noreply@pocketrealm.gg` | Verified sender address for Resend. The emails add the name `PocketRealm` unless it already has one. |
| `APP_URL` | yes | `http://localhost:3002` | Address of the website, without a slash at the end. Links, pictures and fonts in emails use it, and so do the payment pages. |
| `STRIPE_SECRET_KEY` | yes (prod), no (dev) | — | Stripe API key for buying Champion days. Without it the button answers `Stripe is not configured`. |
| `STRIPE_WEBHOOK_SECRET` | yes (prod), no (dev) | — | Signing secret of the webhook at Stripe that calls `/api/v1/premium/webhook/stripe` for `checkout.session.completed` and `checkout.session.async_payment_succeeded`. |

### Discord Bot Worker (Render)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | yes | - | Neon Postgres connection string used by Prisma. Use the same production database as the API. |
| `REDIS_URL` | yes | `redis://localhost:6379` | Redis connection string for bot runtime coordination. |
| `NODE_ENV` | yes | - | `production` on Render, `development` locally, `test` in vitest. |
| `LOG_LEVEL` | no | `info` (prod), `debug` (dev/test) | pino log level. |
| `DISCORD_BOT_TOKEN` | yes | - | Discord bot token from the Developer Portal. |
| `DISCORD_CLIENT_ID` | yes | - | Discord application client ID. |
| `DISCORD_GUILD_ID` | yes | - | Discord server ID used for guild command registration and runtime checks. |
| `POCKETREALM_API_BASE_URL` | yes | - | Public Render API base URL used by bot API calls. |
| `POCKETREALM_WEB_BASE_URL` | yes | - | Public web base URL used for player-facing links. |
| `DISCORD_INTERNAL_API_KEY` | yes | - | Shared internal auth key. Must match the API value. Use 32+ random bytes. |
| `DISCORD_BOT_HEALTH_CHANNEL_ID` | yes | - | Channel where the worker posts startup and health messages. |
| `DISCORD_ANNOUNCEMENT_CHANNEL_ID` | yes | - | Configured channel where `/announcement` posts. |
| `DISCORD_WELCOME_CHANNEL_ID` | no | - | Public welcome channel where the worker posts lightweight member welcomes. |
| `DISCORD_SUPPORT_TRIAGE_CHANNEL_ID` | yes | - | Private staff channel where support triage cards are posted. |
| `DISCORD_SUPPORT_CATEGORY_ID` | yes | - | Discord category where support threads are created. |
| `DISCORD_DUELS_CHANNEL_ID` | yes | - | Channel where `/duel` is allowed. Include this channel in XP ignore checks. |
| `DISCORD_PLAYER_ROLE_ID` | yes | - | Base player role managed by the bot. |
| `DISCORD_VERIFIED_ROLE_ID` | yes | - | Role assigned when a Discord user links a PocketRealm account. |
| `DISCORD_SUPPORT_STAFF_ROLE_IDS` | no | empty | Comma-separated staff role IDs allowed to use staff support actions. |
| `DISCORD_XP_IGNORED_CHANNEL_IDS` | no | empty | Comma-separated channel IDs excluded from Discord chat XP. Include `#duels`. |
| `DISCORD_XP_ELIGIBLE_CHANNEL_IDS` | no | empty | Comma-separated channel allowlist for Discord chat XP. Empty means all non-ignored channels. |
| `DISCORD_LEVEL_ROLE_MAP` | no | empty | Comma-separated `level:roleId` mappings for Discord level roles. |

### Web (Vercel)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | yes | — | Public URL of the Render API, used by the browser |
| `APP_VERSION` | yes (build-time) | `0.0.0-dev` | Injected from root `package.json#version` via `next.config.mjs` — see [Release Versioning](#release-versioning) |
| `NEXT_PUBLIC_SENTRY_DSN` | yes (prod), no (dev) | — | Browser Sentry DSN. Leave unset to disable. See [Sentry Error Tracking](#sentry-error-tracking). |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | no | `NODE_ENV` | Environment tag for client-side Sentry init. |
| `NEXT_PUBLIC_DISCORD_INVITE_URL` | no | — | Public Discord invite URL shown in `/game` help links. |
| `NEXT_PUBLIC_KNOWN_ISSUES_URL` | no | `NEXT_PUBLIC_DISCORD_INVITE_URL` | Public known-issues URL. Defaults to the Discord invite when unset. |
| `SENTRY_ORG` | yes (web build-time) | — | Sentry org slug for `next build` source map upload. |
| `SENTRY_PROJECT` | yes (web build-time) | — | Sentry project slug for `next build` source map upload. |

Parallel phases adding new variables should append rows to these tables rather than creating a new section.

### Discord Support Triage

The support workflow stores canonical tickets in Postgres. The Discord bot worker posts triage cards and support threads using `DISCORD_SUPPORT_TRIAGE_CHANNEL_ID` and `DISCORD_SUPPORT_CATEGORY_ID`. `DISCORD_SUPPORT_TRIAGE_WEBHOOK_URL` remains an optional API webhook fallback for redacted notifications; the webhook must point to a private staff channel and should stay unset in environments that should not post support notifications.

The in-game Help & Support links are configured at web build time through `NEXT_PUBLIC_DISCORD_INVITE_URL` and `NEXT_PUBLIC_KNOWN_ISSUES_URL`. Because these are `NEXT_PUBLIC_*` variables, changing them in Vercel requires a new web deployment before browser bundles show the new URLs. Changing the API webhook or bot worker env on Render requires restarting or redeploying the affected service so the process reads the new runtime environment.

Operators can export new support tickets for manual Codex triage:

```powershell
npm run support:export-new
npm run support:export-new -- --limit=50
npm run support:export-new -- --status=new,needs_info
npm run support:export-new -- --createdAfter=2026-05-30T00:00:00.000Z
```

The export writes JSONL to stdout. The records are redacted for emails, bearer tokens, session hints, and UUID-like internal identifiers, and are suitable to paste or attach for manual Codex triage. The command only exports data for review; GitHub issue creation or updating remains a manual operator step after triage.

### Discord Bot Launch Runbook

Run staging first, then repeat the same steps for production after staging passes. Live staging setup and smoke checks mutate a Discord guild, so run them only after the deployment owner approves the target guild.

```powershell
npm run discord:setup-server
```

`npm run discord:setup-server` reads setup-only Discord credentials from `.discord-setup.env` in the repo root or `apps/api`; start from `apps/api/.discord-setup.env.example`. The file must provide `DISCORD_BOT_TOKEN` and `DISCORD_GUILD_ID`; it may also provide setup-only `DISCORD_AUTOMOD_EXTRA_KEYWORDS` for comma-separated keyword additions. The command is idempotent and prints the channel, category, webhook, and role IDs needed for the API and bot worker env. If a local setup token was used outside a secure deployment context, rotate it before public launch.

After setup, populate the Discord bot worker env from `apps/discord-bot/.env.example`, adding the setup output plus `DISCORD_CLIENT_ID`, `POCKETREALM_API_BASE_URL`, `POCKETREALM_WEB_BASE_URL`, and `DISCORD_INTERNAL_API_KEY`. Then register commands:

```powershell
npm run discord:register-commands
```

Before public launch:
- Confirm Server Members Intent and Message Content Intent are enabled in the Discord Developer Portal.
- Confirm the installed bot has no Kick Members or Ban Members permission.
- Confirm the worker posts a health message in the bot-health channel.
- Run `/link` and verify the linked Discord user receives the configured linked role.
- Run `/wiki` plus player commands (`/profile`, `/turns`, `/skills`, `/rank`).
- Submit `/report` and confirm a support triage card is created.
- From the triage card, click `Ask Reporter` as staff and confirm a private support thread is created; then verify `Archive Thread`.
- Trigger an AutoMod test phrase and confirm the expected moderation action.
- Confirm Discord chat XP ignores `#duels`.
- Confirm `/duel` works in `#duels` only and is rejected elsewhere.

---

## Database Connection Pool

> **Pre-merge gate:** Before merging the PR that introduces `directUrl` to `schema.prisma` to `main`, confirm Render has `DIRECT_DATABASE_URL` configured on the API service (unpooled Neon connection string — hostname **without** `-pooler`). Without it, `prisma migrate deploy` in the Render build step fails with `P1012: Environment variable not found: DIRECT_DATABASE_URL`. Local worktrees are provisioned automatically by `scripts/setup-worktree.sh`.

Prisma defaults to `num_cpus * 2 + 1` connections. On Render's starter instance this is only 5, which will exhaust under load with 145 API endpoints plus bursty activity-triggered maintenance.

Neon's pooled endpoint (port `5432` on the `-pooler` host) uses PgBouncer in transaction mode, which Prisma requires `pgbouncer=true` for so it skips prepared statements.

### Production `DATABASE_URL`

Use Neon's **pooled** connection string (hostname ending in `-pooler.<region>.aws.neon.tech`) and append the following params:

```
postgresql://<user>:<pass>@<project>-pooler.<region>.aws.neon.tech/<db>?sslmode=require&pgbouncer=true&connection_limit=20&pool_timeout=15
```

| Param | Recommended | Reason |
|-------|-------------|--------|
| `sslmode=require` | required | Neon enforces TLS |
| `pgbouncer=true` | required when using `-pooler` host | Disables Prisma's prepared statement cache (PgBouncer transaction mode is incompatible with them) |
| `connection_limit=20` | 20 | Stays well under Neon's compute-tier connection ceiling; room for request bursts plus activity-triggered maintenance |
| `pool_timeout=15` | 15 | Seconds Prisma waits for a free connection before throwing `P2024`. Default 10 is too tight during burst traffic. |

### Migration `DATABASE_URL` (direct connection)

Prisma `migrate deploy` must use the **unpooled** direct connection (hostname without `-pooler`). Set it as a separate Render env var `DIRECT_DATABASE_URL` and reference it in `schema.prisma`:

```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_DATABASE_URL")
}
```

Running migrations through the pooler causes advisory-lock failures. If `directUrl` is not yet present in `schema.prisma`, add it in the same PR that introduces `DIRECT_DATABASE_URL`.

---

## Database Client

`packages/database` exports one `prisma` object. The direct client in `packages/database/src/direct` answers its calls. It takes the same calls as Prisma and gives the same answers, but writes the SQL itself and sends it with [`pg`](https://node-postgres.com). That needs much less processor time than Prisma's query engine.

The Prisma schema stays the source of tables, migrations and types.

What to know about the direct client:

- It reads the same `DATABASE_URL` with the same parameters. If it doesn't support one of them, Prisma answers all calls instead, and a warning in the log says why. A server on another machine needs `sslmode=require` or `sslmode=disable`. With `require` the server's certificate has to be valid, which Prisma doesn't check. `sslaccept=accept_invalid_certs` turns that off.
- It opens at least two connections, whatever `connection_limit` says. Reads share up to four connections, so a very slow read holds up others that are sent together with it or after it. Every write and every transaction borrows a connection of its own.
- A call in a form that it doesn't know goes to Prisma, and a warning in the log names it. Inside of a transaction it throws `UnsupportedQuery` instead. `packages/database/src/direct/client.test.ts` compares every form with Prisma. A new form belongs there.

### Actions in One Go

An exploration, a fight in a zone or a journey loads everything about its player at once, works in memory and saves all changes at once. Before, an exploration asked the database 40 to 150 times in a row and waited for every answer, a fight about 50 times and a journey about 15 times, with an ambush up to 130 times. `inOneGo` in `apps/api/src/services/playerActionService.ts` does that. The services inside of it make the same `prisma` calls as everywhere else.

- **All or nothing:** An action that fails or is cut off changes nothing. It takes no turns, and no loot is lost.
- **Loading:** An action finds all rows of its player as they were at the same moment. Its answer shows them like that, together with its own changes. It neither reads nor fills the caches in Redis (`cachedQuery`), so the bonuses of a guild are always current.
- **Others at the same time:** The changes are saved only if the values that they replace, and those in their conditions, are still what the action has read, and if the backpack still holds the same items. Otherwise it starts again, at most three times in all. Then the API answers 409 `PLAYER_STATE_CHANGED`, or `TURN_STATE_CHANGED` if it was about the turn bank. To save, it locks the player first and the guild before its member, as Rattle does. In another order two servers could wait for each other.
- **Effects:** Whatever others notice waits until the changes are saved. `afterCommit` is for caches and rows that aren't in memory, `announce` for messages to players. `atOnce` is for what belongs to the whole world, such as a new world event. That stays, even if the action fails. All of them are in `apps/api/src/utils/actionEffects.ts`. Only loot that doesn't fit into the backpack goes to Redis before the action is saved, because an action must not be saved without it. It goes there once more right before the answer, because its ten minutes begin then.
- **New calls:** One that memory can't answer goes to the database, just as inside of a transaction. That is correct, but costs a round trip. So a table that an action needs every time belongs in the plan in `playerActionService.ts`. If the plan keeps a copy of a whole table, the table needs a trigger that raises `STATIC_DATA_REVISION`. Every action asks for this number, so a new zone is there at once.
- **Rows for a fight:** Most journeys go without one, so they load nothing that only a fight needs. But on the way through a wild zone there are ambushes. Such a journey says so before it rolls or changes anything (`expectFights`), and starts again with everything.
- **Waiting:** An action has to wait for every change that it makes. One that comes after its end is saved by itself, and the log warns: "A change came after the end of the work that it belongs to".
- If Prisma answers all calls, actions run step by step as before.

---

## Explorations and Journeys

They run in worker threads: one on a server with up to two processors, at most four on a larger one.

- Each thread runs up to 16 at once, because they mostly wait for the database. But never two for the same player, because they could overwrite each other's HP, zone or loot.
- If all places are taken or the player's previous one still runs, a request waits up to two seconds. Then the API answers "busy". If 64 requests already wait, it does so at once.
- Each thread has its own database connections, up to `connection_limit`. In a load test it took about 85 to 95 MB of memory.
- `ACTIVITY_WORKER_MODE=off` runs them on the main thread. That saves the memory, but then nothing limits how many run at once. Only those of one player still wait for each other.

---

## Release Versioning

Both the API and web apps read the version from the same root `package.json#version` field so Sentry release tags, startup logs, and the in-game changelog all agree.

### How it is wired

- **Root package.json** is the single source of truth (`pocketrealm` workspace, `version` field).
- **API runtime** reads root `package.json` directly via `require('../../../package.json')` in `apps/api/src/version.ts`. The `APP_VERSION` env var, if set, takes precedence — useful for testing, staging overrides, or pinning a release tag independently of the shipped `package.json`.
- **API build audit log.** `apps/api/scripts/build.cjs` reads root `package.json#version` and logs `[build:api] APP_VERSION=<x.y.z>` to the Render build log so the release tag is visible in build output. It also sets `APP_VERSION` on the spawned `tsc` process, but this is for parity only — production runtime does not depend on that env var being set. (A Node wrapper is used instead of `cross-env-shell $(...)` because `cross-env-shell` does not evaluate command substitution on Windows.)
- **Web build** (`apps/web/next.config.mjs`) reads the same `package.json` via `createRequire(import.meta.url)` and sets `env: { APP_VERSION: pkg.version }`, which Next.js inlines into client and server bundles.
- **Runtime fallback:** both surfaces fall back to `'0.0.0-dev'` only if the root `package.json` lookup throws (should not happen in practice).

### Consumers

- `GET /health/live` returns `{ status: "ok" }` — used by high-frequency uptime monitors and Render health checks.
- Phase 2.2 (#209) will pass `APP_VERSION` to `Sentry.init({ release })` on both surfaces.

To cut a release, bump `version` in root `package.json`, merge to `main`, and Render/Vercel pick it up on the next build.

---

## Logging

Pino is configured in `apps/api/src/logger.ts`. The level is selected in this order:

1. `LOG_LEVEL` env var if set (any of `fatal`, `error`, `warn`, `info`, `debug`, `trace`)
2. `info` when `NODE_ENV=production`
3. `debug` otherwise

Production Render deploys should leave `LOG_LEVEL` unset to inherit `info`. Temporarily set `LOG_LEVEL=debug` on Render when diagnosing a live issue; revert after.

Render captures stdout JSON logs automatically — no log shipper is required. Request logs and game-event logs are emitted by Phase 2.1's logger middleware (`apps/api/src/middleware/requestLogger.ts`) and exclude `/health*` paths to keep uptime pings out of the log stream.

---

## Migration Runbook

Follow this every deploy that ships a Prisma schema change.

### Pre-deploy

1. **Confirm the migration on staging.** Run `npx prisma migrate deploy` against staging's `DIRECT_DATABASE_URL`. Verify the migration shows `Applied` and no follow-up statements are pending.
2. **Smoke-test staging** (see [Smoke Tests](#smoke-tests) below).
3. **Backup sanity check.** Confirm Neon has a snapshot from within the last 24 h (see [Backup Verification & Restore](#backup-verification--restore)).
4. **Announce** in the deploys Discord channel: version, PR link, migration name(s), expected downtime (usually none — migrations are online unless they take locks).
5. **Check for destructive operations.** Inspect the new migration SQL under `packages/database/prisma/migrations/<timestamp>_*/migration.sql`. If it contains `DROP COLUMN`, `DROP TABLE`, `ALTER COLUMN ... TYPE`, or a `NOT NULL` add without default — escalate to a maintenance window, create a snapshot by hand right before the deploy, and verify rollback plan below.
6. **Check the other backends.** [Rattle and Blood](#other-backends-render) use the same tables, and a merge here doesn't deploy them. Make sure that both work with the new schema.

### Deploy

1. Merge PR to `main`. Render rebuilds API, Vercel rebuilds web.
2. The last part of the [build command](#backend-render) at Render runs `prisma migrate deploy` against `DIRECT_DATABASE_URL`.
3. Wait for the Render deploy to pass `/health/live` — this confirms the new process is accepting traffic.
4. Run the [Smoke Tests](#smoke-tests) against production.

### Rollback Plan

Rollbacks depend on migration type:

- **Additive migration** (new table, new nullable column, new index): roll forward. Redeploy the previous commit; the added objects stay, unused, until a future cleanup migration.
- **Destructive migration** (dropped column/table, type change): cannot be auto-reverted by Prisma.
  1. Stop everything that writes: suspend the API and the [other backends](#other-backends-render) at Render. "Maintenance mode" only stops the traffic, and their timers would go on writing.
  2. Restore the database to the moment just before the migration, or to the snapshot from pre-deploy step 5 if instant restore can't go back there — see [Backup Verification & Restore](#backup-verification--restore). **Everything written after that moment is lost** — communicate this.
  3. Revert the PR on `main`. If another backend was changed for this migration too, revert that in its own repository.
  4. Resume the services. Check at Render that the API runs the commit of the revert, or else deploy it with **Manual Deploy**. For another backend that was changed for this migration too, deploy the commit that was live before that change. Its `main` may have newer commits that shouldn't go live yet, and the revert would bring them along. Leave the others as they are.
- **Code-only regression** (no migration): revert the PR on `main` and let Render/Vercel rebuild. No DB action needed.

Never hand-edit `_prisma_migrations` unless you are recovering from a failed partial migration and have a Neon restore point ready.

### Smoke Tests

Run against the base URL of the environment you just deployed (staging or prod). Replace `$BASE` below.

```bash
# Liveness
curl -fsS "$BASE/health/live" | tee /dev/stderr | jq -e '.status == "ok"'
```

**TODO:** wire up an end-to-end auth smoke test (login → player read → inventory read) once a seeded smoke-test account is provisioned in staging and prod. The auth contract is `POST /api/v1/auth/login` with `{email, password}` returning `{accessToken, refreshToken, player}`; current player data is at `GET /api/v1/player/` with `Authorization: Bearer <accessToken>`; inventory is at `GET /api/v1/inventory`.

If the liveness check fails or reports an old version, halt and start the rollback plan.

---

## Backup Verification & Restore

The game lives in the Neon project `PocketRealm-Frankfurt`, on the branch `production`. The [other backends](#other-backends-render) play on the same database, so a restore sets all of them back.

### What Neon gives us

- **Instant restore** to any moment of the last 24 hours. That is the history window of the project (**Settings → Postgres**), and a longer one costs more storage.
- **Daily snapshots** at 03:00 UTC, kept for 35 days. They show on the **Backup & Restore** page of `production`.

### Verifying a backup exists

Do this weekly (add to team calendar) and before every destructive migration:

1. Log in to the Neon console → select the project → branch `production` → **Backup & Restore**.
2. Confirm a snapshot from within the last 24 h. If there is none, look whether the schedule is still on.
3. Before a destructive migration also click **Create snapshot**. It stays until somebody deletes it.

### Restoring from backup

A restore replaces the data of the branch `production` in place. The address of the database stays the same, so nothing has to change at Render or Vercel.

1. **Stop everything that writes:** suspend the API and the [other backends](#other-backends-render) at Render. Whatever they write after the restore point is lost, and their timers write even without players.
2. **Pick the moment** on the **Backup & Restore** page of `production`: a time just before the incident, or a snapshot if instant restore can't go back that far.
3. **Preview the data** and check 2–3 records that existed before the incident. For a time, **Preview data** is part of the restore dialog. For a snapshot, choose **Multi-step restore**, which first makes a branch of its own to look at.
4. **Restore**, or for a snapshot **Migrate connections and settings** on the new branch. Neon keeps the state from before as another branch, `production_old_<time>` or `production (old)`. It costs storage, so delete it when nobody needs it or its snapshots any more.

   After a restore from a snapshot, instant restore doesn't work on `production` any more, and the older snapshots stay with `production (old)`. So click **Create snapshot** right away, and look whether the daily schedule is still on.

5. **Add the missing migrations** if the restore point is older than one that stays on `main`: run `npm run db:migrate:deploy` from the newest `main`, with production's `DATABASE_URL` and `DIRECT_DATABASE_URL`. In a [rollback](#rollback-plan) revert the code first, so that the reverted migration doesn't come back.
6. **Tell the API to read the static rows again.** Redis can still hold copies of zones, monsters, items, loot or recipes from after the restore point. The first statement changes no row, but it raises `STATIC_DATA_REVISION`. The second one must show the current time in milliseconds:

   ```sql
   UPDATE zones SET name = name WHERE false;
   SELECT value FROM game_numbers WHERE key = 'STATIC_DATA_REVISION';
   ```

7. **Resume the services.**
8. **Re-run smoke tests** (see [Smoke Tests](#smoke-tests)). If the restore went back past a Monday 00:00 UTC, or the services stood still at that time, also check the weekly crowns. The API doesn't give them later by itself.
9. **Announce** restore complete in Discord with the lost-data window.

### Disaster-recovery drill

Once per quarter, create a throwaway restore branch from a point 6 h in the past, connect a local dev API to it, and confirm the data looks sane. This catches silent backup regressions before they matter.

---

## Health Check Endpoints

The API exposes three health endpoints, all mounted at the root (no `/api/v1` prefix, no auth, excluded from request logs and rate limits):

| Endpoint | Purpose | Status Codes | Touches Dependencies |
|----------|---------|--------------|----------------------|
| `GET /health/live` | Liveness probe — "is the process alive?" | Always `200` | No |
| `GET /health/ready` | Readiness probe — "can it serve traffic?" | `200` healthy, `503` unhealthy | DB + Redis probe on every request |
| `GET /health` | Coarse dependency snapshot | `200` (never 5xx) | DB + Redis probe on every request |

### `/health` response shape

```json
{
  "status": "ok"
}
```

`status` is `"degraded"` if any dependency returns `"error"`. `/health` still returns `200` in that case — use `/health/ready` as the hard gate for manual checks or low-frequency dependency monitoring.

> **Migrating existing monitors:** High-frequency probes must use `/health/live` so they do not wake Neon. If you keep a dependency monitor on `/health/ready`, run it hourly or less often because each request revalidates DB + Redis.

During a SIGTERM graceful shutdown `/health/ready` returns `503` with `{"status":"shutting_down"}` before the process actually closes dependencies, so the load balancer can drain traffic cleanly.

### APP_VERSION env var

Set `APP_VERSION` at build/deploy time so Sentry releases report a real version. Suggested value: the `package.json` version or a git short SHA.

On Render, add it under the service's **Environment** tab. Falls back to `"unknown"` when unset.

### External Uptime Monitoring (launch checklist)

Configure high-frequency uptime checks against `/health/live`; configure `/health/ready` only as a low-frequency dependency check:

- [ ] Point **Render's built-in health check** at `/health/live`
- [ ] Add a high-frequency external monitor in **UptimeRobot** (free tier) or similar:
  - URL: `https://<your-api-host>/health/live`
  - Method: `GET`
  - Interval: 60s
  - Alert threshold: 2 consecutive failures
  - Timeout: 5s
- [ ] Optional dependency monitor:
  - URL: `https://<your-api-host>/health/ready`
  - Method: `GET`
  - Interval: 60m
  - Alert threshold: 2 consecutive failures
  - Timeout: 5s
- [ ] Wire alerts to a Discord webhook or email distribution list

---

## Sentry Error Tracking

Sentry is wired into both the API (`@sentry/node`) and the web app
(`@sentry/nextjs`). Both SDKs no-op when no DSN is configured, so local
development stays noise-free by default.

### API environment variables

| Var | Where | Notes |
|-----|-------|-------|
| `SENTRY_DSN` | API runtime | Public project DSN. Leave unset to disable Sentry entirely. |
| `SENTRY_ENVIRONMENT` | API runtime | Overrides `NODE_ENV` for the Sentry environment tag. Set to `production` / `staging`. |
| `APP_VERSION` | API runtime | Used as the Sentry release tag and API startup log version. Falls back to `"unknown"`. |

### Web environment variables

| Var | Where | Notes |
|-----|-------|-------|
| `NEXT_PUBLIC_SENTRY_DSN` | Build + runtime | Public DSN. Exposed to the browser. |
| `NEXT_PUBLIC_APP_VERSION` | Build | Release tag mirroring the API `APP_VERSION`. |
| `NEXT_PUBLIC_SENTRY_ENVIRONMENT` | Build | Optional override for the environment tag (client-side init). |
| `SENTRY_ENVIRONMENT` | Build | Optional override for the environment tag (server/edge init). |
| `SENTRY_AUTH_TOKEN` | **Build only** | Personal/project auth token used to upload source maps during `next build`. Never expose to the browser. |
| `SENTRY_ORG` | Build only | Sentry org slug. |
| `SENTRY_PROJECT` | Build only | Sentry project slug. |

Source maps upload only when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and
`SENTRY_PROJECT` are all present during `next build`. Missing any of
them logs a warning via `withSentryConfig`'s `errorHandler` and the
build continues so offline dev and PR preview builds aren't blocked.

Process-level unhandled rejections and uncaught exceptions in the API
are forwarded to Sentry and logged via pino before the process exits.
4xx `AppError` responses and `ZodError` validation failures are
deliberately filtered out at the SDK boundary (`beforeSend`) so only
true server errors reach the dashboard.
