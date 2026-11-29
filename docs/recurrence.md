# Recurrence specification

Status: partially confirmed domain semantics. DEC-16/34/35 confirm missed-task policy, flexible weekly/monthly periods and timed/all-day overdue boundaries; remaining DEC-15/17 details are proposed. Scope: REC-01–14, TSK-02–04/13/15, DSH-01–04. Approve unresolved behavior before implementation. This is the canonical detailed recurrence specification; no provider calendar recurrence engine should silently override it.

## Vocabulary and input

A Task is a definition. A TaskOccurrence is a single actionable instance. A series rule specifies mode, anchor local date, IANA timezone, interval and optional end date. A time window is [availableFrom, expiresAt); scheduledAt is the optional timed due instant, distinct from the recurrence window's end. A task may have no deadline. Each occurrence has a stable ID, nominal slot key, effective schedule, status and completion timestamp. Overdue is derived from pending plus the applicable due boundary, not a separate status: for timed occurrences, current time is strictly after scheduledAt; for all-day occurrences, current time has reached the next local midnight after the due date. Untimed flexible weekly/monthly occurrences become overdue at the end of their period. Undated one-offs have no overdue boundary. Statuses: pending, completed, skipped, canceled. No reset of a single shared completion boolean.

Confirmed (DEC-35, replacing DEC-31): a timed task is due at its configured time and becomes overdue once that instant has passed. An all-day task remains due throughout its local due date and becomes overdue when that day ends, at the next local midnight. This applies independently to each daily slot. Completed, skipped and canceled occurrences are not overdue. Confirmed (DEC-34): flexible weekly/monthly occurrences can be completed throughout their period, and completion satisfies only that period. Overdue display and automatic-skip processing are separate transitions; reaching a due time must not itself skip or reschedule an occurrence.

| Mode | Example | Semantics |
|---|---|---|
| None | Buy milk | One instance; optional deadline |
| Fixed daily | Learn German daily | One per local calendar day |
| Multiple scheduled slots | Litter at 08:00 and 19:00 | Independent stable slot IDs |
| Multiple count-only slots | Drink water twice | N independent slots, no required clock time; next pending slot chosen deterministically |
| Weekly flexible | Change bedding this week | One occurrence per week window |
| Weekly selected days | Monday, Wednesday | One per selected day in eligible weeks |
| Monthly flexible | Clean washing machine | One per calendar month window |
| Monthly fixed day | 31st | Clamp to last day in shorter month (proposed) |
| Yearly | Annual review | Same nominal month/day; clamp Feb 29 to Feb 28 when needed (proposed) |
| Custom interval | Every 3 days | Anchored local dates, not elapsed 72 hours |
| Relative monthly | First Sunday | Later phase; nth weekday, skip if nonexistent (proposed) |
| After completion | 7 days after bedding change | Next instance anchored to actual completion local date; one active instance |

## Fixed rules

- Schedule is anchored to the configured start date and timezone. First/last dates are inclusive for nominal scheduled dates. For flexible windows intersecting boundaries, trim availability to start and end dates (end-of-day exclusive boundary). No retroactive backlog before creation by default.
- Weekly boundaries use the rule's stored week-start value at creation; changing display week start does not move existing schedules. Monthly windows start on the first day of eligible months. Custom multi-week/month intervals use the anchor period.
- Proposed availability/missed-policy window: day slots become available at local midnight and end at next local midnight. Confirmed overdue boundaries are separate: timed slots become overdue after their due time, while all-day slots become overdue at the next local midnight. Scheduled slots remain independently completable; early completion within the window is proposed, and keep-overdue permits late completion. Flexible windows are completeable at any time within them. Untimed weekly/monthly windows must not count as overdue before the period ends.
- Count-only slots have persistent slot IDs and deterministic ordering; each tap completes one pending slot. A quantity target is not a reminder count. Multiple daily reminders do not create extra occurrences. Do not combine count-only and timed slots in one initial rule.
- A one-off with a due timestamp becomes overdue after that instant; one with an all-day due date becomes overdue at the next local midnight (DEC-35). An undated one-off has no overdue boundary.

## Completion-based rules

- Proposed initial support: positive integer interval in calendar days/weeks/months/years, optional local reminder time, one active occurrence. No multiple daily slots or selected weekdays in this mode initially.
- Completing creates/schedules the next occurrence from the actual completion date in the stored timezone (month/year clamp based on completion day). Preserve the recorded completion instant. A reminder-only time must not alter the interval or become a task due time implicitly; a configured task due time follows DEC-35.
- Uncompleted instances remain pending, potentially overdue; do not generate backlog. Skip/carry behavior for this mode: keep overdue only initially; user may reschedule or archive explicitly.
- Undo completion cancels the derived next instance and restores the original if the derived instance has not been completed. If a later completion exists, reject simple undo with explanation; historical repair requires a separately approved workflow. Perform changes atomically.

## Missed occurrences (fixed mode)

| Policy | On expiry | Next regular slot |
|---|---|---|
| Keep overdue | Pending remains visible as overdue | Unchanged |
| Skip | Mark skipped, preserve history | Unchanged |
| Carry forward (deferred) | Not offered initially; future semantics require approval | No initial implementation |

Confirmed default (DEC-16): keep overdue; offer optional automatic skip for daily routines during creation. Automatic carry-forward is deferred, replacing the earlier proposal to carry once. Becoming overdue follows DEC-35; automatic-skip processing uses the missed-policy window, whose exact trigger remains proposed, rather than implicitly skipping a timed task as soon as it becomes overdue. Cancel obsolete reminders and schedule new ones only under the configured policy. Explicit skip is distinct from delete and is recorded.

## Editing, reschedule and deletion

- Single occurrence edits update effective schedule and override fields without changing nominal identity. Snooze only changes a reminder, never the deadline.
- Edit future: create a new rule revision at a chosen nominal boundary, preserve historical and completed instances, cancel obsolete uncompleted future generated slots, generate new keys for genuinely changed slots. Keep stable keys for unchanged slots where possible. If overrides cannot be mapped, surface them for review; do not silently discard.
- Edit series: definition changes affect future instances by default; completed records retain history. Never rewrite historical completions automatically. Archiving stops new instances and cancels future pending reminders. Deleting a series/occurrence requires explicit scope and approved retention semantics; do not equate archive with hard delete.

## Timezone and DST

Store calendar intent (local date/time, IANA timezone) and computed UTC instants separately. Use calendar arithmetic in the rule timezone; do not use 24-hour increments for local days. Fixed schedules remain in their stored timezone when traveling until explicitly edited; device display may show converted time and timezone label. For nonexistent local time, shift forward to the first valid local instant (02:30 may become 03:00); for duplicated time, choose earlier offset once. Month/year clamp must retain nominal day so a 31st series resumes on the 31st in longer months. These are proposed policies, not library defaults.

## Generation, concurrency and state

Use deterministic generation over a bounded date range (proposed rolling 30-day future horizon plus on-demand calendar view within bounded range). Never drop an already generated overdue occurrence when horizon advances. Persist a generation cursor so downtime can reconcile missed windows according to policy; bound catch-up batches and monitor lag. Key fixed occurrences by task, rule lineage and nominal date/slot; version revisions without generating duplicates. Completion-based successors use unique predecessor occurrence ID. A transaction/unique constraint must make retries and concurrent workers safe. Generate and update reminders from committed state; reconciliation repairs interrupted jobs. Use optimistic version checks for conflicting user actions; completion retry returns existing result. UI must not invent occurrence IDs.

## Acceptance and test matrix

| Test | Expected |
|---|---|
| Twice daily 08:00/19:00, complete morning | Evening remains pending; next day two new IDs |
| Pending timed occurrence due at 08:00 | Not overdue before or at 08:00; overdue after that instant |
| Pending all-day occurrence | Due throughout its local due date; overdue at the next local midnight |
| Pending 08:00 and 19:00 slots, now 09:00 | Morning overdue; evening not overdue; no slot is skipped solely by this check |
| Completed/skipped/canceled occurrence past its due boundary | Not overdue |
| Twice daily count-only, two rapid distinct actions | Each action targets a distinct slot; retry of same action does not complete another |
| Weekly flexible, complete Wednesday | No extra instance until next eligible week |
| Monthly flexible, complete mid-month | That month is satisfied; no extra instance until the next eligible month |
| Sunday fixed, completed Tuesday late | Next fixed Sunday unchanged |
| Completion-based 7 days, complete Tuesday | Next due Tuesday; repeat completion request adds no successor |
| Undo with untouched successor | Original pending; successor canceled; stale reminder suppressed |
| Undo with completed successor | Rejected with explicit explanation |
| Jan 31 monthly, leap/non-leap February | Clamp to Feb 29/28; March 31 returns |
| DST gap and fold in Europe/Budapest | One occurrence at documented instant per nominal slot |
| Change device timezone or week display start | No duplicate or moved stored rule |
| Skip/keep after downtime | Correct history under the chosen expiry policy; new regular instance unaffected; no automatic carry-forward |
| Future edit with completed instance and override | Preserve completion; map or surface override |
| Repeated generation and concurrent workers | Same unique occurrence IDs; no duplicate reminders |
| Archive then delayed job executes | No new notification or occurrence |
| User A submits user B occurrence ID | No read or mutation |

Remaining decisions: exact automatic-skip trigger and availability rules, remaining recurrence policies, future-edit override handling, recurrence limits and generation horizon. Timed/all-day overdue boundaries are confirmed in DEC-35. Automatic carry-forward is deferred and requires a future decision before implementation. See AC-01–05, AC-12 and AC-24 in requirements.
