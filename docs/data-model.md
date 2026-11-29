# Logical data model

Status: proposed; not executable Prisma schema. Exact column types, migrations, auth-library models and retention rules follow approved architecture and recurrence semantics.

CORE-01 note: `packages/db/prisma/schema.prisma` and a non-destructive baseline migration now exist. They configure PostgreSQL and generate a query-capable client without account/task models. The logical entities below remain unimplemented proposals; baseline migration success does not validate their constraints or user isolation.

## Accounts and ownership

| Entity | Key fields / intent |
|---|---|
| User | id, normalized email (unique), displayName, verifiedAt, lifecycle state, createdAt |
| UserSettings | userId unique, timezone, weekStart, dateFormat, theme, mascotEnabled, notification defaults |
| AuthSession | provider/library session ID, userId, expiry, revokedAt |
| Device | id, userId, platform, label, lastSeenAt, notification preferences |
| PushSubscription | id, userId, deviceId, endpoint/token and required keys, state, lastAttemptAt |

Auth credentials and tokens managed by selected library; never store raw passwords. Push endpoints and keys are sensitive. All private domain tables use owner-scoped queries; enforce ownership on cross-table references using composite keys/FKs where practical.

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

Index owner + status + due date, owner + calendar date range, owner + task/history, due jobs + state, provider IDs + connection/calendar, session expiry, and all FKs used in queries. Enforce valid ranges, positive intervals, mutually exclusive reminder targets, unique owner relationships and optimistic versions. Use database constraints where feasible and server validation for domain rules. Test cross-owner references, concurrent completion, repeated generation, tombstone reconciliation, backup restore and account deletion. No final schema or migrations produced in this planning package.
