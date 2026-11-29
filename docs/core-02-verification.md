# CORE-02 account verification

Date: 2026-11-29. Approved scope: DEC-13/37/38/39, AUTH-01–06/10/13/16 and SYS-01. Environment: Windows, Node.js 24.12.0, npm 11.21.2, PostgreSQL 18.1 in Docker Desktop, local Mailpit. Results are local execution evidence, not a production or cross-platform security certification.

## Implemented

- Better Auth 1.7.29 with its Prisma adapter and Electron SDK; Nodemailer SMTP transport. Production email provider remains unselected.
- Normalized email/password registration, required verification, login/logout, generic recovery, single-use expiry-checked links, display-name settings, current-inbox/new-inbox email changes, password changes and session revocation.
- Browser HttpOnly/Lax sessions, Secure for nonlocal deployment; exact-origin JSON mutation checks and database-backed auth throttling. Forwarded IP headers cannot select a different rate-limit bucket.
- An owner-derived versioned profile API. Strict profile updates reject injected owner IDs, verification flags and unknown fields. Unverified/expired/revoked sessions cannot access it.
- Electron registration/email-password sign-in directly in the app (DEC-38), plus optional system-browser sign-in with state/PKCE and a manual one-time-code fallback. Session cookies remain in the main process, persisted through the SDK's OS encryption; renderer IPC uses bounded allowlisted commands and exact sender/frame validation. Email confirmation/reset links open the website.
- Google sign-in replaces the generic browser disclosure (DEC-39), with server-only credentials, restricted canonical callbacks, basic identity scopes, library-encrypted provider tokens and no automatic account linking. Troubleshooting code entry is shown only after initiating Google sign-in.
- Shared responsive account UI, loading/error/success states, labelled fields, keyboard access, settings tabs and cross-tab sign-out cleanup. The existing My Day foundation remains the signed-in landing screen; tasks are not implemented.
- Additive account migration, local mail setup, isolated integration fixtures and CI configuration. Existing environment values, database credentials and the original baseline migration were preserved.

## Executed checks

| Check | Actual result |
|---|---|
| `npm run setup`, `npm run db:up` | Existing environment preserved; missing local auth/mail values appended; database and Mailpit started successfully |
| `npm run db:migrate` | Additive account migration applied to local `mochi_dev`; no reset |
| `npm run db:check` | PostgreSQL query succeeded through Prisma |
| `npm run check` | Schema validation, zero-warning ESLint, tools/workspace TypeScript and all 10 security/contract tests passed |
| `npm run build` | Production Next.js and Electron main/preload/renderer builds passed |
| `npm run test:web` | All 40 tests passed across desktop and phone-sized Chromium projects, including Google initiation/cancellation/forged-callback checks with disposable credentials and intercepted provider navigation |
| `npm run test:desktop` | Windows Electron secondary callback-process notification/clean exit with one primary window, in-app registration/login without browser opening, verification gate/resend, recovery request, Google button browser launch/PKCE handoff, profile ownership/edit, encrypted persistence/restart restoration, logout, invalid command rejection, sandbox, isolated bridge and popup denial passed; Google consent/provider exchange not exercised |
| `npm audit --audit-level=low` | 0 reported vulnerabilities |
| Git checks | `.env` and test artifacts ignored; `git diff --check` clean; changes prepared on `feature/core-02-accounts`; configured local credentials absent from Git-visible files |

Browser integration tests exercise a real server, PostgreSQL and captured SMTP messages. Coverage includes normalized duplicate registration, hashed passwords, unverified private access denial, invalid/expired/replayed verification and reset links, concurrent single-use claims, recovery response parity, reset/session invalidation, old/new inbox verification, password-change revocation despite a forged client flag, two-user profile reads/writes with forged identifiers, hostile origins, blocked unused auth routes, HttpOnly cookies, sign-out session replay, persistent throttling with spoofed headers, the SDK callback envelope/code redemption, UI lifecycle and cross-tab logout. Existing health/header/error-recovery checks remain covered.

Fixtures use a separate loopback `mochi_test` database, ports 3300 (browser) / 3101 (desktop), and a temporary ignored Electron user-data directory. Only test rate-limit rows are cleared between tests; the development database is not reset. Browser and desktop suites run sequentially. Playwright traces are disabled to avoid recording passwords/tokens; screenshots contain only fixture identities and are ignored. Desktop/profile and browser screenshots were visually inspected.

The final run corrected a session-observer race found by the UI test: delayed sign-in refreshes now preserve the current screen for an unchanged identity and discard superseded requests. An initial Windows compiler-cache failure cleared after removing generated compiler cache files; subsequent builds passed. Failed intermediate runs were not counted as successful checks.

DEC-38 follow-up: replaced the browser-only desktop entry with the existing shared registration/sign-in forms. The SDK remains in the main process; new IPC commands bound name/email/password lengths and reject injected ownership or verification fields. The Electron smoke registers a new fixture through the UI, rejects sign-in before verification, resends verification, consumes the captured email link through the same server verification endpoint, then signs in directly and checks the owning profile. It confirms no system-browser opening during registration/login, exercises recovery mail, signs out and switches to a different account through the optional PKCE path. No dependencies, schema/migration or credentials changed. The updated desktop sign-in screenshot was inspected at the ordinary window size.

## Limits and next scope

DEC-39 follow-up: Google tests verify provider discovery without secrets, restricted provider/scopes/ID-token requests, canonical Google callback URLs, basic identity scopes, OAuth PKCE, denied/cancelled callbacks, browser button navigation and the desktop auto-start page. Test server credentials are disposable and override any real local values. The desktop test waits for the asynchronous provider-availability check before inspecting the captured browser URL, then exercises the existing exchange with a verified fixture session. That is handoff evidence, not proof of real Google identity/consent. The user will add real credentials locally; see [Google setup and remaining validation](google-sign-in.md).

Desktop startup follow-up: after the user reported successful Google login accompanied by “Mochi couldn’t open”, startup was guarded with an instance lock before SDK/window initialization. The Windows smoke launches a second real Electron process with the same isolated user-data directory and a disposable protocol-callback argument. It verifies the primary receives the second-instance notification, the secondary exits with code zero, only one window remains, and subsequent account/PKCE/restart/logout checks still pass. OS protocol registration remains disabled in automation; this regression does not claim a real Google-provider round-trip.

- AC-19 is covered for the implemented account flows. AC-14 is currently demonstrated for profiles only: tasks, stickies, calendars, exports, background jobs and push subscriptions do not exist. Their owner constraints and two-user negative tests are required in the corresponding stories.
- The desktop test drives in-app registration/login and separately captures optional browser opening, redeeming the real PKCE code through the validated bridge. The browser test verifies the return link and code envelope. It deliberately disables OS protocol registration during automation; an actual installed-app protocol round-trip, signed distribution and macOS Keychain behavior remain unverified.
- The phone project is a Chromium viewport/device simulation. No physical iPhone, Safari or PWA installation was tested.
- GitHub Actions is configured for Linux database/mail/browser and Windows/macOS guest desktop checks. No remote run for this feature is claimed. Desktop CI without database/mail checks only the guest shell/security; full account integration was run locally on Windows.
- Auth limits use one conservative shared endpoint bucket until a trusted reverse proxy is configured. This resists spoofed forwarding headers but lets one caller temporarily exhaust the small application's shared budget. Public exposure needs trusted-proxy limits, wider registration-abuse controls, privacy/lifecycle readiness, real SMTP/domain configuration, receipt retention/cleanup, backups and operations review.
- No account export/deletion, calendar integration, task features, worker or production deployment was implemented. DESK-01's remaining tray/menu-bar lifecycle is the next proposed scope: currently closing the main window exits the app.

Official integration references reviewed: [Prisma adapter](https://better-auth.com/docs/adapters/prisma), [Next.js integration](https://better-auth.com/docs/integrations/next), [email/password](https://better-auth.com/docs/authentication/email-password), [rate limiting](https://better-auth.com/docs/concepts/rate-limit), [Electron integration](https://better-auth.com/docs/integrations/electron). Installed library source/types were also inspected for the actual callback envelope, secure-storage and token behavior.
