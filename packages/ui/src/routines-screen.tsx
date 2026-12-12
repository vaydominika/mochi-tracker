"use client";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { formatPreferenceDate, TaskActionError, type AccountClient, type AccountUser, type Preferences, type Routine, type TaskCategory, type TaskCommand, type TaskRecord, type TaskResult } from "@mochi/api-contracts";
import { FoundationScreen } from "./foundation-screen";
import { Button } from "./components/button";
import { Mochi } from "./mascot";
import { TaskEditor } from "./task-editor";
import { repeatLabel } from "./repeat";

const historyWords = { completed: "done", skipped: "skipped", waiting: "still waiting" } as const;
function noon(date: string) { return new Date(`${date}T12:00:00Z`); }
function daysBetween(from: string, to: string) { return Math.round((noon(to).getTime() - noon(from).getTime()) / 86400000); }
// "Tomorrow", "Mon 14", or the saved date format further away.
function nextLabel(date: string, today: string, preferences: Preferences) {
  const days = daysBetween(today, date);
  if (days === 1) { return "Tomorrow"; }
  if (days < 7) { return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric" }).format(noon(date)); }
  return formatPreferenceDate(noon(date), { ...preferences, timezone: "UTC" });
}
function lastDoneLabel(lastDone: string | null, today: string, preferences: Preferences) {
  if (!lastDone) { return "Not done yet"; }
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: preferences.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(lastDone));
  const days = daysBetween(date, today);
  if (days <= 0) { return "Last done today"; }
  if (days === 1) { return "Last done yesterday"; }
  if (days < 7) { return `Last done ${days} days ago`; }
  return `Last done ${formatPreferenceDate(noon(date), { ...preferences, timezone: "UTC" })}`;
}

export function RoutinesScreen({ client, user, preferences, apiBaseUrl, onSettings, onHome, onTasks, onCalendar, onRoutines }: {
  client: AccountClient; user: AccountUser; preferences: Preferences; apiBaseUrl: string;
  onSettings: () => void; onHome: () => void; onTasks: () => void; onCalendar?: () => void; onRoutines: () => void;
}) {
  const [data, setData] = useState<{ date: string; routines: Routine[] } | null>(null);
  const [categories, setCategories] = useState<TaskCategory[]>([]);
  const [loadedFor, setLoadedFor] = useState(-1);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [message, setMessage] = useState("");
  const [cheer, setCheer] = useState(false);
  const [editing, setEditing] = useState<TaskRecord | null>(null);
  const active = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const loading = loadedFor !== attempt;

  useEffect(() => {
    active.current = true;
    let current = true;
    void Promise.all([client.tasks({ kind: "list-routines" }), client.tasks({ kind: "list-categories" })]).then(([result, list]) => {
      if (!current || result.kind !== "routines") { return; }
      setData(result); if (list.kind === "categories") { setCategories(list.categories); }
      setLoadError(""); setLoadedFor(attempt);
    }).catch(() => { if (current) { setLoadError("We couldn’t open your routines. Check your connection and try again."); setLoadedFor(attempt); } });
    return () => { current = false; active.current = false; };
  }, [client, attempt]);

  function refresh() { setLoadError(""); setAttempt((value) => value + 1); }
  async function perform(command: TaskCommand): Promise<TaskResult | null> {
    setBusy(true); setError(""); setErrorCode(""); setMessage(""); setCheer(false);
    try { const result = await client.tasks(command); return active.current ? result : null; }
    catch (cause) {
      if (active.current) { setError(cause instanceof Error ? cause.message : "This could not be saved. Try again."); setErrorCode(cause instanceof TaskActionError ? cause.code : ""); }
      return null;
    } finally { if (active.current) { setBusy(false); } }
  }
  async function complete(task: TaskRecord, completed: boolean) {
    const result = await perform({ kind: "complete-task", id: task.id, occurrenceId: task.occurrence.id, completed });
    if (result?.kind !== "task") { return; }
    setMessage(completed ? `Yay! “${task.title}” is done.` : `“${task.title}” is back on your list.`); setCheer(completed);
    setData((current) => current && { ...current, routines: current.routines.map((routine) => routine.task.occurrence.id === task.occurrence.id ? { ...routine, task: result.task } : routine) });
    // Last done and the 30-day count come from the server, so fetch them again quietly.
    refresh();
  }
  function edit(task: TaskRecord, event: MouseEvent<HTMLElement>) { returnFocus.current = event.currentTarget; setError(""); setErrorCode(""); setMessage(""); setEditing(task); }

  const routines = data?.routines ?? [];
  const today = data?.date ?? "";

  return <FoundationScreen apiBaseUrl={apiBaseUrl} accountName={user.name} onSettings={onSettings} preferences={preferences} activeView="routines" onTasks={onTasks} onHome={onHome} onCalendar={onCalendar} onRoutines={onRoutines}>
    <main id="main-content" className="tasks-view routines-view">
      <div className="tasks-heading">
        <div className="tasks-title"><Mochi mood="hello" size={64} /><div><h1 ref={heading} tabIndex={-1}>Routines</h1><p>The little things that come round again.</p></div></div>
      </div>
      {message && !editing && <p className={`account-message${cheer ? " task-cheer" : ""}`} role="status">{cheer && <Mochi mood="cheer" size={44} />}<span>{message}</span></p>}
      {error && !editing && <p className="account-error" role="alert">{error}</p>}
      <section aria-label="Your routines" aria-busy={loading}>
        {loading && !data ? <p role="status" className="task-empty">Opening your routines…</p> : loadError ? <div className="task-empty"><p role="alert" className="account-error">{loadError}</p><Button variant="outline" onClick={refresh}>Try again</Button></div> : routines.length === 0 ? <div className="task-empty"><Mochi mood="empty" size={110} /><h2>No routines yet.</h2><p>Give a task a repeat (daily, weekly, monthly or yearly) and it will live here too.</p><Button variant="outline" onClick={onTasks}>Go to Tasks</Button></div> : <ul className="routine-list">{routines.map((routine) => {
          const task = routine.task;
          const started = (task.occurrence.windowStart ?? task.occurrence.dueDate ?? "") <= today;
          const done = task.occurrence.status === "completed";
          const showCheck = started && task.occurrence.status !== "skipped";
          return <li key={task.id} className={`routine-card${done ? " is-done" : ""}`}>
            <div className="routine-head">
              {showCheck && <button role="checkbox" aria-checked={done} className="task-check" aria-disabled={busy} onClick={() => { if (!busy) { void complete(task, !done); } }} aria-label={`Done: ${task.title}`}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12.5l4 4 8-9" /></svg></button>}
              <div className="routine-title">
                <h2><button type="button" className="task-title" aria-label={`Edit routine ${task.title}`} onClick={(event) => { edit(task, event); }}>{task.title}</button></h2>
                <p className="routine-rule">{task.repeat ? repeatLabel(task.repeat) : ""}{task.occurrence.dueTime ? ` · ${task.occurrence.dueTime}` : ""}</p>
              </div>
              {task.category && <span className={`category-chip category-${task.category.color}`}>{task.category.name}</span>}
            </div>
            <dl className="routine-facts">
              <div><dt>Next</dt><dd>{routine.next.length ? routine.next.map((date) => nextLabel(date, today, preferences)).join(", ") : "Finished"}</dd></div>
              <div><dt>Lately</dt><dd>
                {routine.history.length === 0 ? <span className="field-help">Nothing yet</span> : <span className="routine-history"><span className="sr-only">{routine.history.map((entry) => `${formatPreferenceDate(noon(entry.date), { ...preferences, timezone: "UTC" })} ${historyWords[entry.status]}`).join(", ")}</span>
                  {[...routine.history].reverse().map((entry) => <span key={entry.date} aria-hidden="true" title={`${formatPreferenceDate(noon(entry.date), { ...preferences, timezone: "UTC" })}: ${historyWords[entry.status]}`} className={`routine-dot is-${entry.status}`} />)}</span>}
              </dd></div>
              <div><dt>Done</dt><dd>{lastDoneLabel(routine.lastDone, today, preferences)}{routine.doneLast30 > 0 ? ` · ${routine.doneLast30} time${routine.doneLast30 === 1 ? "" : "s"} in 30 days` : ""}</dd></div>
            </dl>
          </li>;
        })}</ul>}
      </section>
    </main>
    <Dialog.Root open={editing !== null} onOpenChange={(open) => { if (!open && !busy) { setEditing(null); setError(""); } }}>
      <Dialog.Portal><Dialog.Overlay className="task-modal-overlay" /><Dialog.Content className="task-modal task-modal-editor" aria-describedby={undefined} onEscapeKeyDown={(event) => { if (busy) { event.preventDefault(); } }} onCloseAutoFocus={(event) => { event.preventDefault(); (returnFocus.current && document.contains(returnFocus.current) ? returnFocus.current : heading.current)?.focus(); }}>
        <div className="task-modal-heading"><div className="task-modal-title"><Mochi mood="hello" size={44} /><Dialog.Title>Edit routine</Dialog.Title></div><Dialog.Close className="task-modal-close" disabled={busy} aria-label="Close dialog">×</Dialog.Close></div>
        {error && <p className="account-error" role="alert">{error}</p>}
        {editing && <>
          {errorCode === "STALE" && <Button variant="outline" disabled={busy} onClick={() => { void perform({ kind: "get-task", id: editing.id }).then((result) => { if (result?.kind === "task") { setEditing(result.task); } }); }}>Discard changes and reload</Button>}
          <TaskEditor key={`${editing.id}-${editing.version}`} task={editing} preferences={preferences} categories={categories} busy={busy}
            onCancel={() => { setEditing(null); setError(""); }}
            onSave={async (draft) => {
              const result = await perform({ kind: "update-task", id: editing.id, version: editing.version, draft });
              if (result?.kind === "task") { setMessage(result.task.repeat ? "Routine saved." : `“${result.task.title}” no longer repeats, so it now lives in Tasks only.`); setEditing(null); refresh(); }
            }} />
        </>}
      </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  </FoundationScreen>;
}
