# Architecture — foundation and candidate feature design

Status: CORE-01–04 are approved and implemented locally (DEC-13/20/36/37/40/41), with Electron from the outset alongside browser access (DEC-14/29). Later feature behavior, worker design and unresolved platform/operations targets remain proposed (DEC-23/25/28). Manifests/lockfile pin versions. See README and the CORE-01–04 verification records for commands, results and limits; this is not a tested production deployment.

## Candidate technology choices

| Layer | Candidate | Reason / alternative |
|---|---|---|
| Web and API | Next.js, React, TypeScript | Familiar stack; use server-side authorization and versioned API usable by non-web clients |
| UI | Tailwind CSS, shadcn/ui | Shared tokens and accessible primitives |
| Database / ORM | PostgreSQL, Prisma | Transactions, uniqueness, relational ownership; consider SQL for specialized constraints |
| Client state | Local React state; TanStack Query when needed | Server cache separate from UI state; Zustand only for demonstrated complexity |
| Desktop | Electron + shared React UI | Confirmed framework (DEC-29); window and tray behavior require platform validation |
| Mobile | PWA | Confirmed product choice; service worker, manifest, Web Push |
| Scheduler | Separate worker, durable PostgreSQL jobs/outbox | Minimize infrastructure; BullMQ/Redis alternative after measured need |
| Calendar | CalDAV and Microsoft Graph adapters | Validate account compatibility and permitted operations |
| Recurrence | Timezone-aware date library, RRULE where appropriate + custom domain rules | Fixed and completion-based semantics differ |
| Auth | Better Auth + Prisma adapter, Nodemailer SMTP; local Mailpit | Approved DEC-13; library hashing/session/PKCE implementation; production email provider open |
| Deployment | Containers on Coolify VPS | Confirmed; exact infrastructure open |

## Boundaries

```mermaid
flowchart TD
  W[Web / PWA] --> API[Authenticated API]
  D[Electron desktop app] --> API
  API --> DB[(PostgreSQL)]
  API --> O[Durable jobs / outbox]
  O --> J[Worker]
  J --> DB
  J --> C[Calendar adapters]
  J --> P[Push delivery adapters]
  J --> M[Transactional email]
```

Implemented workspaces: `apps/web` (Next.js/API), `apps/desktop` (Electron main/preload + Vite-bundled React frontend, not a Next.js server), `packages/api-contracts`, `packages/ui` and `packages/db`. `apps/worker` and `packages/domain` remain later additions when domain rules/jobs exist. Desktop does not connect to the database. Public liveness/readiness and library auth routes accompany the private owner-derived account API. Shared domain will be pure TypeScript where feasible; provider SDKs and credentials stay server-side. Do not share server-only modules into client bundles. Use a single authoritative implementation of write rules on server.

The desktop bundle is served through a restricted secure `mochi://app` protocol. Main-frame IPC exposes typed runtime information and allowlisted, bounded account commands, validates the exact sender/frame and rejects extra fields. The renderer has context isolation, OS sandboxing and Node integration disabled; permissions, untrusted navigation and popups are denied. Production renderer CSP restricts scripts to bundled resources and API connections to the configured origin. Session cookies remain in the main process; account responses expose only sanitized profile/status data. Submitted credentials cross the bounded renderer-to-main command for their request and are not persisted. Future notification permissions require their own story.

## Implemented account boundary (CORE-02)

Better Auth owns password hashing, sessions, reset tokens and Electron PKCE/state checks. Email verification is required before private account access. Web sessions use HttpOnly, SameSite=Lax cookies, Secure outside loopback development; cookie caching is disabled so revocation takes effect on the next request. Sessions last seven days; sensitive email changes require a fresh session. Password resets revoke all sessions; password changes revoke other sessions. Profile updates accept only a bounded name and derive the target user from the verified session. No owner ID is accepted. Email changes require approval from the old inbox followed by verification of the new address.

Only required library endpoints are exposed under `/api/auth`; arbitrary user update/delete/session administration and social providers other than Google are not exposed. `/api/v1/account` returns or patches the current profile; `/api/v1/account/verify-email` consumes a hashed, expiry-checked receipt before invoking the library's signed-token validation. Verification/reset emails use fragment links so tokens are not included in HTTP access logs; the UI clears the fragment and submits tokens in request bodies. Receipts make verification single-use, including concurrent attempts. Mailpit captures local email; real delivery requires configured SMTP with TLS outside local development. Expired auth-receipt cleanup/retention and durable mail retries belong to operations work.

Electron provides registration and email/password sign-in directly in the app (DEC-38), using the shared forms and bounded IPC commands to the existing main-process auth SDK. Credentials are used transiently for the request; only the SDK's encrypted session strings are persisted. Verification/resend/recovery remain server-enforced; email confirmation and reset links open the website. The SDK response and session tokens never cross into the renderer.

Google sign-in replaces the generic browser option (DEC-39): the main process opens a fixed Google-start page with library-generated PKCE/state parameters; that page starts Google OAuth on the canonical website origin. The server fixes the post-login return URL and validates desktop parameters, accepts only the Google browser callback, and rejects client ID-token/scopes/provider overrides. Better Auth validates provider state/code/identity and encrypts stored provider tokens. Only basic OpenID/email/profile scopes and online access are requested. Automatic account linking remains disabled, including for a matching existing password-account email. See [Google setup](google-sign-in.md) for credentials and identity limitations.

The Google callback's standard one-use authorization-code query is excluded from Next.js development request logs. Hosting/access-log configuration must similarly redact callback queries before production.

The desktop return exchanges a five-minute PKCE-bound code via `com.mochitracker.app://auth/callback`, with manual code troubleshooting shown only after starting Google sign-in. Better Auth's Electron SDK encrypts persisted session strings through Electron safeStorage; if OS encryption is unavailable it retains sessions only in memory. A restart round-trip is tested on Windows. Its generic IPC bridges and avatar proxy are disabled; Mochi supplies its own sender-checked bridge. Real Google consent/code exchange, packaged protocol registration, macOS Keychain/signing and tray lifecycle still need target-platform checks.

Desktop startup acquires Electron's single-instance lock before SDK/protocol/window initialization. A secondary callback launch notifies the running process and exits without scheduling window creation or the startup-error dialog; the primary instance retains the SDK's authenticated deep-link handling.

Mutation routes require an exact trusted Origin and JSON bodies. Auth requests are size-bounded. Better Auth's database-backed auth rate limits persist across server restarts; forwarding headers supplied by clients are overwritten with a shared conservative bucket. This avoids trusting a spoofed IP but means one caller can temporarily exhaust the small application's shared endpoint budget (10 sign-in/sign-up attempts per minute, 5 recovery/resend/email-change attempts, 20 receipt verifications). The versioned verification route delegates to a library plugin endpoint through that same HTTP pipeline. A trusted reverse-proxy configuration and broader abuse controls are required before public exposure. Configure exact extra web origins deliberately; no wildcard origins or private response caching.

Actual account evidence and remaining AC-14 obligations are in [CORE-02 verification](core-02-verification.md). CORE-04 adds task/category/occurrence ownership checks and tests; calendar, sticky, export, job and push entities remain unimplemented and require their own isolation tests.

Electron is the desktop client, not the phone website's host. Build the responsive web UI and desktop renderer from shared components, served through their respective entry points. The web/API, worker and database run independently on the VPS so phone access and server jobs continue when the desktop application is closed or quit. The first usable milestone includes Electron and browser access; native sticky windows and notifications follow the story dependencies in the roadmap.

## API contract outline (proposal)

### Implemented task boundary (CORE-04)

`POST /api/v1/tasks` accepts a strict versioned command union for task list/read/create/edit/archive/restore/delete and category list/create/edit. The server derives the owner from the verified session for every command, requires an exact trusted Origin and JSON, bounds streamed bodies to 24 KiB, and returns no-store sanitized DTOs. Read/search commands also use POST so private search text stays out of request URLs. Lists have 30-row pages and bounded filters; no arbitrary endpoint, owner or include/select payload is accepted.

The service centralizes text/date/reference checks, scoped reads, optimistic versions, category-owner validation, mutations and create-request deduplication. Composite database FKs reinforce task/category/occurrence ownership. Owner mutation locks make duplicate commands and limit checks atomic. Creates are retried with a stable client command UUID; changing its original payload returns conflict. Edits use versions and return 409 when stale; the UI preserves the draft until explicit reload. Confirmed permanent deletion removes task/occurrence content and leaves only a content-free command tombstone, so a delayed retry cannot resurrect it. Shared categories are not deleted.

The server-only `@js-temporal/polyfill` 0.5.1 resolves one-off timed dates with reject disambiguation. All-day dates remain separate from instants. This is a conservative one-off input guard, not approval or implementation of recurrence/DST scheduling policy. A task's stored timezone does not automatically change with account preferences.

Electron reuses bounded `tasks` IPC through its existing sender-validated account bridge and main-process cookie. Only fixed commands are forwarded to the task endpoint; the shared renderer validates task-result DTOs. Shared React/Radix task dialogs and list UI run in both clients, with account-keyed state, focus return, delete confirmation, loading/error/empty states and plain-text notes. Task writes are confirmed by the server before UI success; offline mutations/live cross-device updates are deferred to SYNC-01. Completion, recurrence, reminders and My Day task aggregation remain later scope.

CORE-03 implements `/api/v1/settings`: GET returns the verified owner's preferences or null without writing; PUT accepts only timezone, weekStart and dateFormat. An exact trusted Origin, JSON content type, streamed 2 KiB body limit and shared strict schema protect writes. Server authorization derives the owner; atomic upserts preserve the original onboarding completion time. Responses are uncached and expose only the preference fields and completion date. Electron uses bounded `get-settings`/`save-settings` IPC with its main-process session; no arbitrary endpoints or owner IDs. Shared forms save or skip onboarding without creating domain data. Initial device timezone is only a suggestion; saved settings do not change automatically on travel. Other clients pick up changes on reload; live preference synchronization is deferred to SYNC-01. Formatting helpers use named-zone Intl date/time formatting independently of UI language; they are not a recurrence engine.

Versioned `/api/v1` routes: tasks CRUD/archive; occurrences date-range query, complete/undo/skip/reschedule; categories; local events; notes and layouts; notification subscriptions/reminders; calendar connections and sync status; settings; account export/deletion. Exact paths, payloads and HTTP semantics need approved contract. Use validated request/response schemas, pagination, bounded date ranges, UTC instants plus local calendar intent, consistent error shape (code/message/requestId). Use idempotency keys for retryable mutations, owner-scoped versions for stale edits, and 409-style conflict responses where appropriate. No user-supplied owner ID grants access. For unrelated private IDs use a consistent non-disclosing denial policy.

## Sync and offline

Server DB is authoritative. After writes return updated entity/version; invalidate relevant query caches. Start with polling/refetch on focus and after mutations; investigate SSE or WebSocket if needed to meet proposed 5-second target. Do not claim real-time before measuring. Offline read/cache and mutation queue are later scope; initially report disconnected state and reject unconfirmed writes gracefully. If added, queue account-scoped commands with idempotency keys and base versions, reconcile in order, surface conflicts and purge cache/queue on logout. Never cache private API responses across accounts.

## Security and privacy

- Every query and mutation, background job, subscription, integration and export uses authenticated owner context. Validate ownership on nested references, not just primary ID. Test with two users and forged IDs.
- Secure sessions and cookies on web (HttpOnly, Secure, appropriate SameSite); CSRF protections for cookie-based mutations. CORE-02 implements in-app email/password auth, optional desktop browser PKCE exchange and OS-encrypted storage; verify packaged protocol registration and macOS behavior before distribution. Keep passwords/session credentials out of URLs/logs and rotate/revoke sessions.
- Use maintained password hashing and reset/verification flows, short-lived one-use tokens, rate limits and generic recovery responses. No home-grown cryptography.
- Encrypt external tokens/app passwords at rest with managed key separation; rotate keys and restrict access. Never expose provider credentials to frontend. Validate provider callback state/PKCE as applicable. Prevent SSRF by limiting provider endpoints and redirects; sanitize imported rich text and user notes if rendered as markup.
- Bound uploads (if added), text lengths, recurrence horizon, list pagination, push subscriptions and sync concurrency. Least privilege for DB, worker, admin and service accounts.
- Public launch requires data retention/deletion policy, privacy notice, abuse handling, contact channel and legal review. Do not claim compliance based only on architecture. Admins cannot browse private tasks by default.

## Deployment and operations

Coolify candidate services: HTTPS reverse proxy, web/API, worker, PostgreSQL on private network and persistent volume; optional Redis only if approved. Store environment secrets in deployment secret manager; provide `.env.example` names only after scaffold. Separate dev/staging/prod DBs and provider credentials. Use migrations as a controlled release step with backup and rollback plan (forward-fix for irreversible migrations). Health/readiness endpoints, graceful worker shutdown, bounded retries/backoff and dead-letter/reconciliation. Backups encrypted off-host; test restore in isolated environment. Define RPO/RTO, retention and monitoring thresholds before launch. Monitor job lag, error rates, sync failures, storage, delivery attempts and service uptime; redact personal text and provider payloads. Do not put DB or Redis on public ports.

## Verification spikes and quality

See roadmap phase 0 and integrations for concrete provider/device tests. Test architecture via domain unit tests, real PostgreSQL integration tests (unique keys, ownership, transactions), adapter contract tests, web E2E and real-device desktop/PWA smoke tests. Candidate targets: main views <2 s on documented dataset/network; online cross-device update within 5 s; not guaranteed. Verify actual load and recovery time. Record results in decisions log, including rejected approaches.
