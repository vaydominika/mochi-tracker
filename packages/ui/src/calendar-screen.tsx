"use client";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { formatPreferenceTime, TaskActionError, type AccountClient, type AccountUser, type CalendarEventRecord, type CalendarView, type EventDraft, type PlannedRepeat, type Preferences, type TaskCommand, type TaskRecord, type TaskResult } from "@mochi/api-contracts";
import { FoundationScreen } from "./foundation-screen";
import { Button } from "./components/button";
import { Mochi } from "./mascot";
import { EventEditor, type EventScope } from "./event-editor";
import { eventRepeatLabel } from "./repeat";

// Dates here are local calendar days (YYYY-MM-DD); they are handled at noon UTC
// so formatting never slips into a neighbouring day.
function noon(date: string) { return new Date(`${date}T12:00:00Z`); }
function addDays(date: string, days: number) { const value = noon(date); value.setUTCDate(value.getUTCDate() + days); return value.toISOString().slice(0, 10); }
function todayIn(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function monthOf(date: string) { return date.slice(0, 7); }
function addMonths(month: string, months: number) {
  const [year, index] = month.split("-").map(Number) as [number, number];
  const value = new Date(Date.UTC(year, index - 1 + months, 1, 12));
  return value.toISOString().slice(0, 7);
}
// The six-week grid for a month, starting on the saved first day of the week.
function gridStart(month: string, weekStart: number) {
  const first = `${month}-01`;
  const weekday = noon(first).getUTCDay();
  return addDays(first, -((weekday - weekStart + 7) % 7));
}
const format = (options: Intl.DateTimeFormatOptions) => (date: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(noon(date));
const monthTitle = format({ month: "long", year: "numeric" });
const dayTitle = format({ weekday: "long", day: "numeric", month: "long" });
const weekdayShort = format({ weekday: "short" });
const weekdayNarrow = format({ weekday: "narrow" });
// "7 – 13 December 2026", or across months "28 December – 3 January 2027".
function weekTitle(from: string, to: string) {
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const start = format(sameMonth ? { day: "numeric" } : sameYear ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" })(from);
  return `${start} – ${format({ day: "numeric", month: "long", year: "numeric" })(to)}`;
}

function eventTime(event: CalendarEventRecord, date: string) {
  if (event.allDay) { return event.startDate === event.endDate ? "All day" : `All day · until ${format({ day: "numeric", month: "short" })(event.endDate)}`; }
  const starts = event.startDate === date ? event.startTime! : "…";
  const ends = event.endDate === date ? event.endTime! : "…";
  return `${starts}–${ends}`;
}
function coversDay(event: CalendarEventRecord, date: string) { return event.startDate <= date && event.endDate >= date; }

type Dialogs = { kind: "edit"; event: CalendarEventRecord | null; commandId: string; date: string } | { kind: "delete"; event: CalendarEventRecord } | null;

// One day's events, then its tasks and planned repeats: the side panel in
// Month and each day card in Week.
function DayList({ date, events: dateEvents, tasks: dateTasks, planned: datePlanned, busy, preferences, onOpen, onComplete }: {
date: string;
events: CalendarEventRecord[];
tasks: TaskRecord[];
planned: PlannedRepeat[];
busy: boolean;
preferences: Parameters<typeof formatPreferenceTime>[1];
onOpen: (next: Exclude<Dialogs, null>, event: MouseEvent<HTMLElement>) => void;
onComplete: (task: TaskRecord, completed: boolean) => void;
}) {
  const taskTime = (task: TaskRecord) => task.occurrence.dueAt ? formatPreferenceTime(new Date(task.occurrence.dueAt), preferences) : "Any time";
  const plannedTime = (repeat: PlannedRepeat) => repeat.time ?? "Any time";
  if (dateEvents.length + dateTasks.length + datePlanned.length === 0) {
    return <div className="calendar-empty"><p>Nothing on this day. Lovely and open.</p><button type="button" className="inline-action" onClick={(event) => { onOpen({ kind: "edit", event: null, commandId: crypto.randomUUID(), date }, event); }} aria-label={`Add an event on ${dayTitle(date)}`}>Add an event</button></div>;
  }
  return <>
    {dateEvents.length > 0 && <section aria-label="Events"><ul className="calendar-list">{dateEvents.map((event) => <li key={`${event.id}-${event.occurrence ?? ""}`} className="calendar-event">
      <span className="calendar-when">{eventTime(event, date)}{event.repeat && <span className="calendar-repeats" title={eventRepeatLabel(event)}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></svg><span className="sr-only">, {eventRepeatLabel(event).toLowerCase()}</span></span>}</span>
      <button type="button" className="calendar-event-title" aria-label={`Edit event ${event.title}`} onClick={(click) => { onOpen({ kind: "edit", event, commandId: crypto.randomUUID(), date }, click); }}>{event.title}</button>
      {event.notes && <span className="calendar-notes">{event.notes}</span>}
    </li>)}</ul></section>}
    {dateTasks.length + datePlanned.length > 0 && <section aria-label="Tasks"><h3 className="calendar-subhead">Tasks</h3><ul className="calendar-list">
      {dateTasks.map((task) => { const done = task.occurrence.status === "completed"; const skipped = task.occurrence.status === "skipped"; return <li key={task.occurrence.id} className={`calendar-task${done || skipped ? " is-done" : ""}`}>
        <button role="checkbox" aria-checked={done} className="task-check" aria-disabled={busy || skipped} onClick={() => { if (!busy && !skipped) { onComplete(task, !done); } }} aria-label={`Done: ${task.title}`}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12.5l4 4 8-9" /></svg></button>
        <strong>{task.title}</strong><span className="calendar-when">{skipped ? "Skipped" : taskTime(task)}</span>
      </li>; })}
      {datePlanned.map((repeat) => <li key={`${repeat.taskId}-${repeat.date}-${repeat.time ?? ""}`} className="calendar-task is-planned">
        <span className="repeat-mark calendar-planned-mark"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></svg></span>
        <strong>{repeat.title}</strong><span className="calendar-when">{plannedTime(repeat)}<span className="sr-only">, a planned repeat</span></span>
      </li>)}
    </ul></section>}
  </>;
}

export function CalendarScreen({ client, user, preferences, apiBaseUrl, onSettings, onHome, onTasks, onCalendar, onRoutines }: {
  client: AccountClient; user: AccountUser; preferences: Preferences; apiBaseUrl: string;
  onSettings: () => void; onHome: () => void; onTasks: () => void; onCalendar: () => void; onRoutines?: () => void;
}) {
  const today = todayIn(preferences.timezone);
  const [month, setMonth] = useState(() => monthOf(today));
  // Month shows the grid beside one day; Week lists seven days in full (CAL-01).
  const [mode, setMode] = useState<"month" | "week">("month");
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState<CalendarView | null>(null);
  const [loadedFor, setLoadedFor] = useState("");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [message, setMessage] = useState("");
  const [dialog, setDialog] = useState<Dialogs>(null);
  const active = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  // Moving from the editor to the delete question keeps the dialog open, so
  // focus the safe choice here rather than on open.
  const deleting = dialog?.kind === "delete";
  useEffect(() => { if (deleting) { cancelDelete.current?.focus(); } }, [deleting]);
  const prefix = useId();
  const weekFrom = addDays(selected, -((noon(selected).getUTCDay() - preferences.weekStart + 7) % 7));
  const from = mode === "week" ? weekFrom : gridStart(month, preferences.weekStart);
  const to = addDays(from, mode === "week" ? 6 : 41);
  const loading = loadedFor !== `${from}|${to}|${attempt}`;

  useEffect(() => {
    active.current = true;
    let current = true;
    const key = `${from}|${to}|${attempt}`;
    void client.tasks({ kind: "calendar", from, to }).then((result) => {
      if (!current || result.kind !== "calendar") { return; }
      setView(result); setLoadError(""); setLoadedFor(key);
    }).catch(() => { if (current) { setLoadError("We couldn’t open your calendar. Check your connection and try again."); setLoadedFor(key); } });
    return () => { current = false; active.current = false; };
  }, [client, from, to, attempt]);

  function refresh() { setLoadError(""); setAttempt((value) => value + 1); }
  async function perform(command: TaskCommand): Promise<TaskResult | null> {
    setBusy(true); setError(""); setErrorCode(""); setMessage("");
    try { const result = await client.tasks(command); return active.current ? result : null; }
    catch (cause) {
      if (active.current) {
        setError(cause instanceof Error ? cause.message : "This could not be saved. Try again.");
        setErrorCode(cause instanceof TaskActionError ? cause.code : "");
      }
      return null;
    } finally { if (active.current) { setBusy(false); } }
  }
  function open(next: Exclude<Dialogs, null>, event?: MouseEvent<HTMLElement>) {
    returnFocus.current = event?.currentTarget ?? null;
    setError(""); setErrorCode(""); setMessage(""); setDialog(next);
  }
  function choose(date: string) {
    setSelected(date);
    if (monthOf(date) !== month) { setMonth(monthOf(date)); }
  }
  function step(direction: 1 | -1) {
    if (mode === "week") { choose(addDays(selected, 7 * direction)); return; }
    setMonth(addMonths(month, direction));
  }
  async function complete(task: TaskRecord, completed: boolean) {
    const result = await perform({ kind: "complete-task", id: task.id, occurrenceId: task.occurrence.id, completed });
    if (result?.kind !== "task") { return; }
    setMessage(completed ? `Yay! “${task.title}” is done.` : `“${task.title}” is back on your list.`);
    setView((current) => current && { ...current, tasks: current.tasks.map((row) => row.occurrence.id === task.occurrence.id ? result.task : row) });
  }

  const events = view?.events ?? [];
  const tasks = view?.tasks ?? [];
  const planned = view?.planned ?? [];
  const days = Array.from({ length: 42 }, (_, index) => addDays(from, index));
  const dayEvents = (date: string) => events.filter((event) => coversDay(event, date));
  const dayTasks = (date: string) => tasks.filter((task) => task.occurrence.dueDate === date);
  const dayPlanned = (date: string) => planned.filter((repeat) => repeat.date === date);
  const weekdays = days.slice(0, 7);
  const opening = loading && view?.from !== from;

  return <FoundationScreen apiBaseUrl={apiBaseUrl} accountName={user.name} onSettings={onSettings} preferences={preferences} activeView="calendar" onTasks={onTasks} onHome={onHome} onCalendar={onCalendar} onRoutines={onRoutines}>
    <main id="main-content" className="calendar-view">
      <div className="tasks-heading">
        <div className="tasks-title"><Mochi mood="hello" size={64} /><div><h1>Calendar</h1><p>Your days, at a gentle glance.</p></div></div>
        <div className="tasks-heading-actions"><Button ref={addButton} onClick={(event) => { open({ kind: "edit", event: null, commandId: crypto.randomUUID(), date: selected }, event); }}><svg className="button-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14" /></svg>Add event</Button></div>
      </div>

      <div className="calendar-toolbar">
        <h2 id={`${prefix}-month`} aria-live="polite">{mode === "week" ? weekTitle(from, to) : monthTitle(`${month}-01`)}</h2>
        <div className="calendar-steps">
          <div className="editor-segments calendar-modes" role="group" aria-label="Show">
            <button type="button" aria-pressed={mode === "month"} onClick={() => { setMode("month"); setMonth(monthOf(selected)); }}>Month</button>
            <button type="button" aria-pressed={mode === "week"} onClick={() => { setMode("week"); }}>Week</button>
          </div>
          <button type="button" className="calendar-step" aria-label={mode === "week" ? "Previous week" : "Previous month"} onClick={() => { step(-1); }}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" /></svg></button>
          <button type="button" className="filter-chip" onClick={() => { setMonth(monthOf(today)); setSelected(today); }}>Today</button>
          <button type="button" className="calendar-step" aria-label={mode === "week" ? "Next week" : "Next month"} onClick={() => { step(1); }}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" /></svg></button>
        </div>
      </div>

      {message && !dialog && <p className="account-message" role="status">{message}</p>}
      {error && !dialog && <p className="account-error" role="alert">{error}</p>}

      {loadError ? <div className="task-empty"><p role="alert" className="account-error">{loadError}</p><Button variant="outline" onClick={refresh}>Try again</Button></div> : mode === "week" ? <section className="calendar-week" aria-labelledby={`${prefix}-month`} aria-busy={loading}>
        {opening ? <p role="status" className="field-help">Opening your calendar…</p> : <ol className="calendar-week-days">{Array.from({ length: 7 }, (_, index) => addDays(from, index)).map((date) => <li key={date} className={`calendar-week-day${date === today ? " is-today" : ""}`} aria-labelledby={`${prefix}-week-${date}`}>
          <h3 id={`${prefix}-week-${date}`}><span className="calendar-week-name">{weekdayShort(date)}</span> <span className="calendar-week-date">{format({ day: "numeric", month: "short" })(date)}</span>{date === today && <span className="calendar-today-tag"> · Today</span>}</h3>
          <DayList date={date} events={dayEvents(date)} tasks={dayTasks(date)} planned={dayPlanned(date)} busy={busy} preferences={preferences} onOpen={open} onComplete={(task, completed) => { void complete(task, completed); }} />
        </li>)}</ol>}
      </section> : <div className="calendar-columns">
        <section className="calendar-month" aria-labelledby={`${prefix}-month`} aria-busy={loading}>
          <div className="calendar-weekdays" aria-hidden="true">{weekdays.map((date) => <span key={date}><span className="wide-only">{weekdayShort(date)}</span><span className="narrow-only">{weekdayNarrow(date)}</span></span>)}</div>
          <div className="calendar-grid">{days.map((date) => {
            const dateEvents = dayEvents(date); const dateTasks = dayTasks(date); const datePlanned = dayPlanned(date);
            const labels = [...dateEvents.map((event) => ({ key: `${event.id}-${event.occurrence ?? ""}`, kind: "event", title: event.title })), ...dateTasks.map((task) => ({ key: task.occurrence.id, kind: task.occurrence.status === "pending" ? "task" : "task is-done", title: task.title })), ...datePlanned.map((repeat) => ({ key: `${repeat.taskId}-${repeat.date}`, kind: "task is-planned", title: repeat.title }))];
            const count = labels.length;
            const parts = [dayTitle(date), dateEvents.length ? `${dateEvents.length} event${dateEvents.length === 1 ? "" : "s"}` : "", dateTasks.length + datePlanned.length ? `${dateTasks.length + datePlanned.length} task${dateTasks.length + datePlanned.length === 1 ? "" : "s"}` : ""].filter(Boolean);
            return <button type="button" key={date} className={`calendar-day${monthOf(date) !== month ? " is-other-month" : ""}${date === today ? " is-today" : ""}`} aria-pressed={date === selected} aria-label={parts.join(", ")} aria-current={date === today ? "date" : undefined} onClick={() => { choose(date); }}>
              <span className="calendar-date">{Number(date.slice(8))}</span>
              <span className="calendar-labels" aria-hidden="true">{labels.slice(0, 3).map((label) => <span key={label.key} className={`calendar-label ${label.kind}`}>{label.title}</span>)}{count > 3 && <span className="calendar-more">+{count - 3}</span>}</span>
              <span className="calendar-dots" aria-hidden="true">{labels.slice(0, 4).map((label) => <span key={label.key} className={`calendar-dot ${label.kind}`} />)}</span>
            </button>;
          })}</div>
        </section>

        <aside className="calendar-day-panel" aria-labelledby={`${prefix}-day`}>
          <h2 id={`${prefix}-day`}>{dayTitle(selected)}{selected === today && <span className="calendar-today-tag"> · Today</span>}</h2>
          {opening ? <p role="status" className="field-help">Opening your calendar…</p> : <DayList date={selected} events={dayEvents(selected)} tasks={dayTasks(selected)} planned={dayPlanned(selected)} busy={busy} preferences={preferences} onOpen={open} onComplete={(task, completed) => { void complete(task, completed); }} />}
        </aside>
      </div>}
    </main>

    <Dialog.Root open={dialog !== null} onOpenChange={(isOpen) => { if (!isOpen && !busy) { setDialog(null); setError(""); } }}>
      <Dialog.Portal><Dialog.Overlay className="task-modal-overlay" /><Dialog.Content className={`task-modal${dialog?.kind === "edit" ? " task-modal-editor" : ""}`} aria-describedby={dialog?.kind === "delete" ? `${prefix}-delete-help` : undefined} onEscapeKeyDown={(event) => { if (busy) { event.preventDefault(); } }} onOpenAutoFocus={(event) => { if (dialog?.kind === "delete") { event.preventDefault(); cancelDelete.current?.focus(); } }} onCloseAutoFocus={(event) => { event.preventDefault(); (returnFocus.current && document.contains(returnFocus.current) ? returnFocus.current : addButton.current)?.focus(); }}>
        <div className="task-modal-heading"><div className="task-modal-title"><Mochi mood={dialog?.kind === "delete" ? "waiting" : "hello"} size={44} /><Dialog.Title>{dialog?.kind === "edit" ? (dialog.event ? (dialog.event.repeat ? "Edit repeating event" : "Edit event") : "Add an event") : dialog?.event.repeat ? "Delete this repeating event?" : "Delete this event?"}</Dialog.Title></div><Dialog.Close className="task-modal-close" disabled={busy} aria-label="Close dialog">×</Dialog.Close></div>
        {dialog?.kind === "delete" && <Dialog.Description id={`${prefix}-delete-help`} className="field-help">{dialog.event.repeat ? `Remove just the one on ${dayTitle(dialog.event.startDate)}, or every repeat. This cannot be undone.` : "This removes the event from your calendar. This cannot be undone."}</Dialog.Description>}
        {error && <p className="account-error" role="alert">{error}</p>}
        {dialog?.kind === "edit" && <>
          {errorCode === "STALE" && dialog.event && <Button variant="outline" disabled={busy} onClick={() => { setDialog(null); setError(""); refresh(); }}>Discard changes and reload</Button>}
          <EventEditor key={`${dialog.event?.id ?? dialog.commandId}-${dialog.event?.version ?? 0}`} event={dialog.event} date={dialog.date} preferences={preferences} busy={busy}
            onCancel={() => { setDialog(null); setError(""); }}
            onDelete={dialog.event ? () => { setError(""); setDialog({ kind: "delete", event: dialog.event! }); } : undefined}
            onSave={async (draft: EventDraft, scope: EventScope) => {
              const event = dialog.event;
              const one = scope === "one" && event?.occurrence;
              const result = await perform(!event ? { kind: "create-event", commandId: dialog.commandId, draft } : one ? { kind: "update-event-occurrence", id: event.id, version: event.version, occurrence: event.occurrence!, draft } : { kind: "update-event", id: event.id, version: event.version, draft });
              if (result?.kind === "event") { setMessage(!event ? `“${result.event.title}” is on your calendar.` : one ? "Saved, just for this one." : "Event saved."); setDialog(null); if (one) { choose(draft.startDate); } else if (!result.event.repeat || !event) { choose(result.event.startDate); } refresh(); }
            }} />
        </>}
        {dialog?.kind === "delete" && <><p className="delete-task-name">{dialog.event.title}</p><div className="task-confirm-actions"><Button variant="outline" ref={cancelDelete} disabled={busy} onClick={() => { setDialog(null); setError(""); }}>Keep event</Button>{dialog.event.repeat && dialog.event.occurrence && <Button variant="outline" disabled={busy} onClick={() => { void perform({ kind: "skip-event", id: dialog.event.id, version: dialog.event.version, occurrence: dialog.event.occurrence! }).then((result) => { if (result?.kind === "event") { returnFocus.current = addButton.current; setDialog(null); setMessage("That one is gone; the rest still repeat."); refresh(); } }); }}>Just this one</Button>}<Button className="destructive-button" disabled={busy} onClick={() => { void perform({ kind: "delete-event", id: dialog.event.id, version: dialog.event.version }).then((result) => { if (result?.kind === "deleted") { returnFocus.current = addButton.current; setDialog(null); setMessage("Event deleted."); refresh(); } }); }}>{busy ? "Deleting…" : dialog.event.repeat ? "Every repeat" : "Delete event"}</Button></div></>}
      </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  </FoundationScreen>;
}
