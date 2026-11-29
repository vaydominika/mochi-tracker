# Mochi

> Life happens. Mochi remembers.

Personal tasks, routines, calendars and desktop stickies. Electron on Windows/macOS and a responsive website share the interface and server API. Mobile PWA installation follows in a later story.

## Status

CORE-01 is a locally verified foundation: shared starter screen, secure Electron main/preload/renderer boundaries, Next.js API, PostgreSQL/Prisma baseline, tests and CI configuration. Registration, tasks, recurrence, tray lifecycle, stickies, calendars and reminders are subsequent stories. This is not a public release or production deployment.

Canonical workspace: `C:\Users\boldi\Documents\ChatGPT\mochi`. Read [PROJECT.md](PROJECT.md), [AGENTS.md](AGENTS.md), [decisions](docs/decisions.md) and the [roadmap](docs/roadmap.md) before extending scope.

## Prerequisites

- Node.js 24.12+ within the 24.x line and npm 11.x. `.node-version` records the locally verified runtime.
- Docker with Linux containers (Docker Desktop on Windows/macOS), running before database commands.
- Windows/macOS for desktop smoke tests; Chromium for browser tests. The phone project uses a phone-sized Chromium viewport, not a real iPhone.

Dependencies are pinned in the npm workspace lockfile. Version-pinned `allowScripts` entries cover Prisma/esbuild build scripts. Electron 45 downloads its executable separately through `desktop:install`.

## First local setup

Run from the repository root:

```sh
npm ci
npm run setup
npm run desktop:install
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:check
npm run dev
```

`setup` creates an ignored `.env` with a random development database password and preserves an existing file. Never commit it. Environment variable names and roles:

| Variable | Role |
|---|---|
| `DATABASE_URL` | Server/Prisma connection string |
| `POSTGRES_USER` | Local Docker database user |
| `POSTGRES_PASSWORD` | Local Docker database password |
| `POSTGRES_DB` | Local development database name |
| `MOCHI_API_URL` | Desktop API origin; loopback HTTP allowed locally, HTTPS required for distributed builds |

`dev` starts Next.js on port 3000, the loopback-only renderer on port 5173 and Electron. UI changes reload; restart the desktop command after changing main/preload source. Stop the combined command with Ctrl+C.

Website: [http://localhost:3000](http://localhost:3000). On the same trusted LAN, a phone can use the computer's LAN address on port 3000 if the firewall permits it. Public hosting, HTTPS, PWA installation and push are not configured. Next.js serves the website independently of Electron.

For individual clients, use `npm run dev:web` and `npm run dev:desktop`. Desktop requires the API to show Connected. It does not connect to the database.

## Build and verification

```sh
npm run check
npm run build
npm run db:check
npx playwright install chromium
npm run test:web
npm run test:desktop
npm audit
```

- `check`: Prisma validation, ESLint, TypeScript across tools/workspaces and seven focused security/contract tests.
- `build`: generates Prisma Client and builds Next.js plus Electron main/preload/renderer; it does not produce a signed installer.
- `test:web`: requires a completed build and free port 3000; starts a production server and tests responsive layout, connection failure/retry and headers.
- `test:desktop`: requires a completed build and free port 3101; starts an isolated API and hidden Electron window, checks the real connection, restricted bridge, OS sandbox and popup denial, then closes test-owned processes.
- `/api/v1/health`: public versioned liveness, without private data.
- `/api/v1/ready`: a database query; returns generic 503 on failure without database exception details.

For a built local run, use `npm run start:web` and `npm run start:desktop` in separate terminals.

CI is configured for browser/database checks on Linux and desktop smoke on Windows/macOS, but has not run remotely. See [verification evidence](docs/core-01-verification.md) for actual local results and limitations.

## Database safety

PostgreSQL binds only to `127.0.0.1:54329` and uses a dedicated `mochi_dev` database and named volume. `db:migrate` applies committed migrations and refuses non-loopback URLs or a different database name. The initial migration establishes an empty baseline; no account/task models exist yet.

`npm run db:down` stops the database and preserves its volume. Migration generation, destructive resets, production migrations and backup/restore need their own reviewed scope. Do not reuse local credentials in production.

## Repository layout

```text
apps/web/               Next.js website and API
apps/desktop/           Electron main/preload + Vite renderer
packages/ui/            Shared UI, semantic tokens and source-owned shadcn-style button
packages/api-contracts/ Validated API responses and typed desktop bridge
packages/db/            Server-only Prisma entry point, schema and migrations
scripts/                Setup, migration guard and smoke verification
tests/                  Security/contract tests and browser tests
docs/                   Product specifications, decisions and verification evidence
```

Authentication is next (CORE-02). Provider credentials, private endpoints, workers, signed distribution and production hardening are not implemented. No license, production URL or public launch date has been selected.
