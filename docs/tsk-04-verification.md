# TSK-04 complete and undo verification

Date: 2026-12-10. Authorized scope: marking a one-off task done and undoing it (TSK-04), with the mascot cheer on completion. Recurrence, completion history (TSK-13), My Day and reminders are not included.

## Implemented behavior

- Each active task row has a round checkbox (`role="checkbox"`, labelled "Done: <title>"). Ticking it marks the task's one-off occurrence completed; unticking returns it to the list. A completed row keeps its place, shows a struck-through title and a Done tag, and the confirmation says "Nicely done! “<title>” is ticked off." with Mochi cheering and an Undo action.
- The row is replaced with the server-confirmed task in place, so keyboard focus stays on the checkbox; nothing changes before the server confirms. The checkbox uses `aria-disabled` while a request is in flight so it never loses focus.
- Filters and sorting has a Status filter: To do and done (default), Still to do, Done.
- Server: `complete-task` takes only the task id and the wanted state. The owner comes from the session; another user's task is reported missing. Repeats and concurrent requests return the same result and keep the first completion time. Completion does not change the task version, and editing a task does not undo it.
- Database: additive migration `20261210000500_task_completion` adds `completedAt`, lets status be `pending` or `completed` only, requires `completedAt` exactly when completed, and indexes owner + status.
- Electron: the bounded IPC allow-list accepts `complete-task` with exactly `kind`, `id` and `completed`, and the new `status` query field.

## Executed checks

| Check | Result |
|---|---|
| `npm run check` | Prisma validation, zero-warning lint, TypeScript and all 17 unit/security tests passed |
| Browser suite (`npm run test:web`) | All 68 cases passed on desktop and phone-sized Chromium, including 2 new completion cases per project |
| New API case | Owner-only completion, concurrent duplicate requests, stable completedAt on replay, unchanged version, Status filter, edit after completion, undo, and SQL checks rejecting `completed` without completedAt and unknown statuses |
| New UI case | Keyboard tick keeps focus, cheer confirmation, persists after reload, untick, Undo, Status filter, no horizontal overflow on phone |

Checks ran on Linux against a local PostgreSQL 16 and Mailpit, not Docker's PostgreSQL 18. `npm run test:desktop` (Windows/macOS Electron smoke) was not run.
