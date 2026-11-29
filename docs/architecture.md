# Architecture — foundation and candidate feature design

Status: CORE-01 and its supporting stack are approved and implemented locally (DEC-20/36), with Electron from the outset alongside browser access (DEC-14/29). Feature behavior, worker design and unresolved platform/operations targets remain proposed (DEC-23/25/28). Manifests/lockfile pin the foundation versions. See README and core-01-verification.md for commands, results and limits; this is not a tested production deployment.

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
| Auth | Maintained auth library + transactional mail | Library and mail provider open; no custom crypto |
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

Implemented CORE-01 workspaces: `apps/web` (Next.js/API), `apps/desktop` (Electron main/preload + Vite-bundled React frontend, not a Next.js server), `packages/api-contracts`, `packages/ui` and `packages/db`. `apps/worker` and `packages/domain` remain later additions when domain rules/jobs exist. Desktop does not connect to the database; the foundation exposes public liveness/readiness only, with authentication/private endpoints deferred to CORE-02. Shared domain will be pure TypeScript where feasible; provider SDKs and credentials stay server-side. Do not share server-only modules into client bundles. Use a single authoritative implementation of write rules on server.

The desktop bundle is served through a restricted secure `mochi://app` protocol. Main-frame IPC exposes only typed runtime information, validates the sender and accepts no arguments. The renderer has context isolation, OS sandboxing and Node integration disabled; permissions, untrusted navigation and popups are denied. Production renderer CSP restricts scripts to bundled resources and API connections to the configured origin. Web authentication, credential storage and future notification permissions still require their own stories.

Electron is the desktop client, not the phone website's host. Build the responsive web UI and desktop renderer from shared components, served through their respective entry points. The web/API, worker and database run independently on the VPS so phone access and server jobs continue when the desktop application is closed or quit. The first usable milestone includes Electron and browser access; native sticky windows and notifications follow the story dependencies in the roadmap.

## API contract outline (proposal)

Versioned `/api/v1` routes: tasks CRUD/archive; occurrences date-range query, complete/undo/skip/reschedule; categories; local events; notes and layouts; notification subscriptions/reminders; calendar connections and sync status; settings; account export/deletion. Exact paths, payloads and HTTP semantics need approved contract. Use validated request/response schemas, pagination, bounded date ranges, UTC instants plus local calendar intent, consistent error shape (code/message/requestId). Use idempotency keys for retryable mutations, owner-scoped versions for stale edits, and 409-style conflict responses where appropriate. No user-supplied owner ID grants access. For unrelated private IDs use a consistent non-disclosing denial policy.

## Sync and offline

Server DB is authoritative. After writes return updated entity/version; invalidate relevant query caches. Start with polling/refetch on focus and after mutations; investigate SSE or WebSocket if needed to meet proposed 5-second target. Do not claim real-time before measuring. Offline read/cache and mutation queue are later scope; initially report disconnected state and reject unconfirmed writes gracefully. If added, queue account-scoped commands with idempotency keys and base versions, reconcile in order, surface conflicts and purge cache/queue on logout. Never cache private API responses across accounts.

## Security and privacy

- Every query and mutation, background job, subscription, integration and export uses authenticated owner context. Validate ownership on nested references, not just primary ID. Test with two users and forged IDs.
- Secure sessions and cookies on web (HttpOnly, Secure, appropriate SameSite); CSRF protections for cookie-based mutations. Desktop auth design needs secure browser-based sign-in/token exchange and OS secure storage; no credentials in URL/logs. Rotate/revoke sessions and verify redirect allowlists.
- Use maintained password hashing and reset/verification flows, short-lived one-use tokens, rate limits and generic recovery responses. No home-grown cryptography.
- Encrypt external tokens/app passwords at rest with managed key separation; rotate keys and restrict access. Never expose provider credentials to frontend. Validate provider callback state/PKCE as applicable. Prevent SSRF by limiting provider endpoints and redirects; sanitize imported rich text and user notes if rendered as markup.
- Bound uploads (if added), text lengths, recurrence horizon, list pagination, push subscriptions and sync concurrency. Least privilege for DB, worker, admin and service accounts.
- Public launch requires data retention/deletion policy, privacy notice, abuse handling, contact channel and legal review. Do not claim compliance based only on architecture. Admins cannot browse private tasks by default.

## Deployment and operations

Coolify candidate services: HTTPS reverse proxy, web/API, worker, PostgreSQL on private network and persistent volume; optional Redis only if approved. Store environment secrets in deployment secret manager; provide `.env.example` names only after scaffold. Separate dev/staging/prod DBs and provider credentials. Use migrations as a controlled release step with backup and rollback plan (forward-fix for irreversible migrations). Health/readiness endpoints, graceful worker shutdown, bounded retries/backoff and dead-letter/reconciliation. Backups encrypted off-host; test restore in isolated environment. Define RPO/RTO, retention and monitoring thresholds before launch. Monitor job lag, error rates, sync failures, storage, delivery attempts and service uptime; redact personal text and provider payloads. Do not put DB or Redis on public ports.

## Verification spikes and quality

See roadmap phase 0 and integrations for concrete provider/device tests. Test architecture via domain unit tests, real PostgreSQL integration tests (unique keys, ownership, transactions), adapter contract tests, web E2E and real-device desktop/PWA smoke tests. Candidate targets: main views <2 s on documented dataset/network; online cross-device update within 5 s; not guaranteed. Verify actual load and recovery time. Record results in decisions log, including rejected approaches.
