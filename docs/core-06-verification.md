# CORE-06 My Day verification

Date: 2026-12-10. Authorized scope: a populated My Day for one-off tasks following the approved concept board: today's tasks, tasks still waiting from earlier days, quick add, completion with the Mochi cheer, and moving a waiting task to today. Flexible weekly/monthly tasks, upcoming calendar events, editing from My Day and recurrence are not included.

## Implemented behavior

- Heading: weekday and the date in the saved format, a greeting for the time of day in the saved timezone ("Good morning/afternoon/evening, <first name>"), and Mochi with a mood and a short line (hidden on phones). The list reloads by itself when the saved-zone date changes.
- Quick add: a labelled pill field that adds an all-day task due today in the saved timezone. Empty input shows "Write a few words first." Retries reuse the same command id until a task is added.
- Today: tasks due today, grouped Morning (before 12:00), Afternoon (before 17:00), Evening and Any time today by the time in the saved timezone, each with "n of m done". Done tasks stay, struck through in matcha green. Ticking keeps keyboard focus, cheers and offers Undo. Empty state: "Nothing planned for today."
- Today so far: a ring and "n of m done" for today's tasks.
- Still waiting for you: pending tasks due before today, oldest first, with "since yesterday", "since Tue" or a date, a checkbox and "Do today". Shows how many more exist beyond the first 100.
- Server: `my-day` is read-only and owner scoped; today comes from the saved timezone (UTC without settings). Archived, completed-overdue and undated tasks are excluded. `reschedule-task` takes id, version and the new date only, keeps local time and timezone, rejects stale versions (409), other owners' tasks (404) and nonexistent DST times (400 INVALID_TIME), and increments the version.
- Electron: the IPC allow-list accepts `my-day` (kind only) and `reschedule-task` (kind, id, version, dueDate).
- The CORE-01 connection panel and welcome note no longer appear on My Day; load failures show "We couldn’t open your day." with Try again.

## Executed checks

| Check | Result |
|---|---|
| `npm run check` | Prisma validation, zero-warning lint, TypeScript and all 18 unit/security tests passed |
| Browser suite (`npm run test:web`) | All 74 cases passed on desktop and phone-sized Chromium, including 3 new My Day cases per project |
| New API case | UTC+14 saved timezone decides today; time ordering; overdue split; archived/completed/undated/other-owner exclusion; reschedule keeps time/zone, stale/foreign/forged requests rejected |
| New UI cases | Greeting, empty state, quick add with validation, keyboard tick with focus kept, cheer, Undo, time-of-day groups, Do today, no horizontal overflow, load failure and recovery |

Checks ran on Linux against a local PostgreSQL 16 and Mailpit, not Docker's PostgreSQL 18. `npm run test:desktop` (Windows/macOS Electron smoke) was not run.
