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

## Superseded decisions

| ID | Earlier interpretation | Replacement |
|---|---|---|
| DEC-31 | Scheduled time means due without automatic overdue; daily cutoff unresolved | Superseded by DEC-35 following the user's explicit timed/all-day clarification on 2026-11-29 |

## Proposed / open decisions

| ID | Status | Candidate / question | Blocks |
|---|---|---|---|
| DEC-12 | Proposed | Private per-user workspace; no collaboration in v1.0 | Authorization model |
| DEC-13 | Proposed | Email/password, verified email and reset via maintained auth library; select library and transactional email provider | Account implementation |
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

## Recording an approval

Add decision ID, date, approved choice, alternatives considered, rationale, affected requirements/files and migration impact (if applicable). Do not mark an item confirmed based on an agent suggestion alone. If replacing a decision, retain its history and link the replacement. CORE-01 evidence is recorded separately; outstanding domain/provider/platform spikes are not implicitly completed by it.
