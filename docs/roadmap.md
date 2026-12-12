# Delivery roadmap and initial backlog

Status: Electron and phone-accessible web delivery from the first usable milestone is confirmed (DEC-14). CORE-01–04 are explicitly authorized and implemented locally (DEC-20/36/37/40/41). CORE-02 merged through PR #1 with passing remote Linux/web/database and Windows/macOS desktop checks; CORE-03/04 remote checks remain pending. Subsequent story scope/order, priorities and estimates remain proposed. Phase 1 is core MVP, not v1.0. All MUST requirements in requirements.md must be delivered or explicitly descoped before v1.0. Dependencies are ordered by risk; spikes can overlap design. This roadmap does not authorize additional implementation.

## Phase 0 — Discovery and approval

Approve decisions, priority baseline, recurrence semantics and architecture; design primary flows. Run spikes before committing to stack or platform promises.

| Story | Scope | Acceptance / exit |
|---|---|---|
| SPIKE-01 | REC, NFR-04 | Pure recurrence prototype passes proposed matrix including DST, month-end, duplicate generation; record open differences |
| SPIKE-02 | CAL-03/04/06 | Identify and test the actual authorized account provider(s) used in the default Windows and iPhone/MacBook calendar apps; record read/write, conflict, recurrence and revocation capabilities using disposable data |
| SPIKE-03 | STK, PLT-04/05 | Windows/macOS independent window, pin, tray, layout and distribution feasibility documented |
| SPIKE-04 | NTF, PLT-02/03 | iOS/Android PWA closed-page push and desktop notification states tested; fallback recorded |
| SPIKE-05 | AUTH, NFR-02/13/14/15 | Auth library and desktop sign-in options, tenant isolation approach, job persistence and VPS deployment plan reviewed |
| DESIGN-01 | PLT-01/06/07, DSH | Figma flows and semantic tokens reviewed, including mascot toggle and accessibility states |

Exit per dependent story: user approves the relevant decisions and acceptable platform limits. Account-provider identification blocks calendar discovery/integration, not the Electron/web foundation. If a spike fails, resolve scope rather than hiding it. Spike code only on explicit authorization.

## Phase 1 — Electron and web core MVP

| Story | Requirements | Acceptance |
|---|---|---|
| CORE-01 Foundation | STK-01, PLT-01/04, NFR-03/07/08/13/15 | Approved stack scaffold includes Electron and responsive web entry points, shared UI/contracts, independently hosted API, isolated dev DB, migrations and CI checks; secrets excluded |
| CORE-02 Account | AUTH-01–06/10/13/16, SYS-01 | Register/verify/login/recover; two-user API isolation; Google sign-in extension approved in DEC-39; AC-14/19 |
| DESK-01 | STK-01/11, PLT-04 | Windows/macOS Electron core UI authenticates securely; main-window close keeps tray/menu bar running; explicit Quit exits; logout clears local private state; AC-25 |
| CORE-03 Settings/onboarding | AUTH-12, SYS-05, PLT-01/08 | Implemented locally: skippable setup; owner-scoped timezone/week/date preferences; shared formatting and repeat-visit persistence; AC-15 |
| CORE-04 Task CRUD | TSK-01/03/05/06/08/10/11 | Implemented locally: undated/all-day/timed one-off tasks; category/colour/icon, priority, notes; edit/search/filter/sort/page; archive/restore; confirmed permanent task/history deletion; owner validation and failure states |
| CORE-05 Recurrence | TSK-02/04/13, REC-01–08/11–13 | Independent daily slots, flexible periods, completion-based next, missed policy and history; AC-01–05/12; implement in smaller slices |
| CORE-06 My Day | DSH-01–05, TSK-15 | Today, overdue and flexible sections; quick add; reschedule; AC-21; upcoming events section populated when calendar available |
| CORE-07 Account lifecycle | AUTH-07/08/14, SYS-08 | Export only owned data, revoke sessions/jobs on deletion; retention policy approved; AC-17 |
| SYNC-01 | SYS-02/03, NFR-04/10/12 | Electron/browser clients share account-scoped server data; online updates and visible failure; retries deduplicated; measure proposed latency target |

Dependencies: CORE-01→02→DESK-01 and CORE-03/04→05→06; SYNC-01 follows shared account/task operations. Lifecycle before public registration release. Exit: usable Electron and responsive browser core, separate accounts and registration for the expected initial audience of about two people, no cross-user access, documented recurrence tests and accessible primary flows. The exact initial exposure model remains open; do not expose public sign-up before operational/privacy controls are ready. Full sticky-window features remain grouped below; desktop core access is no longer deferred until Phase 3.

CORE-01 evidence: [foundation verification](core-01-verification.md). CORE-02 evidence: [account verification](core-02-verification.md), merged in [PR #1](https://github.com/vaydominika/mochi-tracker/pull/1) with [passing CI](https://github.com/vaydominika/mochi-tracker/actions/runs/46289073052). Electron provides in-app registration/email-password sign-in, with browser PKCE optional (DEC-38). CORE-03 evidence: [settings/onboarding verification](core-03-verification.md). CORE-04 evidence: [task verification](core-04-verification.md). One-off task/category CRUD, archive/restore, explicit permanent task/history deletion and two-user task isolation are implemented locally. Completion/recurrence (CORE-05), My Day aggregation (CORE-06) and the remaining DESK-01 tray/menu-bar lifecycle remain proposed next scopes; the user explicitly chose CORE-03/04 before that remaining desktop work. CORE-03/04 remote/macOS execution remains pending. AC-14's future sticky/calendar/export/job checks must be added with those stories; current account/task tests do not establish isolation for nonexistent entities.

## Phase 2 — Calendar viewing, reminders and mobile installation

| Story | Requirements | Acceptance |
|---|---|---|
| CAL-CORE | CAL-01/02/07/09 | Day/week/month, own events, all-day and timezone behavior, task overlay with filtering. First slice (month view, own events, tasks and planned repeats, Coming up events) built 2026-12-11 and awaiting review, plus a week view and repeating events; the day view, filtering and calendar settings remain |
| INT-READ | CAL-03/04/07, SYS-10 | Once actual providers are identified, connect selected external calendars read-only; import/reconcile event changes, show errors/revocation/disconnect; no outbound event writes or task exports |
| PUSH-01 | NTF-01/03–05/11, PLT-02/03 | Install PWA; per-device subscribe/test/disable; durable reminders, snooze, cancel on complete; AC-09/10/18 |
| SCHED-01 | REC, TSK | Remaining core rule tests, revision and reminder reconciliation after downtime |

Exit: supported phone installation/push matrix verified; no claim of guaranteed delivery; local calendar and scheduling stable; external calendars read-only where provider feasibility is established. Phone browser access already exists in Phase 1. Two-way external editing and task export remain later scope (DEC-19).

## Phase 3 — Desktop stickies, reminders and distribution

| Story | Requirements | Acceptance |
|---|---|---|
| DESK-02 | STK-02–07/09 | Ordinary windows with optional always-on-top; multiple text/manual/smart notes, resize/move/pin, restore on restart/monitor removal; AC-06/11/20; true desktop layer deferred |
| DESK-03 | NTF-02/11 | Device preferences and tested notifications while running/in tray; no fully-quit desktop reminder requirement; AC-25; documented transport/OS limitations |
| DESK-04 | PLT-05 | Signed/distributable builds and installation guidance, actual tests on both target platforms |

Exit: supported desktop behavior verified; web/PWA/desktop share authoritative state. Release only after signing/distribution approach approved.

## Phase 4 — External integration, hardening and v1.0

| Story | Requirements | Acceptance |
|---|---|---|
| INT-01 | CAL-03/06/07, SYS-10 | Actual iPhone/macOS calendar account integration (iCloud candidate); authorized read/write, conflict/error/revoke/disconnect; AC-07/08 |
| INT-02 | CAL-04/06/07, SYS-10 | Actual Windows calendar account integration (Microsoft candidate); permission limits documented; reuse connector if devices share a provider |
| INT-03 | CAL-06/09 | Explicit task export to chosen writable calendar, no silent recurrence edits or external deletions |
| UX-01 | PLT-06/07 | Basic mascot and disable setting across clients; AC-16 |
| OPS-01 | NFR-01–17, AUTH-13/14/16 | Security/tenant test suite, backups/restore, monitoring, limits, deployment, privacy review, accessibility checks; AC-22/23 |

Release gate: audit every MUST ID (including not explicitly grouped above), attach evidence and approved exceptions. All core ACs applicable to v1 pass; platform support and limitations documented; no unapproved critical security risk. Review operational readiness, account deletion, abuse response, backup recovery and signed client distribution. Public launch vs limited beta remains open.

## Phase 5 — Enhancements (prioritize after v1)

SHOULD/COULD requirements: custom lists, routines, templates, vacation mode, history insights, dark/theme options, dashboard customization, offline cache and mutations, Google/ICS integrations, drag/time blocking, advanced recurrence, quiet hours/summary, shortcuts/autostart, optional statistics, focus timer and extra mascot reactions. Prioritize with actual usage; do not implement all by default. Offline write behavior needs explicit conflict design and AC-13. Collaboration, subscriptions and native mobile are excluded unless new scope approved.

## Story template and definition of done

```markdown
Title:
Requirement IDs / phase:
As a [user], I want [capability], so that [benefit].
Confirmed decisions / open dependencies:
In scope / out of scope:
Acceptance criteria (Given / When / Then):
Edge cases / permissions / failure states:
Test plan and actual results:
Documentation impact:
```

A story is done only when scoped behavior is implemented, criteria and relevant tests pass, security and error states are handled, changes are reviewed, and documentation reflects approved changes. No dates, estimates, project board or GitHub issues were created; this backlog is a starting point for refinement, not a ticket-by-ticket exhaustive plan.
