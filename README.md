# Mochi

> Life happens. Mochi remembers.

Personal tasks, routines, calendars and desktop stickies. Electron on Windows/macOS and a responsive website share the interface and server API. Mobile PWA installation follows in a later story.

## Status

CORE-01–04 are implemented locally: secure Electron/shared web foundations, verified accounts, owner isolation, skippable onboarding, preferences and one-off task management. Tasks support optional due dates/times, categories/colours/icons, priorities, notes, search/filter/sort, archive/restore and confirmed permanent deletion. Better Auth manages credentials and sessions through Prisma/PostgreSQL. Completion/recurrence, the populated My Day dashboard, tray lifecycle, stickies, calendars and reminders are subsequent stories. This is not a public release or production deployment.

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

`setup` creates an ignored `.env` with a random development database password and auth secret. On an existing checkout it appends missing account/email settings without replacing existing values. Never commit it. `db:up` starts PostgreSQL and the local Mailpit inbox. Environment variable names and roles:

| Variable | Role |
|---|---|
| `DATABASE_URL` | Server/Prisma connection string |
| `POSTGRES_USER` | Local Docker database user |
| `POSTGRES_PASSWORD` | Local Docker database password |
| `POSTGRES_DB` | Local development database name |
| `MOCHI_API_URL` | Desktop API origin; loopback HTTP allowed locally, HTTPS required for distributed builds |
| `BETTER_AUTH_SECRET` | Server-only signing secret, generated locally; at least 32 characters |
| `BETTER_AUTH_URL` | Canonical website/auth origin; local default `http://127.0.0.1:3000`, production requires HTTPS |
| `AUTH_TRUSTED_ORIGINS` | Optional comma-separated exact additional web origins; no wildcard origins |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Mail transport; local Mailpit defaults to `127.0.0.1:1025` |
| `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | Optional real SMTP credentials/TLS mode; nonlocal delivery requires TLS |

`dev` starts Next.js on port 3000, the loopback-only renderer on port 5173 and Electron. UI changes reload; restart the desktop command after changing main/preload source. Stop the combined command with Ctrl+C.

Website: [http://127.0.0.1:3000](http://127.0.0.1:3000) (`localhost` also allowed). Next.js serves it independently of Electron. Phone access requires a reachable server and an explicitly trusted origin; the default loopback email links are intended for this computer. A hosted HTTPS origin and matching desktop/API/email configuration are required for normal multi-device use. Public hosting, HTTPS, PWA installation and push are not configured.

For individual clients, use `npm run dev:web` and `npm run dev:desktop`. Desktop requires the API to show Connected. It does not connect to the database.

## Try accounts locally

For an existing CORE-01 checkout, run `npm run setup`, `npm run db:up` and `npm run db:migrate`, then restart `npm run dev` so both clients load the new environment and main-process code.

1. In Electron or the website, choose **Create an account**.
2. Register with a name, email and a password of 12–128 characters.
3. Open the captured verification email in [Mailpit](http://127.0.0.1:8025), follow the link and choose **Confirm email**.
4. Return to Electron and sign in there with your email and password. Registration and email/password sign-in happen inside the app; the email confirmation link opens in your browser.
5. On first access to My Day, save your timezone, week start and date format, or choose **Skip setup** to keep the suggested device timezone, Monday and day-first dates. Setup never creates sample tasks or connects a calendar.
6. Open the **settings icon beside your name → Preferences** to change those choices. This header icon is the only Settings entry point on desktop and phone; the sidebar has no Settings item. Saves belong to your account and appear in another client on reload. Dates use that timezone even when another device is in a different zone. Month-first dates use a 12-hour time preview; day-first/ISO dates use 24-hour time. English interface text is unchanged.
7. **Settings → Account** contains profile, email and password settings. Sign out is available throughout Settings. Recovery and verification-email resend are available from either sign-in screen; password reset links open the website.

Existing checkouts need `npm run db:migrate` for the additive `UserSettings` table, then restart the web and desktop processes. Existing accounts without saved preferences are offered setup once. See [CORE-03 verification](docs/core-03-verification.md) for evidence and limits.

**Continue with Google** is available on sign-in/registration. Add server-only `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to `.env`, register the exact `<BETTER_AUTH_URL>/api/auth/callback/google` redirect URI, then restart the app. Electron opens Google through the system browser and returns through the existing PKCE handoff. Troubleshooting code entry appears only after starting Google sign-in. See [Google setup and identity rules](docs/google-sign-in.md). Existing password accounts are not automatically merged with Google accounts sharing an email.

Local Mailpit captures mail and does not deliver to real inboxes. Verification/reset links expire after one hour and are single-use. Password reset signs out all existing sessions; password changes sign out other sessions. Email changes require the current inbox's approval and the new inbox's verification. Electron keeps its session in OS-encrypted storage, with an in-memory fallback when OS encryption is unavailable.

## Try tasks locally

Run `npm run db:migrate` on an existing checkout, then restart `npm run dev`. The task migration is additive and preserves existing accounts/preferences.

1. Sign in and open **Tasks** from the desktop sidebar or phone navigation.
2. Choose **Add task**. A title is sufficient; date, time, category, priority and notes are optional. A date without a time is all day. The task keeps its chosen timezone when account preferences change.
3. **Categories** creates or edits names, colours and icons. Categories are not seeded automatically.
4. Click a task title to edit it. Use **Filters and sorting** to filter category, priority and dated/undated tasks; search matches title/notes. Lists are paginated in groups of 30, sorted by newest, priority or title.
5. **Archive** preserves the task and occurrence; Undo archive or **Archived → Restore** brings it back. **Delete** opens a separate confirmation and permanently removes that task and its history. It does not delete shared category definitions. A later retry cannot recreate a deleted task.

Repeated or nonexistent local times at clock changes are rejected with an explanation rather than guessed. Basic input bounds are title 200 characters, notes 4,000 characters and dates from 1900 through 2100. Implementation resource limits are 5,000 retained tasks and 200 categories per account. Concurrent edits require explicitly reloading the current task. Offline mutations are not queued.

Task completion and recurrence belong to CORE-05; Tasks does not show nonfunctional checkboxes. My Day remains the foundation view until CORE-06. See [CORE-04 verification](docs/core-04-verification.md).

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

- `check`: Prisma validation, ESLint, TypeScript across tools/workspaces and ten focused security/contract tests.
- `build`: generates Prisma Client and builds Next.js plus Electron main/preload/renderer; it does not produce a signed installer.
- `test:web`: requires a completed build, running local database/mail and free port 3300. Creates/migrates a separate `mochi_test` database and tests account lifecycle, two-user isolation, expiry/replay, CSRF, throttling, handoff, responsive UI and headers.
- `test:desktop`: requires a completed build and free port 3101; uses a hidden Electron window and separate temporary user-data directory. With local database/mail configuration it checks in-app registration/login, verification/resend/recovery, optional PKCE login, encrypted session restoration after restart, profile/logout, restricted IPC, OS sandbox and popup denial. Without database configuration (desktop CI), it checks the guest shell/security only.
- `/api/v1/health`: public versioned liveness, without private data.
- `/api/v1/ready`: a database query; returns generic 503 on failure without database exception details.

For a built local run, use `npm run start:web` and `npm run start:desktop` in separate terminals.

CI is configured for database/mail/browser checks on Linux and guest desktop smoke on Windows/macOS, but has not run remotely for this feature. See [foundation evidence](docs/core-01-verification.md) and [account evidence](docs/core-02-verification.md) for actual local results and limitations. Run browser and desktop suites sequentially because their disposable account tests share `mochi_test` rate-limit fixtures. Auth tests disable Playwright traces so credentials are not recorded in trace archives.

## Database safety

PostgreSQL binds only to `127.0.0.1:54329` and uses a dedicated `mochi_dev` database and named volume. `db:migrate` applies repository migrations and refuses non-loopback URLs or a different database name. The initial empty baseline is preserved; additive migrations create accounts, preferences and one-off task/category/occurrence/command-receipt tables. Integration fixtures use a separate loopback `mochi_test` database; they never reset `mochi_dev` or alter existing credentials.

`npm run db:down` stops the database and local inbox and preserves the database volume. Mailpit messages are disposable and its inbox is bound to loopback. Destructive resets, production migrations and backup/restore need their own reviewed scope. Do not reuse local credentials in production.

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

DESK-01's remaining tray/menu-bar lifecycle is next in the proposed sequence. Account deletion/export, production SMTP/domain, trusted-proxy throttling, broader registration abuse/privacy controls, providers, workers and signed distribution remain later work. Public sign-up exposure requires those release gates; the local rate limiter currently uses a shared conservative budget rather than trusting forwarded client IPs. No license, production URL or public launch date has been selected.
