# Functional and non-functional requirements

Version 0.3 — proposed baseline. Product choices explicitly confirmed are listed in [decisions.md](decisions.md). Priorities and detailed semantics need approval. MUST = required for proposed v1.0, not necessarily the first milestone; SHOULD = valuable, may follow v1.0; COULD = optional; WON'T = out of current scope. IDs are stable and retained from v0.2. Do not reuse retired IDs.

## Task management (TSK)

| ID | Requirement | Priority |
|---|---|---|
| TSK-01 | Create, edit and delete tasks | MUST |
| TSK-02 | One-time and recurring tasks | MUST |
| TSK-03 | Due date and optional time | MUST |
| TSK-04 | Complete and undo an occurrence | MUST |
| TSK-05 | Categories, colors and icons | MUST |
| TSK-06 | Task priority | MUST |
| TSK-07 | Subtasks and checklists | SHOULD |
| TSK-08 | Task notes | MUST |
| TSK-09 | Estimated duration | SHOULD |
| TSK-10 | Archive tasks | MUST |
| TSK-11 | Search, filter and sort | MUST |
| TSK-12 | Duplicate tasks | SHOULD |
| TSK-13 | Completion history | MUST |
| TSK-14 | File and image attachments | COULD |
| TSK-15 | Postpone or reschedule tasks | MUST |

## Recurrence (REC)

| ID | Requirement | Priority |
|---|---|---|
| REC-01 | Daily recurrence | MUST |
| REC-02 | Multiple occurrences per day | MUST |
| REC-03 | Weekly recurrence | MUST |
| REC-04 | Monthly recurrence | MUST |
| REC-05 | Yearly recurrence | MUST |
| REC-06 | Custom intervals | MUST |
| REC-07 | Selected weekdays | MUST |
| REC-08 | Recurrence after completion | MUST |
| REC-09 | Recurrence start and end dates | SHOULD |
| REC-10 | Pause recurrence | SHOULD |
| REC-11 | Missed occurrence handling | MUST |
| REC-12 | Edit a single occurrence | MUST |
| REC-13 | Edit a series or future occurrences | MUST |
| REC-14 | Relative monthly patterns (e.g. first Sunday) | SHOULD |

## Calendar (CAL)

| ID | Requirement | Priority |
|---|---|---|
| CAL-01 | Day, week and month views | MUST |
| CAL-02 | Create, read, update and delete local events | MUST |
| CAL-03 | Sync calendars used in the default Apple Calendar app on iPhone/macOS (account provider to verify; iCloud candidate) | MUST |
| CAL-04 | Sync calendars used in the default Windows calendar app (account provider to verify; Microsoft candidate) | MUST |
| CAL-05 | Google Calendar integration | SHOULD |
| CAL-06 | Two-way editing for authorized supported calendars after initial read-only external event sync | MUST |
| CAL-07 | Per-calendar visibility and connection settings | MUST |
| CAL-08 | Calendar colors | SHOULD |
| CAL-09 | Display tasks in calendar | MUST |
| CAL-10 | Drag and drop rescheduling | SHOULD |
| CAL-11 | Time blocking | SHOULD |
| CAL-12 | ICS import and export | SHOULD |

## Notifications (NTF)

| ID | Requirement | Priority |
|---|---|---|
| NTF-01 | Mobile push | MUST |
| NTF-02 | Desktop notifications while Electron is running, including tray/menu-bar mode; fully quit delivery not required initially | MUST |
| NTF-03 | Custom reminder times | MUST |
| NTF-04 | Multiple reminders per task | MUST |
| NTF-05 | Snooze | MUST |
| NTF-06 | Complete directly from notification where supported | SHOULD |
| NTF-07 | Quiet hours | SHOULD |
| NTF-08 | Morning summary | SHOULD |
| NTF-09 | Evening summary | COULD |
| NTF-10 | Weekly summary | COULD |
| NTF-11 | Per-device notification settings | MUST |

## Desktop stickies (STK)

| ID | Requirement | Priority |
|---|---|---|
| STK-01 | Electron desktop app with core UI from the first usable milestone alongside browser access | MUST |
| STK-02 | Create multiple sticky notes | MUST |
| STK-03 | Move and resize notes | MUST |
| STK-04 | Interactive checklist | MUST |
| STK-05 | Dynamic task list views | MUST |
| STK-06 | Free-text notes | MUST |
| STK-07 | Ordinary sticky windows with optional always-on-top; true desktop layer deferred | MUST |
| STK-08 | Custom color and opacity | SHOULD |
| STK-09 | Restore position and size | MUST |
| STK-10 | Start on login | SHOULD |
| STK-11 | System tray/menu bar; closing the main window keeps Mochi running, explicit Quit exits | MUST |
| STK-12 | Global shortcuts | SHOULD |
| STK-13 | Mini calendar | SHOULD |
| STK-14 | Countdown widget | COULD |
| STK-15 | Pomodoro widget | COULD |

## Dashboard (DSH)

| ID | Requirement | Priority |
|---|---|---|
| DSH-01 | Today and overdue task views | MUST |
| DSH-02 | Upcoming events | MUST |
| DSH-03 | Weekly and monthly task overview | MUST |
| DSH-04 | Daily completion summary | MUST |
| DSH-05 | Quick add | MUST |
| DSH-06 | Group by time of day | SHOULD |
| DSH-07 | Reorder and hide cards | SHOULD |
| DSH-08 | Last completed date | SHOULD |
| DSH-09 | Low energy mode | COULD |

## Lists and routines (LST)

| ID | Requirement | Priority |
|---|---|---|
| LST-01 | Custom lists | SHOULD |
| LST-02 | Inbox for unsorted tasks | SHOULD |
| LST-03 | Filter-based smart lists | SHOULD |
| LST-04 | Multi-task routines | SHOULD |
| LST-05 | Routine and list templates | COULD |
| LST-06 | Vacation mode for selected routines | COULD |

## Account, sync and settings (SYS)

| ID | Requirement | Priority |
|---|---|---|
| SYS-01 | Secure account access (see AUTH) | MUST |
| SYS-02 | Same data across own devices | MUST |
| SYS-03 | Visible sync status and errors | MUST |
| SYS-04 | Manage devices and sign out remotely | SHOULD |
| SYS-05 | Timezone, first day of week, date format | MUST |
| SYS-06 | Light and dark modes | SHOULD |
| SYS-07 | Themes and custom appearance | SHOULD |
| SYS-08 | Export data and delete account (see AUTH) | MUST |
| SYS-09 | Offline reading and completion with later reconciliation | SHOULD |
| SYS-10 | Disconnect integrations | MUST |

## Authentication and onboarding (AUTH)

| ID | Requirement | Priority |
|---|---|---|
| AUTH-01 | Public self-registration | MUST |
| AUTH-02 | Login and logout | MUST |
| AUTH-03 | Email verification for email accounts | MUST |
| AUTH-04 | Account recovery | MUST |
| AUTH-05 | User profile | MUST |
| AUTH-06 | Change email and password where applicable | MUST |
| AUTH-07 | Delete account | MUST |
| AUTH-08 | Export personal data | MUST |
| AUTH-09 | Manage sessions and devices | SHOULD |
| AUTH-10 | Google / Apple sign-in | COULD |
| AUTH-11 | Two-factor authentication | SHOULD |
| AUTH-12 | Account onboarding | MUST |
| AUTH-13 | Rate limiting and registration abuse protection | MUST |
| AUTH-14 | Privacy notice | MUST |
| AUTH-15 | Admin account management | SHOULD |
| AUTH-16 | Strict account data isolation | MUST |

## Platform and personalization (PLT)

| ID | Requirement | Priority |
|---|---|---|
| PLT-01 | Responsive English UI across clients | MUST |
| PLT-02 | Installable mobile PWA and installation help | MUST |
| PLT-03 | Mobile push permissions and subscriptions | MUST |
| PLT-04 | Windows and macOS desktop builds | MUST |
| PLT-05 | Signed/distributable builds with installation instructions | MUST |
| PLT-06 | Persist optional mascot visibility per account | MUST |
| PLT-07 | Basic mascot illustration and non-blocking reactions | MUST |
| PLT-08 | Localized date/time formatting independent of UI language | MUST |
| PLT-09 | Desktop update strategy | SHOULD |

## Insights and extras (INS)

| ID | Requirement | Priority |
|---|---|---|
| INS-01 | Daily, weekly and monthly completion history | SHOULD |
| INS-02 | Category statistics | COULD |
| INS-03 | Optional streaks and habit tracking | COULD |
| INS-04 | Extra mascot reactions and animations | COULD |
| INS-05 | Focus timer, journal and natural-language input | COULD |
| INS-06 | Collaboration, public profiles, subscriptions and leaderboards | WON'T |

## Non-functional requirements (NFR)

| ID | Requirement | Priority |
|---|---|---|
| NFR-01 | Responsive accessible keyboard UI, visible focus, labels and contrast | MUST |
| NFR-02 | Server-side authorization for all private data operations | MUST |
| NFR-03 | HTTPS, secure credential storage, redacted logs | MUST |
| NFR-04 | Idempotent completion, occurrence generation and reminders | MUST |
| NFR-05 | Automated backups and tested restoration | MUST |
| NFR-06 | Loading, empty, offline and error states | MUST |
| NFR-07 | Reusable domain and UI code | SHOULD |
| NFR-08 | Unit, integration and key E2E tests | MUST |
| NFR-09 | Target main-view load below 2 seconds under a documented representative test | SHOULD |
| NFR-10 | Target online cross-device update within 5 seconds under normal conditions | SHOULD |
| NFR-11 | Reduced motion and non-color status cues | SHOULD |
| NFR-12 | Observable jobs, retries and safe logs | MUST |
| NFR-13 | Public deployment hardening and least privilege | MUST |
| NFR-14 | Tenant isolation tests for API, jobs, export and subscriptions | MUST |
| NFR-15 | Coolify persistent storage, migrations, backup and recovery | MUST |
| NFR-16 | Privacy-aware deletion, retention and logs | MUST |
| NFR-17 | Resource limits, pagination and monitoring | MUST |

## Cross-cutting behavior

- Tasks can have no due date. A task definition is not a completion record. Separate status for each occurrence; preserve completion history on archive or future edits. Task notes are private. DEC-41 approves permanent deletion of one task and its history after an explicit confirmation; archive/restore is a separate reversible action. Category definitions used by other tasks are retained. Future integrations/reminders must be reconciled before extending task deletion to those features.
- A weekly/monthly flexible task is available throughout its window and not overdue until it expires. Show it separately from scheduled Today tasks. See [recurrence.md](recurrence.md).
- A timed task becomes overdue after its due time has passed; an all-day task becomes overdue when its local due day ends, at the next local midnight (DEC-35). Flexible weekly/monthly tasks remain available until their period ends (DEC-34). Overdue is derived only for pending occurrences; it does not itself skip, complete or reschedule them. Keep overdue by default; offer automatic skip for daily routines; automatic carry-forward is deferred (DEC-16).
- A smart sticky references occurrences by filter; manual checklist items belong to the note. Shared note content is account-scoped; position/size are per device. Restore to visible screen after monitor changes.
- Calendar events and tasks are different entities. Export only on explicit opt-in to a chosen writable calendar. Read-only calendars cannot be modified. Sync errors, revoked access, conflicts and last successful sync must be visible. See [integrations.md](integrations.md).
- Deliver external calendar event viewing/read-only synchronization first, then two-way editing (DEC-19). Registration and separate private accounts remain required for the expected initial audience of about two people (DEC-05); small audience size does not relax account isolation.
- Reminders attach to an occurrence or event. Snooze changes reminder time only; completion cancels pending reminders. OS/network limitations apply; no delivery guarantee.
- Onboarding may request display name, timezone and week start, then offer optional categories, templates, appearance, calendars and notification permissions. Skipping optional steps must not create data or prevent access.
- Account deletion revokes access and stops jobs; export contains only owned data. External calendar events must not be deleted automatically. Admins have no default access to personal content.
- English UI across platforms; date/time formatting and timezone are independent of language. Disabling the mascot does not affect core functionality.
- Data is private by default. Offline mutations are SHOULD, not a launch dependency; show disconnected status instead of pretending writes synced.
- Performance targets are proposed, not measurements or SLAs. Define test dataset, hardware and network before treating them as release thresholds.

## Key acceptance criteria

### AC-01: Daily multiple occurrences (REC-02, TSK-04)
Given a daily task with 08:00 and 19:00 occurrences, when the user completes the morning occurrence, then only that occurrence becomes completed; the evening occurrence stays pending and the next day has two distinct occurrences.

### AC-02: Completion-based recurrence (REC-08)
Given a task that repeats seven calendar days after completion, when the user completes it on Tuesday, then the next due day is the following Tuesday; the original scheduled day does not determine it.

### AC-03: Weekly flexible task (REC-03, DSH-03)
Given a weekly task without a fixed day, when the user completes it on Wednesday, then it is completed for that week and a new occurrence becomes available the following week.

### AC-04: Missed routine (REC-11)
Given a daily task using skip mode, when the occurrence expires incomplete, then it is marked skipped in history and the next occurrence is not duplicated or blocked.

### AC-05: Modify a series (REC-12, REC-13)
Given a series with prior completed occurrences, when the user edits only future occurrences, then completed history remains unchanged and pending future instances reflect the new rule without duplicates.

### AC-06: Cross-device completion (STK-04, SYS-02)
Given the same occurrence visible in the webapp and a desktop sticky, when it is completed on one connected device, then all connected views reflect the same state and duplicate completion requests create no additional completion record.

### AC-07: Calendar isolation (CAL-03, CAL-04, CAL-06)
Given a personal read-write calendar and a work read-only calendar, when the user creates a Mochi task with export disabled, then no external calendar receives it. When export is explicitly enabled for a writable calendar, only that selected calendar receives the linked event.

### AC-08: External change and retry (CAL-06)
Given a linked writable event, when it is modified externally and sync succeeds, then the local representation is updated; retrying the same sync does not create duplicates. Conflicting simultaneous edits are surfaced or resolved by a documented rule.

### AC-09: Snooze (NTF-05)
Given an active reminder, when the user snoozes it by 30 minutes, then the next reminder is scheduled 30 minutes later, without changing the occurrence deadline. Completing the occurrence cancels still-pending reminders.

### AC-10: Notification permissions (NTF-01, NTF-02)
Given a device that has denied notification permissions, when a reminder becomes due, then the app does not claim successful delivery and shows the permission status and an in-app fallback.

### AC-11: Desktop layout restoration (STK-09)
Given a note saved on a desktop, when the desktop application restarts, then the note's size and position are restored where the current display configuration permits; otherwise it is moved to a visible area.

### AC-12: Time zone / DST (REC-01, NFR-04)
Given a daily occurrence at a local time during a daylight-saving transition, when the scheduler runs, then it creates exactly one occurrence for the intended local day using the documented DST policy.

### AC-13: Offline completion (SYS-09, later phase)
Given a cached occurrence on a disconnected device, when the user marks it complete and reconnects, then the action is reconciled with the server, no duplicate record is created, and any unresolved conflict is surfaced.

### AC-14: Account isolation (AUTH-16, NFR-14)
Given users A and B, when B attempts to read, edit or delete A's task, sticky, calendar connection, or export by supplying its identifier, then access is denied and no private information is returned or mutated. Background jobs and push delivery are scoped to the owning account.

### AC-15: Onboarding (AUTH-12)
Given a verified new account, when optional setup steps are skipped, then the user reaches My Day without unwanted example tasks or mandatory calendar connections.

### AC-16: Mascot preference (PLT-06)
Given a user disabling the mascot, when any connected client refreshes or receives the synced preference, then the mascot is hidden and core actions remain accessible.

### AC-17: Account deletion (AUTH-07)
Given a user confirming account deletion, when the request is processed, then sessions are revoked, pending reminders and external sync stop, and account data is removed according to the documented retention rules; external calendar content is not deleted automatically.

### AC-18: PWA (PLT-02, PLT-03)
Given a supported mobile browser/OS combination, when the user follows installation instructions and grants push permission, then the installed PWA can receive a test notification under supported network and OS conditions. Denied/unsupported permissions show a fallback.

### AC-19: Account lifecycle (AUTH-01–06, AUTH-13)
Given a new user, registration requires valid data, verification where applicable and safe recovery. Expired/reused verification and reset tokens fail. Repeated attempts are rate limited, and errors do not disclose another user's account status unnecessarily.

### AC-20: Smart sticky filters (STK-02–06)
Given a Today sticky and a category sticky displaying the same occurrence, completing it updates both without creating a separate task. Free-text notes remain unchanged. Editing a note does not edit tasks outside an explicit task action.

### AC-21: Dashboard windows (DSH-01–05)
Given scheduled tasks, expired tasks and flexible weekly tasks, My Day shows each in the appropriate section, displays an empty state when none exist and does not count unexpired weekly tasks as overdue.

### AC-22: Recovery (NFR-05, NFR-15)
Given a representative backup, restore it in an isolated environment, verify counts/ownership and a sample of tasks and recurrence state, and document actual recovery time. Do not test by overwriting production.

### AC-23: Accessibility (NFR-01, NFR-11)
Given keyboard-only navigation, a user can create, edit and complete tasks and dismiss dialogs. Focus returns to the initiating control; labels and error messages are available to assistive technology; reduced motion is respected.

### AC-24: Timed and all-day overdue boundaries (TSK-03, DEC-35)
Given a pending timed occurrence due at 08:00, it is not overdue before or at 08:00 and becomes overdue once that due instant has passed. Given a pending all-day occurrence due on a local calendar date, it remains due throughout that date and becomes overdue at the next local midnight in its configured timezone. Completed, skipped and canceled occurrences are not overdue. Two timed occurrences on the same day are evaluated independently. Becoming overdue alone does not skip the occurrence or create another instance.

### AC-25: Desktop lifecycle (STK-11, NTF-02)
Given a running Electron app, when the user closes its main window, then Mochi remains accessible through the tray/menu bar and remains eligible for desktop reminders. When the user explicitly selects Quit, the desktop process exits and initial desktop reminder delivery is no longer expected. The independently hosted website/backend remains available.

### AC-26: Monthly flexible task (REC-04, DSH-03)
Given a monthly task without a fixed day, when the user completes it during the month, then only that month's occurrence becomes completed and a new occurrence becomes available in the next eligible month.

These are cross-feature scenarios, not exhaustive acceptance criteria for every ID. Each implementation story must add concrete validation, permissions, failure cases and tests before coding. See roadmap for initial story slices.
