# Product and architecture decisions

Status vocabulary: **Confirmed** = explicitly chosen by the user or directly requested; **Proposed** = recommendation requiring approval; **Open** = unresolved. This file records status, not duplicate requirements. Date of baseline: 2026-11-28.

## Confirmed

| ID | Decision | Rationale |
|---|---|---|
| DEC-01 | Name: Mochi | User selected it |
| DEC-02 | English interface | User selected English |
| DEC-03 | Windows and macOS desktop | Both selected |
| DEC-04 | Mobile PWA sufficient | Native mobile app not required |
| DEC-05 | Registration with separate private accounts; public self-registration supported | Required even for the expected initial audience of about two people; reaffirmed on 2026-11-29 |
| DEC-06 | Self-hosted VPS / Coolify | User selected deployment target |
| DEC-07 | Optional mascot toggle | User selected disable option |
| DEC-08 | Recurring daily/weekly/monthly tasks, multiple daily occurrences | Original request |
| DEC-09 | Synchronize calendars used in the default Windows and iPhone/MacBook calendar apps | User clarified target apps on 2026-11-29; underlying account providers remain unverified |
| DEC-10 | Desktop sticky notes with checkable tasks | Original request |
| DEC-11 | Phone and desktop push/reminders | Original request; platform guarantees subject to feasibility |
| DEC-13 | Better Auth with Prisma/PostgreSQL; verified email/password accounts, local Mailpit and configurable SMTP | User explicitly approved this approach for CORE-02 on 2026-11-29; production mail provider remains open |
| DEC-14 | Electron from the first usable milestone alongside a phone-accessible website | User selected Electron from the outset on 2026-11-29 instead of web-first delivery; detailed backlog and remaining stack still need approval |
| DEC-16 | Keep overdue by default; offer automatic skip for daily routines; defer automatic carry-forward | User approved this missed-task policy on 2026-11-29 |
| DEC-19 | Read-only external event synchronization first, two-way editing later; task export only by explicit opt-in | User approved this integration sequence on 2026-11-29; exact conflict/export lifecycle rules remain open |
| DEC-20 | TypeScript/React, Next.js website/API, PostgreSQL/Prisma, Tailwind/shadcn foundations, Electron desktop | User explicitly approved the proposed stack for CORE-01 on 2026-11-29; pinned versions are in manifests/lockfile; worker/job implementation remains later scope |
| DEC-29 | Electron desktop framework | User explicitly selected Electron instead of the Tauri proposal on 2026-11-29 |
| DEC-30 | Canonical workspace: `C:\Users\boldi\Documents\ChatGPT\mochi`; root guidance files and domain documents in `docs/` | User explicitly selected this workspace and layout on 2026-11-29 |
| DEC-32 | Initial stickies are ordinary windows with optional always-on-top | User selected this behavior on 2026-11-29; true desktop-layer behavior deferred |
| DEC-33 | Closing the main window keeps Mochi running in tray/menu bar; explicit Quit exits; desktop reminders require it to be running initially | User selected this lifecycle on 2026-11-29; no fully-quit desktop delivery requirement initially |
| DEC-34 | Flexible weekly/monthly tasks alongside fixed dates; completion satisfies that period only | User approved this recurrence behavior on 2026-11-29 |
| DEC-35 | Timed tasks become overdue after their due time; all-day tasks become overdue at the end of their local due day | User explicitly clarified on 2026-11-29; replaces the earlier DEC-31 interpretation |
| DEC-36 | Implement CORE-01 only: Electron + shared responsive UI, API, local database, secure desktop boundaries and development/build checks | User explicitly instructed “Initialise CORE-01 with the proposed stack” on 2026-11-29; no authorization for subsequent feature stories, deployment or external provider operations |
| DEC-37 | Implement CORE-02: registration, verification, login/logout, recovery, profile/email/password changes and account isolation | User explicitly requested continuation after the initial commit/push; initial desktop entry used browser PKCE and OS-encrypted sessions; DEC-38 adds in-app registration/sign-in; later stories and deployment remain outside scope |
| DEC-38 | Registration and email/password sign-in inside Electron; browser sign-in optional | User requested registration in the app itself on 2026-11-29; reuse the existing auth service, verification rules and OS-encrypted sessions; email confirmation/reset links remain web-based |
| DEC-39 | Google sign-in replaces the generic desktop browser sign-in option; keep email/password | User explicitly requested Google login on 2026-11-29 and will add the Google Cloud web client credentials to local .env; no automatic merging of existing accounts or calendar access |
| DEC-40 | Implement CORE-03: skippable account onboarding and saved timezone, week-start and date-format preferences across web/Electron | User explicitly requested CORE-03 on 2026-11-29 after CORE-02 was merged; tray lifecycle and task features remain later scope |
| DEC-41 | Implement CORE-04 task CRUD, including permanent deletion of a task and its history after confirmation | User authorized CORE-04, then explicitly selected permanent deletion instead of deferring it; implementation continued on 2026-11-30 |

## Superseded decisions

| ID | Earlier interpretation | Replacement |
|---|---|---|
| DEC-31 | Scheduled time means due without automatic overdue; daily cutoff unresolved | Superseded by DEC-35 following the user's explicit timed/all-day clarification on 2026-11-29 |

## Proposed / open decisions

| ID | Status | Candidate / question | Blocks |
|---|---|---|---|
| DEC-12 | Proposed | Private per-user workspace; no collaboration in v1.0 | Authorization model |
| DEC-15 | Proposed | Approve remaining fixed/completion-based and scheduled/count-only slot semantics; flexible weekly/monthly behavior confirmed separately in DEC-34 | Remaining recurrence semantics |
| DEC-17 | Proposed | Clamp short months, explicit leap/DST/timezone policy in recurrence spec | Scheduler |
| DEC-18 | Open | Identify the account provider(s) used in the default Windows and iPhone/MacBook calendar apps; neither Microsoft nor iCloud is confirmed by the app names | Calendar adapter selection and spike |
| DEC-21 | Open | Signing/notarization and release distribution; window behavior is confirmed in DEC-32 | Desktop distribution |
| DEC-22 | Proposed | Push to all enabled devices, optional quiet hours defer policy, minimal notification content | Notifications |
| DEC-23 | Open | PWA supported browser/OS matrix and offline mutation scope; native desktop push transport | Platform spike |
| DEC-24 | Proposed | Cozy theme, semantic tokens, mascot artwork and interaction direction; light-first, dark later | Design |
| DEC-25 | Open | VPS sizing, backup destination, retention, recovery targets, monitoring, email and domain | Deployment |
| DEC-26 | Open | Terms/privacy/legal review, public launch vs beta, business model, support/abuse policy and admin powers | Public launch |
| DEC-27 | Proposed | JSON data export with version; account deletion retention policy to approve | Account lifecycle |
| DEC-28 | Proposed | Performance targets and sync latency goals, not SLAs | Quality gates |

## Recorded approvals

- 2026-11-29 — DEC-29: Electron replaces the Tauri desktop proposal, following the user's explicit framework preference. Affects STK-01, PLT-04/05, PROJECT.md, architecture.md, integrations.md and this decision log. No implementation or migration is authorized by this decision; the other DEC-20 stack choices remain proposed.
- 2026-11-29 — DEC-30: The user selected `C:\Users\boldi\Documents\ChatGPT\mochi` as the canonical project directory and approved copying the eleven Markdown files into the requested root/`docs/` layout. This supersedes using the flat `D:\sajat-cuccok\mochi` documentation package as the working location. Affects PROJECT.md, README.md and this decision log; no application initialization or migration is authorized.
- 2026-11-29 — DEC-09 clarification: The user wants synchronization with the default Windows calendar app and the default Apple Calendar app on iPhone/MacBook. The user does not yet know the underlying account providers; DEC-18 stays open. Affects CAL-03/04, PROJECT.md, requirements.md, integrations.md, roadmap.md and this decision log. Provider choice, detailed write/conflict policies and universal calendar compatibility are not approved by this clarification.
- 2026-11-29 — DEC-14 replaces the proposed web-first sequence: develop Electron from the first usable milestone alongside a phone-accessible website, using shared UI/domain code and an independently hosted backend as the candidate architecture. Affects PROJECT.md, architecture.md and roadmap.md. Detailed stack, story scope and application initialization are not approved by this platform-order decision alone; no migration impact.
- 2026-11-29 — DEC-16/31/34: Earlier recorded interpretation: due rather than automatic overdue at a scheduled time, keep-overdue by default, optional automatic skip for daily routines, deferred automatic carry-forward, and flexible weekly/monthly periods alongside fixed dates. The DEC-31 timing interpretation is superseded by DEC-35 below; DEC-16/34 remain in effect. Affects PROJECT.md, requirements.md, recurrence.md, design-system.md and roadmap.md; no migration impact.
- 2026-11-29 — DEC-32/33: The user selected ordinary sticky windows with optional always-on-top, main-window close to tray/menu bar, explicit Quit to exit, and running-app-only desktop reminders initially. Affects PROJECT.md, requirements.md, integrations.md and roadmap.md. Replaces the open desktop-layer/fully-quit behavior questions for the initial release; signing and notification transport remain open; no migration impact.
- 2026-11-29 — DEC-19/05: The user approved read-only external event sync before two-way editing, explicit opt-in task export, and registration with separate accounts for an expected initial audience of about two people. Affects PROJECT.md, requirements.md, integrations.md and roadmap.md. Public launch timing, conflict policies and provider selection remain open; no migration impact.
- 2026-11-29 — DEC-35 replaces DEC-31: The user clarified that a task with a specific due time becomes overdue after that time, while an all-day task becomes overdue when its local due day ends. At the exact timed due instant it is due; once that instant has passed it is overdue. All-day overdue begins at the next local midnight. Keep-overdue and optional skip policies remain unchanged; becoming overdue alone does not skip an occurrence. Affects PROJECT.md, requirements.md (AC-24), recurrence.md, data-model.md and design-system.md. No migration impact because no application/schema exists.

The user approved DEC-20/36 on 2026-11-29, following Electron's earlier selection instead of Tauri. Implemented npm workspaces for web, desktop, shared UI/contracts and server-only database access. Vite builds the bundled React desktop renderer; it does not replace the selected Next.js website/API. The local migration establishes an empty PostgreSQL baseline without account/task tables. See [CORE-01 evidence](core-01-verification.md). Affected files: PROJECT.md, README.md, architecture.md, data-model.md, roadmap.md, manifests, application/config/test files. Later account/recurrence/integration choices remain open; no production migration or deployment approved.

2026-11-29 — DEC-13/37: the user authorized CORE-02 and selected Better Auth with the existing Prisma/PostgreSQL stack, a local email inbox and configurable SMTP. Added library account/session/verification/rate-limit models plus hashed one-use email receipts in additive migration `20261129000200_accounts`; the existing baseline remains unchanged. Implemented web and Electron account flows and owner-derived profile access. Alternatives were leaving the auth-library choice open or building custom auth; custom cryptography was excluded by the engineering rules. Affects AUTH-01–06/13/16, SYS-01, README, architecture, data model, roadmap, source/config/tests and [CORE-02 evidence](core-02-verification.md). The two-user account API is tested; isolation for future tasks/calendars/jobs remains an acceptance obligation when those entities exist. No production migration, public release, real SMTP provider, commit or push is authorized by this approval.

2026-11-29 — DEC-38: following the user's request to register inside the app, Electron now reuses the shared registration/sign-in forms through explicit bounded main-process IPC commands. Verification, resend, recovery and rate limits use the existing Better Auth server; the optional browser PKCE route remains available. This replaces the browser-only desktop entry described in the original CORE-02 implementation. Affects AUTH-01–04, shared UI/contracts, Electron account adapter/validation, verification tests and account documentation. No dependency, schema/migration, provider or deployment change is required.

2026-11-29 — DEC-39: the user requested Google login in place of the generic browser disclosure. Implemented a shared Google button, server-only provider configuration, restricted Google callback/initiation routes, canonical-origin return handling and Electron PKCE browser handoff. Existing email/password flows remain; account linking stays disabled. Reuses the Account schema, with library-encrypted provider tokens; no schema/migration or new dependency. Applies to AUTH-10 and related identity/isolation checks. The user will supply credentials locally; real consent/provider exchange and deployment are not claimed. See [Google setup](google-sign-in.md).

2026-11-29 — DEC-40: implements AUTH-12, SYS-05, PLT-01/08 and AC-15. Reuses the shared account UI and verified owner context; adds an owner-keyed `UserSettings` table through additive migration `20261129000300_settings` and bounded settings IPC. Saving or skipping records completion without example data or provider operations. Implementation defaults are the device's named timezone (UTC fallback), Monday and DD/MM/YYYY; these are editable defaults, not newly mandated product rules. Supports Sunday/Monday and DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD; the preview uses conventional 12-hour time for month-first, 24-hour otherwise. Settings remain explicit when travelling and reload from the server in other clients. This does not decide recurrence/DST scheduling behavior or authorize later stories, deployment or publication. See [CORE-03 evidence](core-03-verification.md).

2026-11-30 — DEC-41: delivers TSK-01/03/05/06/08/10/11, with owner-derived task/category operations and one pending one-off occurrence per task. The user explicitly chose permanent task/history deletion with confirmation over archive-only delivery. Archive preserves occurrence identity; permanent deletion cascades the current occurrence records and removes the task ID/content fingerprint from the creation receipt. The remaining content-free tombstone prevents a delayed creation retry from resurrecting a deleted task. Additive migration `20261129000400_tasks` leaves earlier migrations/account data unchanged. Implementation choices include 30-row pages, newest/priority/title sorting, 5,000 retained tasks, 200 categories, title/notes bounds and explicit rejection of ambiguous/nonexistent one-off local times using server-only Temporal 0.5.1. These are implementation defaults/limits, not approval of DEC-17's recurrence policy. Completion, recurrence, My Day task sections, reminders, calendar export and subsequent stories remain outside this approval. See [CORE-04 evidence](core-04-verification.md).

2026-12-10 — TSK-04 (one-off slice): the user authorized marking tasks done and undoing it, with the mascot cheer on completion. Additive migration `20261210000500_task_completion` allows `completed` occurrences with a required completedAt. A `complete-task` command names only the task and the wanted done state; it is owner scoped, idempotent and leaves the task version unchanged. Completed tasks stay in Active, ticked and labelled Done, and a Status filter shows to-do or done tasks. Recurrence, completion history (TSK-13), My Day and reminders remain outside this approval. See [TSK-04 evidence](tsk-04-verification.md).

2026-12-10 — CORE-06 My Day (one-off slice): the user authorized a populated My Day following the approved concept board. A read-only `my-day` command computes today from the saved timezone on the server (never a client clock) and returns today's one-off tasks, done or not, plus pending tasks due before today ("Still waiting for you"), each capped at 100 with an overdue total. Today is grouped Morning (before 12:00), Afternoon (before 17:00), Evening and Any time today (DSH-06). Quick add creates an all-day task for today. A `reschedule-task` command ("Do today") changes only the date, keeps the local time and timezone, needs the current version and increments it (TSK-15, date only). The connection panel and welcome note are removed from My Day. Flexible weekly tasks, upcoming events, editing from My Day and recurrence remain outside this approval. See [CORE-06 evidence](core-06-verification.md).

2026-12-10 — PLT-06 / SYS-06 look settings: the user authorized a Settings switch to hide the Mochi mascot and an appearance choice of light, dark or match this device. Both are account settings in `UserSettings` (additive migration `20261210000700_look_settings`), saved at once from a new **Appearance** tab and applied on every client when its settings load (AC-16). Hiding Mochi keeps the small brand logo, since it is the app's mark rather than a reaction. Custom themes (SYS-07) remain later scope.

## Recording an approval

Add decision ID, date, approved choice, alternatives considered, rationale, affected requirements/files and migration impact (if applicable). Do not mark an item confirmed based on an agent suggestion alone. If replacing a decision, retain its history and link the replacement. CORE-01 evidence is recorded separately; outstanding domain/provider/platform spikes are not implicitly completed by it.
