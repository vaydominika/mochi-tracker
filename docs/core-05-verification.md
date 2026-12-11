# CORE-05 repeating tasks verification (first slice)

Date: 2026-12-10. Authorized scope: repeating tasks (daily, weekly, chosen weekdays, monthly, yearly, every N), with My Day's weekly/monthly "whenever" cards. Multiple slots per day (REC-02) followed on 2026-12-11 as a proposed timed-slots slice (see decisions.md); repeat-after-completion (REC-08), pause (REC-10), single-occurrence edits beyond skip (REC-12), relative monthly patterns (REC-14), reminders and automatic carry-forward are not included.

## Implemented behavior

- Rule on the task (`repeatFrequency`, interval 1–99, ISO weekdays, any-day flag, start, optional end, time, timezone, week start at save time, missed policy). One-off tasks are unchanged (`repeat` is null; older clients may omit it).
- Each repeat is its own `TaskOccurrence` with a stable nominal key: `d:<date>` for a fixed day, `w:<week start>` / `m:<yyyy-mm>` for any day of a week or month. Any-day occurrences have `windowStart` (first open day) and are due on the period's last day, so they only count as overdue once the period ends (DEC-34/35).
- Generation is lazy and bounded: reading tasks or My Day creates repeats that came due since the stored cursor plus the next one, at most 31 past repeats per catch-up, never before the rule started or was last changed. Unique keys and `skipDuplicates` make retries and concurrent reads safe; generation takes the owner lock so it serializes with edits.
- Missed repeats wait as "Still waiting" by default (DEC-16). "Let missed ones go" marks a repeat skipped once its day or period ends. Any pending repeat can be skipped by hand (`skip-task`); Undo is `complete-task` with `completed: false`.
- `complete-task` takes an `occurrenceId` (required for repeating tasks), so a retry never ticks off the next repeat.
- A task shows its oldest waiting repeat, else today's/this period's, else the next one. Status filter follows that.
- Editing: a title-only edit keeps all repeats. A schedule change keeps completed/skipped history and repeats still waiting from before today, and replaces untouched repeats from today on. Turning repeating off drops pending repeats and makes a one-off. Archiving stops repeats; restoring does not backfill. `reschedule-task` is refused for repeating tasks (422). A rule that has already ended is refused (422).
- UI: "Repeat" in the task editor with Every N, weekday buttons (in the saved week order), "Any day that week/month", "Let missed ones go", "Starts on", "Ends on". Tasks list shows a taro repeat tag ("Every week on Mon and Thu", "Any day, every month"), Skipped tag and a Skip action. My Day lists repeats in Today and Still waiting (with "Skip this time" instead of "Do today") and adds "This week, whenever" and "This month, whenever" cards.

## Implementation choices awaiting confirmation (DEC-15/17)

- Monthly on the 29th–31st falls on the last day of shorter months and returns afterwards; 29 February yearly falls on 28 February.
- A local time skipped by a clock change moves forward; a repeated one uses the earlier offset.
- Catch-up is limited to the last 31 repeats.
- "Let missed ones go" is offered for every repeat, not only daily ones.

## Executed checks

| Check | Result |
|---|---|
| `npm run check` parts | Prisma validation, zero-warning lint, TypeScript and all 27 unit/security tests passed (9 new: recurrence engine incl. month-end, leap day, intervals, Sunday week start, end dates, catch-up bound, DST; contract and IPC bounds) |
| Browser suite | All 86 cases passed on desktop and phone-sized Chromium, including 6 new repeat cases per project |

Checks ran on Linux against a local PostgreSQL 16 and Mailpit. `npm run test:desktop` was not run.
