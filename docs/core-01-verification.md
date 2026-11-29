# CORE-01 verification

Date: 2026-11-29. Scope approved by the user in DEC-20/36. Environment: Windows, Node.js 24.12.0, npm 11.21.2, Docker Desktop Linux containers. This record reports local execution only.

Historical foundation record: statements about absent accounts/private endpoints describe CORE-01. Current account implementation and verification are in [CORE-02](core-02-verification.md).

## Implemented

- npm workspaces: Next.js website/API, Electron main/preload + bundled React renderer, shared UI/contracts and server-only Prisma entry point.
- Responsive foundation screen with a real health check, loading/failure/retry states, semantic theme tokens and a source-owned shadcn-style button. Visual direction remains provisional.
- Restricted desktop protocol, main-frame IPC validation, context isolation, OS renderer sandbox, disabled renderer Node integration, restrictive production CSP and permission/navigation/popup denial.
- Isolated loopback PostgreSQL development service with random ignored credentials, persistent volume, Prisma client/configuration and non-destructive empty-schema baseline migration.
- Setup/build/check scripts, browser/desktop smoke tests, CI configuration and secret/build-output exclusions.

## Checks actually executed

| Check | Result |
|---|---|
| Dependency install and `npm ls --depth=0` | Passed; no invalid direct dependencies |
| `npm run setup` | Created ignored local environment without printing credentials |
| Docker Compose configuration and database startup | Passed; database healthy on loopback port 54329 |
| `npm run db:migrate` | Baseline applied successfully to mochi_dev |
| `npm run db:check` | PostgreSQL query succeeded through Prisma |
| `npm run check` | Prisma validation, ESLint, TypeScript across tools/workspaces and all 7 focused tests passed |
| `npm run build` | Next.js and Electron main/preload/renderer production builds passed |
| `npm run test:web` | All 6 tests passed across desktop and phone-sized Chromium projects |
| `npm run test:desktop` | Hidden Windows Electron window connected to the real isolated Next.js API; restricted bridge, OS sandbox and popup denial passed |
| `npm run dev` | Combined Next.js, Vite and hidden Electron startup verified; health/readiness/renderer endpoints returned 200; test run stopped afterwards |
| Normal Windows launcher follow-up | User reported browser-only startup. Electron was running without a visible main window because the launcher passed windowsHide=true. Changed it to false; syntax/targeted lint passed, and a fresh launch showed a Mochi window with a nonzero native window handle while reusing the running API/renderer. The original hidden smoke test did not cover visible startup. |
| Window sizing follow-up | Shared CSS now adapts spacing to viewport height/width. A one-off Chromium check against the running development website passed at 1104×755, 1024×700, 900×600, 800×600, 1440×900, 390×844 and 360×640: no horizontal/vertical overflow, footer and connection control in view, and connection retry successful. Updated screenshots inspected under test-results/layout/. Content is not hidden or globally scaled to force a fit. |
| `npm audit` | 0 reported vulnerabilities in the final installed dependency tree |
| Ignore checks | Local credentials, dependencies, generated Prisma client and build output excluded from Git |

Browser and desktop screenshots were inspected locally and remain ignored under test-results/. Tests cover renderer origins, asset traversal, API URL restrictions, production renderer CSP, local migration targeting, response validation and CORS. This is not a full security audit.

The initial audit identified an Effect advisory through Prisma tooling. A scoped override pins @prisma/config's Effect dependency to 3.22.1; subsequent Prisma generation/migration/checks passed and the final audit reported no advisories. Review the override when upgrading Prisma. ESLint 10 with compatible TypeScript/React Hooks tooling avoids the incompatible peer requirements in the current Next.js ESLint preset.

## Limits and follow-up

- No remote GitHub Actions run, macOS execution, signed installer, notarization or update distribution has been verified. The workflow is configured, not evidence of those platforms passing.
- No real-phone Safari/PWA installation, notification permission or push tests have run. Phone-sized Chromium tests provide layout coverage only.
- No accounts, task models, recurrence rules, provider credentials or private endpoints exist. Account isolation tests belong to CORE-02 and later owner-scoped entities.
- Tray lifecycle and stickies remain DESK-01/02; the foundation shell exits when its windows close.
- No worker, production VPS deployment, backup/restore, load testing or public-launch hardening has run. Local persistence is not a backup.
- Empty-baseline success does not settle the proposed logical data model.

Sandboxed loopback database access failed; repeating the migration/query with the required host permission passed. The first desktop automation launch using a package-directory entry failed; launching its compiled CommonJS main entry passed. Neither failure was treated as successful verification.
