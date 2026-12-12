# Logical data model

Status: account, preference and one-off task subsets are implemented in Prisma for CORE-02–04. Remaining recurrence/integration entities and retention rules are proposed; the logical tables below are not a migration-ready schema.

CORE-01 established an empty PostgreSQL baseline. Additive migration `20261129000200_accounts` implements Better Auth's `User`, `Session`, `Account`, `Verification` and `RateLimit`, plus Mochi's `AuthEmailLink` one-use receipt. It does not modify the baseline or create task/domain tables. See [account verification](core-02-verification.md).

## Implemented account schema

| Model | Invariants |
|---|---|
| User | String ID; normalized unique email; library `name` and boolean `emailVerified` (the logical displayName/verifiedAt concepts below are not literal columns) |
| Account | Library credential identity; unique provider/account pair, owning user FK; library password hash, never a raw password; Google uses the existing OAuth columns with Better Auth token encryption (DEC-39); calendar credentials remain unimplemented |
| Session | Unique library session token, expiry, indexed owner FK; library revocation deletes sessions; no separate revokedAt column |
| Verification | Library reset and Electron exchange values with identifier/expiry indexes; sensitive server-only data |
| RateLimit | Unique key, count and BigInt millisecond timestamp; database-backed library auth throttling |
| AuthEmailLink | SHA-256 digest only, owner FK, expiry and nullable usedAt; conditional atomic claim prevents email-token replay |
| UserSettings | CORE-03: owner `userId` is the PK and cascading User FK; timezone, weekStart (0=Sunday/1=Monday), dateFormat, showMascot (default true, PLT-06), appearance (`system`/`light`/`dark`, default `system`, SYS-06), points (from finished tasks, never negative) and showLevel (default true), onboardingCompletedAt and updatedAt; no row until first save/skip |

Additive migration `20261129000300_settings` creates only `UserSettings`; existing account rows and migrations are preserved. Named timezones are validated/canonicalized with Intl at the server boundary. SQL checks constrain week start, date format and timezone length. GET does not create a row. PUT validates the complete preference set and atomically upserts only the verified session owner; repeated saves preserve the initial completion timestamp. Responses omit owner IDs/internal update timestamps. Failed saves do not complete setup. Concurrent full saves use last-write-wins; live updates/conflict UI remain SYNC-01 scope. Changing settings does not rewrite historical records or implement recurrence policy.

Session, Account and AuthEmailLink reference User with cascading FKs. Account deletion is not exposed or implemented as a lifecycle feature; future deletion must also reconcile library verification values, jobs and integrations. No raw auth token or hash is returned by the versioned profile API. Email normalization occurs at the server entry point and library boundary; direct database writes must preserve it. Additional private entities must carry their own owner constraints and negative two-user tests. Receipt expiry/retention cleanup remains operations scope.

## Implemented one-off tasks (CORE-04)

Additive migration `20261129000400_tasks` implements:

| Model | Invariants |
|---|---|
| Category | Owner FK, UUID id, bounded name, palette colour/icon, optimistic version; `(id,userId)` unique |
| Task | Owner FK, title, notes, priority and derived priorityRank, optional category, version, archivedAt, createdAt/updatedAt; `(id,userId)` unique |
| TaskOccurrence | Composite `(taskId,userId)` owner FK with cascade; unique `(taskId,nominalKey)`; one `once` occurrence per current one-off task, including undated tasks; status is pending or completed, with completedAt present exactly when completed (migration `20261210000500_task_completion`); points holds what its completion earned, so an undo takes back exactly that (migration `20261212001300_points_and_levels`) |
| TaskCommandReceipt | Owner/command UUID composite PK, action kind, input digest and resource ID; transactionally prevents duplicate task/category creation |

Task/category references use a composite `(categoryId,userId)` FK, so supplying another user's category cannot create a cross-owner relation even through a direct SQL write. Application queries independently derive the owner from the verified session. Category deletion is not exposed; its FK is restrictive. Future account lifecycle deletion must remove tasks before categories, as well as reconciling verification/jobs/integrations.

`dueDate` is a PostgreSQL DATE represented to clients as YYYY-MM-DD; its ORM UTC Date encoding is not the due instant. `dueTime` is optional local HH:mm, timezone is a named zone, and only timed occurrences have dueAt. Undated occurrences have all scheduling fields null. SQL checks enforce valid combinations, positive versions, bounded text and supported colour/icon/priority values. The server uses Temporal to resolve unambiguous timed intent and rejects clock gaps/repeats or an entirely nonexistent local date. All-day tasks remain date-only. One-off completion and undo (TSK-04) set the occurrence status and completedAt in place; they are idempotent by target state, keep the first completion time on replays and do not change the task version, so open edits stay valid. No overdue status, recurrence revision or separate completion history (TSK-13) is implemented yet.

Edits update the task and pending one-off occurrence atomically, preserving occurrence ID. Archive/restore changes visibility without deleting either. Stale writes return a conflict before changing data. Owner-row mutation locks serialize receipt claims and resource-limit checks. Permanent deletion, explicitly approved in DEC-41, physically removes the task and cascades its occurrence/history; shared category definitions remain. The matching creation receipt is reduced to a content-free tombstone: resourceId is null and digest is replaced with `deleted`, preventing late retries from recreating deleted content. Receipt cleanup/retention remains operations work; no receipt endpoint exposes it.

## Implemented little helpers (2026-12-12)

Additive migration `20261212001400_little_helpers` implements:

| Model | Invariants |
|---|---|
| Task.reminders | Up to three offsets in minutes before each occurrence is due, from 0, 5, 10, 15, 30, 60, 120, 1440 (database check); empty when the task has no date |
| TaskStep | Composite `(taskId,userId)` owner FK with cascade; title, done and position; at most 30 per task (API) |
| Sticky | Owner FK with cascade; text up to 2,000 characters, colour lemon/sakura/matcha/taro (check), optimistic version; creation receipts in TaskCommandReceipt |
| PushDevice | Owner FK with cascade; unique push endpoint (HTTPS), its keys and a label; at most 20 per owner; re-subscribing in another account moves the device |
| ReminderDelivery | Occurrence FK with cascade; unique `(occurrenceId,minutesBefore,channel)` where channel is `push:<device>` or `desktop:<device id>`; pruned after 30 days |
| PushKeys | A single row (check) holding the server's generated VAPID keys when none are configured |

## Proposed domain accounts and ownership

| Entity | Key fields / intent |
|---|---|
| User | id, normalized email (unique), displayName, verifiedAt, lifecycle state, createdAt |
| UserSettings extensions | Notification defaults and custom themes (SYS-07) remain later scope; the mascot switch and light/dark/system appearance are implemented above (migration `20261210000700_look_settings`, additive, checked appearance values). PUT treats `showMascot` and `appearance` as optional: an omitted one keeps its saved value |
| AuthSession | provider/library session ID, userId, expiry, revokedAt |
| Device | id, userId, platform, label, lastSeenAt, notification preferences |
| PushSubscription | id, userId, deviceId, endpoint/token and required keys, state, lastAttemptAt |

Auth credentials and tokens are managed by Better Auth; never store raw passwords. Push endpoints and keys are sensitive. All future private domain tables must use owner-scoped queries; enforce ownership on cross-table references using composite keys/FKs where practical.

## Tasks and recurrence

| Entity | Key fields / intent |
|---|---|
| Category | id, userId, name, icon, color, archivedAt |
| Task | id, userId, categoryId?, title, description?, priority, archivedAt?, version, createdAt, updatedAt |
| RecurrenceRuleRevision | id, userId, taskId, lineageId, mode, frequency, interval, timezone, weekStart, anchorDate, start/end local date, missedPolicy, validity range |
| RecurrenceSlot | id, userId, ruleRevisionId, stableSlotKey, localTime? / count index |
| TaskOccurrence | id, userId, taskId, ruleRevisionId?, nominalKey, predecessorId?, availableFrom?, scheduledAt?, expiresAt?, effective local date/time, status, completedAt?, override fields, version |
| CompletionEvent (optional audit) | id, userId, occurrenceId, action, at, commandId; retention TBD |
| ReminderRule | id, userId, taskId or eventId, offset/explicit local time, enabled, device policy |
| Reminder | id, userId, occurrenceId or eventId, ruleId, dueAt, state, snoozeOf?, version |
| NotificationDelivery | id, userId, reminderId, deviceId, attempt state, dedupKey, attempt count, sentAt?, provider result code |

One-off tasks have one occurrence even with no schedule. Keep completed snapshots of meaningful display fields if history should show past labels (proposed); decide retention before hard delete. A revision tracks schedule changes without rewriting history. Fixed occurrence unique key `(taskId, nominalKey)` with lineage/slot components where needed; completion-based successor unique by predecessor; one-off key fixed. Use transactions for completion and successor/reminder scheduling. Unique `(userId, commandId)` on mutation idempotency records, with bounded retention. Delivery unique logical key `(reminderId, deviceId, deliveryRevision)`; retries reuse it. Provider delivery is at-least-once attempt, not guaranteed exactly-once display.

DEC-35: preserve whether an occurrence is timed, all-day/date-only, flexible-period or undated. For timed occurrences, scheduledAt is the due instant and overdue starts strictly after it; for all-day occurrences, derive the next local midnight from the due date and configured timezone. Flexible-period overdue begins at the period end; undated one-offs never become overdue by time alone. Only pending occurrences can be overdue. Keep the due boundary distinct from the recurrence/missed-policy window so automatic skip is not accidentally triggered merely by becoming overdue. No separate persisted overdue status is needed.

## Calendars and stickies

| Entity | Key fields / intent |
|---|---|
| CalendarConnection | id, userId, provider, externalAccountId, encrypted credential reference, status, lastSuccessfulSyncAt |
| Calendar | id, userId, connectionId?, externalCalendarId?, name, color, visible, accessMode |
| CalendarEvent | id, userId, calendarId, title, notes?, start/end instant or all-day date range, timezone?, series metadata?, version, deletedAt? |

Implemented locally (proposed CAL-CORE slice, migration `20261211000800_calendar_events`): `CalendarEvent` with id, userId (cascade), title, notes, allDay, startDate and lastDate (first and last local days covered, both inclusive, in the event's own timezone), startTime/endTime and startAt/endAt for timed events, timezone, version and timestamps. Database checks keep the range forwards and all-day/timed fields consistent. There is no Calendar or connection table yet: every event belongs to the owner's one local calendar, and deletion is physical with a content-free creation-receipt tombstone (the same rule as tasks). Migration `20261212001000_repeating_events` adds the repeat rule to the same row: repeatFrequency (null for a one-off event), repeatInterval, repeatWeekdays, repeatUntil (last start day), repeatTimes (2–6 start times for a timed one-day event, the first being startTime), repeatWeekStart (fixed when saved) and skippedOccurrences (up to 500 removed repeats, by start date or "date@time"). Repeats are worked out when read, not stored; the row's days and times describe the first repeat. Database checks keep the rule consistent. Migration `20261212001100_event_changes` adds `CalendarEventChange` (eventId and userId referencing the event, cascade; occurrence key, unique per event; title, notes, all-day, days, times and instants, checked like events): up to 500 repeats changed on their own, each replacing that repeat when read. Migration `20261212001200_event_repeat_on` adds `repeatOn` ("date", "weekday" or "last-weekday"; the weekday ones only for monthly and yearly repeats).
| ExternalEventLink | id, userId, calendarId, localEventId, providerEventId / recurrence instance key, etag/version, lastSynced snapshot/hash, exportOrigin |
| SyncState | id, userId, calendarId, cursor/token, lastSync, error state, retryAt |
| TaskEventLink | id, userId, occurrenceId, eventId, export policy |
| StickyNote | id, userId, title, type (text/manual/smart), body?, filter config?, appearance, version, archivedAt? |
| StickyChecklistItem | id, userId, stickyNoteId, text, checked, order |
| DeviceWidgetLayout | id, userId, deviceId, stickyNoteId, display fingerprint, x/y/width/height, window mode, visible |
| Routine / RoutineTask | routine owner, ordered task references (later) |
| List / ListItem | list owner, manual item or task reference with clear type (later) |

A smart sticky stores filter configuration, not task copies. Manual items have independent state. Layout unique per device/note; coordinate normalization and visible-screen recovery needed. Calendar all-day ranges are date-based, end exclusive, not midnight UTC. Provider event identity scoped to calendar and occurrence; preserve recurrence exceptions and tombstones. Separate external event changes from task completion semantics.

## Relationships and operational data

```mermaid
erDiagram
  USER ||--|| USER_SETTINGS : configures
  USER ||--o{ DEVICE : owns
  USER ||--o{ TASK : owns
  TASK ||--o{ RULE_REVISION : schedules
  TASK ||--o{ TASK_OCCURRENCE : defines
  TASK_OCCURRENCE ||--o{ REMINDER : triggers
  REMINDER ||--o{ DELIVERY : attempts
  USER ||--o{ STICKY_NOTE : owns
  STICKY_NOTE ||--o{ DEVICE_WIDGET_LAYOUT : placed_as
  DEVICE ||--o{ DEVICE_WIDGET_LAYOUT : displays
  USER ||--o{ CALENDAR_CONNECTION : authorizes
  CALENDAR_CONNECTION ||--o{ CALENDAR : contains
  CALENDAR ||--o{ CALENDAR_EVENT : contains
```

Durable Job/Outbox: id, ownerId, kind, dedupKey, runAt, leaseUntil, attempts, state, safe payload reference. Worker resolves owner and current state at execution. Account deletion must invalidate jobs, sessions, connections and subscriptions before removing owned data. External events remain unless separately requested. Define backup expiration and deletion retention, audit scope and FK deletion behavior before production. Avoid sensitive task text in operational logs.

## Index and validation checklist

Index owner + status + due date, owner + calendar date range, owner + task/history, due jobs + state, provider IDs + connection/calendar, session expiry, and all FKs used in queries. Enforce valid ranges, positive intervals, mutually exclusive reminder targets, unique owner relationships and optimistic versions. Use database constraints where feasible and server validation for domain rules. Test cross-owner references, concurrent completion, repeated generation, tombstone reconciliation, backup restore and account deletion. Only the CORE-02 account subset currently has an executable schema/migration.
