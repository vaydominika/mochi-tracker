# CORE-04 task management verification

Date: 2026-11-30. Authorized scope: DEC-41, TSK-01/03/05/06/08/10/11. The user explicitly chose permanent deletion of a task and its history with confirmation. Work includes CORE-03 and CORE-04 on `feature/core-03-settings`. The user explicitly requested committing and pushing the combined work on 2026-11-30; no PR, deployment or later story is implied.

## Implemented behavior

- Tasks is available in the desktop sidebar and phone navigation beside My Day. Settings remains only the separate gear beside the account name.
- Create/edit a one-off task with a required title and optional date, time, category, priority and plain-text notes. Undated and all-day intent are preserved; a timed task stores its named timezone and resolved instant. Account preference changes do not silently change the task's timezone. A task definition has a separate, stable one-off occurrence.
- Create/edit category names, palette colours and icons without automatic sample data. Search title/notes; filter active/archive, category, priority and dated/undated tasks; sort newest, priority or title; paginate 30 rows. Implementation limits are 5,000 retained tasks and 200 categories; text/date limits are recorded in README/contracts. These are bounded implementation choices, not new product requirements.
- Archive and restore preserve task/occurrence identity. Permanent deletion has a separate confirmation with Keep task initially focused, physically removes the task and occurrence/history, and retains shared category definitions. A content-free command tombstone stops delayed create retries from resurrecting deleted content; it retains no task ID, title, notes or content digest.
- The server owns authentication, owner scoping, reference validation, time conversion, optimistic versions, atomic changes and create retry deduplication. Typed task/category commands use one fixed `/api/v1/tasks` endpoint; no client owner or arbitrary endpoint is accepted. Exact Origin, JSON, streamed 24 KiB bounds, no-store DTOs and composite owner FKs reinforce the boundary.
- Conflicting edits preserve the draft until explicit discard/reload. Failed loads/writes show retryable errors; success appears only after server confirmation. Electron uses its existing sender-checked main-process session and bounded IPC. Task state is keyed to the signed-in account and not persisted in renderer storage.
- Shared Radix dialogs support focus return, Escape/cancel and responsive scrolling; popup layers remain above the modal. Dates in task rows follow account date format, without shifting date-only intent. Notes render as text, including HTML-looking input.

## Executed checks

| Check | Result |
|---|---|
| Local services / migration | Docker Desktop was restarted after the resumed session; existing database/mail services started. Additive `20261129000400_tasks` applied to `mochi_dev` and isolated `mochi_test` without resets |
| `npm run check` | Prisma validation, zero-warning lint, tools/workspace TypeScript and all 16 unit/security tests passed |
| Production builds | Next.js web/API and Electron main/preload/renderer builds passed; final task-network handling rebuilt |
| Existing browser coverage | All 52 CORE-01–03 browser cases passed across desktop and phone-sized Chromium |
| CORE-04 browser coverage | All 12 task cases passed in the focused final run |
| Windows `npm run test:desktop` | Passed: in-app timed task creation, priority picker inside the editor, task readback through bounded IPC, empty task list after switching accounts, plus the existing registration/PKCE/encrypted-restart/logout/sandbox/Settings checks |
| Final changed-file lint / tools TypeScript | Passed after fixture and error-handling adjustments |
| `npm audit --audit-level=low` | 0 reported vulnerabilities |
| Visual review | Desktop/browser and native task lists plus phone task editor screenshots inspected |
| Repository hygiene | `git diff --check` clean; `.env` and test artifacts ignored; configured local credentials absent from Git-visible files; changes prepared for the requested commit/push |

The first full browser run passed 62/64. The two failures were the same direct-SQL ownership fixture on both projects: its forged occurrence reused the existing `once` key, so PostgreSQL correctly reported duplicate occurrence before evaluating the owner FK. Giving the forged fixture its own nominal key made the intended FK denial test pass; all 12 CORE-04 cases then passed. No ownership check was relaxed. Failed intermediate runs are not counted as clean full-suite runs.

Coverage includes guest/unverified access denial; cross-user read/edit/archive/delete/category denial; direct-SQL composite FK rejection; invalid/oversized JSON and hostile Origin; real PostgreSQL persistence; concurrent create retries; conflicting reused command IDs; stale version rejection; date/time clearing and preserved occurrence identity; archive/restore; physical occurrence deletion and retry tombstones; search/filter/sort/pagination; category edit versions; unsafe-looking notes rendered as text; delete cancellation/focus return; explicit stale reload and failed-save draft preservation. The UI flow also selects the task timezone through the searchable popup inside the editor.

Unit time cases cover normal offset conversion, all-day/undated intent, a spring clock gap, a repeated autumn time and an entirely skipped local date. These verify conservative one-off input rejection, not a recurrence scheduling policy. Server-only Temporal 0.5.1 uses reject disambiguation; DEC-17 remains unresolved for recurrence. References: [Temporal polyfill](https://github.com/js-temporal/temporal-polyfill), [Temporal ZonedDateTime](https://tc39.es/proposal-temporal/docs/zoneddatetime.html).

## Limits and next scope

- Completion/undo, completed history and recurrence belong to CORE-05. The current occurrence status is pending only; there is no decorative nonfunctional completion checkbox.
- My Day aggregation/overdue sections remain CORE-06. Calendar connections/events, notifications, stickies and tray lifecycle are not implemented here.
- Browser tests use Chromium viewport emulation, not physical iPhone/Safari. CORE-04 macOS and remote CI execution remain pending. Local work is not a public launch or production security certification.
- Private server reads use POST commands; live cross-device refresh and offline mutation queues remain SYNC-01 scope. Another client sees current tasks after reopening/reloading its Tasks view.
- Task deletion is implemented for the current task/occurrence data. Future reminders, external links and completion-history tables must be reconciled/cascaded when those features are introduced. Category deletion and account lifecycle deletion remain separate scopes. Receipt retention/cleanup, production abuse controls and operational readiness remain open.
