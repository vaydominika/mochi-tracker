"use client";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { Dialog, Tabs } from "radix-ui";
import { defaultTaskQuery, formatPreferenceDate, formatPreferenceTime, TaskActionError, type AccountClient, type AccountUser, type Preferences, type TaskRecord, type TaskCategory, type TaskCommand, type TaskQuery, type TaskResult } from "@mochi/api-contracts";
import { FoundationScreen } from "./foundation-screen";
import { Button } from "./components/button";
import { Disclosure } from "./components/disclosure";
import { PreferenceSelect } from "./components/preference-picker";
import { TaskEditor } from "./task-editor";
import { CategoryEditor, categorySymbols } from "./category-editor";
import { Mochi } from "./mascot";
import { repeatLabel } from "./repeat";

type TaskUndo = { kind: "archive" | "complete" | "skip"; task: TaskRecord };
type TaskDialog = { kind: "edit"; task: TaskRecord | null; commandId: string } | { kind: "delete"; task: TaskRecord } | { kind: "categories" };
function dueLabel(task: TaskRecord, preferences: Preferences) {
  const due = task.occurrence;
  if (!due.dueDate) { return "No due date"; }
  // The date-only intent is formatted without shifting it to a different zone.
  const date = formatPreferenceDate(new Date(`${due.dueDate}T12:00:00Z`), { ...preferences, timezone: "UTC" });
  // An any-day-this-week or month repeat is open until the end of its period.
  if (task.repeat?.flexible) { return `Any day until ${date} · ${due.timezone}`; }
  return `${date} · ${due.dueAt ? formatPreferenceTime(new Date(due.dueAt), { ...preferences, timezone: due.timezone! }) : "All day"} · ${due.timezone}`;
}

export function TasksScreen({ client, user, preferences, apiBaseUrl, onSettings, onHome, onTasks }: {
  client: AccountClient; user: AccountUser; preferences: Preferences; apiBaseUrl: string;
  onSettings: () => void; onHome: () => void; onTasks: () => void;
}) {
  const [query, setQuery] = useState<TaskQuery>(defaultTaskQuery);
  const [search, setSearch] = useState("");
  const [data, setData] = useState<Extract<TaskResult, { kind: "tasks" }> | null>(null);
  const [categories, setCategories] = useState<TaskCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [dialog, setDialog] = useState<TaskDialog | null>(null);
  const [undo, setUndo] = useState<TaskUndo | null>(null);
  const [cheer, setCheer] = useState(false);
  const active = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const filterId = useId();
  useEffect(() => {
    active.current = true;
    let current = true;
    void Promise.all([client.tasks({ kind: "list-tasks", query }), client.tasks({ kind: "list-categories" })]).then(([tasks, groups]) => {
      if (!current || tasks.kind !== "tasks" || groups.kind !== "categories") { return; }
      setData(tasks); setCategories(groups.categories); setLoadError(""); setLoading(false);
      if (tasks.tasks.length === 0 && tasks.total > 0 && query.page > 0) { setQuery({ ...query, page: Math.max(0, Math.ceil(tasks.total / 30) - 1) }); }
    }).catch(() => { if (current) { setLoadError("We couldn’t load your tasks. Check your connection and try again."); setLoading(false); } });
    return () => { current = false; active.current = false; };
  }, [client, query, attempt]);

  function refresh() { setLoading(true); setAttempt((value) => value + 1); }
  function changeQuery(next: TaskQuery) { setLoading(true); setQuery(next); }
  function open(next: TaskDialog, event: MouseEvent<HTMLElement>) { returnFocus.current = event.currentTarget; setError(""); setErrorCode(""); setMessage(""); setDialog(next); }
  async function perform(command: TaskCommand): Promise<TaskResult | null> {
    setBusy(true); setError(""); setErrorCode(""); setMessage(""); setCheer(false);
    try { const result = await client.tasks(command); return active.current ? result : null; }
    catch (cause) {
      if (active.current) {
        setError(cause instanceof Error ? cause.message : "This task action could not be completed. Try again.");
        setErrorCode(cause instanceof TaskActionError ? cause.code : "UNAVAILABLE");
        if (cause instanceof TaskActionError && cause.code === "STALE") { refresh(); }
      }
      return null;
    } finally { if (active.current) { setBusy(false); } }
  }
  async function archive(task: TaskRecord, archived: boolean) {
    const result = await perform({ kind: "archive-task", id: task.id, version: task.version, archived });
    if (result?.kind === "task") { setMessage(archived ? "Task archived." : "Task restored."); setUndo(archived ? { kind: "archive", task: result.task } : null); refresh(); }
  }
  async function complete(task: TaskRecord, completed: boolean) {
    const result = await perform({ kind: "complete-task", id: task.id, occurrenceId: task.occurrence.id, completed });
    if (result?.kind !== "task") { return; }
    setMessage(completed ? `Nicely done! “${task.title}” is ticked off.` : `“${task.title}” is back on your list.`);
    setUndo(completed ? { kind: "complete", task: result.task } : null); setCheer(completed);
    // Show the server-confirmed row in place so keyboard focus stays on its checkbox
    // (the checkbox uses aria-disabled while busy for the same reason).
    if (query.status === "all") { setData((current) => current && { ...current, tasks: current.tasks.map((row) => row.id === task.id ? result.task : row) }); }
    else { refresh(); }
  }

  async function skip(task: TaskRecord) {
    const result = await perform({ kind: "skip-task", id: task.id, occurrenceId: task.occurrence.id });
    if (result?.kind !== "task") { return; }
    setMessage(`“${task.title}” is skipped this time.`); setUndo({ kind: "skip", task: result.task });
    if (query.status === "all") { setData((current) => current && { ...current, tasks: current.tasks.map((row) => row.id === task.id ? result.task : row) }); }
    else { refresh(); }
  }

  return <FoundationScreen apiBaseUrl={apiBaseUrl} accountName={user.name} onSettings={onSettings} preferences={preferences} activeView="tasks" onTasks={onTasks} onHome={onHome}>
    <main id="main-content" className="tasks-view">
      <nav className="mobile-workspace-nav" aria-label="Workspace"><button onClick={onHome}>My Day</button><span aria-current="page">Tasks</span></nav>
      <div className="tasks-heading"><div className="tasks-title"><Mochi mood="hello" size={64} /><div><h1>Tasks</h1><p>A little room for what needs doing.</p></div></div><Button ref={addButton} onClick={(event) => { open({ kind: "edit", task: null, commandId: crypto.randomUUID() }, event); }}>Add task</Button></div>
      <Tabs.Root value={query.archived ? "archived" : "active"} onValueChange={(value) => { changeQuery({ ...query, archived: value === "archived", page: 0 }); }} className="task-tabs">
        <Tabs.List aria-label="Task view"><Tabs.Trigger value="active">Active</Tabs.Trigger><Tabs.Trigger value="archived">Archived</Tabs.Trigger></Tabs.List>
      </Tabs.Root>
      <div className="task-toolbar">
        <form className="task-search" onSubmit={(event) => { event.preventDefault(); changeQuery({ ...query, search, page: 0 }); }}><label className="sr-only" htmlFor={`${filterId}-search`}>Search tasks</label><input id={`${filterId}-search`} placeholder="Search tasks and notes…" maxLength={100} value={search} onChange={(event) => { setSearch(event.target.value); }} /><Button type="submit" variant="outline">Search</Button></form>
        <Button variant="outline" onClick={(event) => { open({ kind: "categories" }, event); }}>Categories</Button>
      </div>
      <Disclosure label="Filters and sorting"><div className="task-filters">
        <div className="account-field"><label htmlFor={`${filterId}-category`}>Filter category</label><PreferenceSelect id={`${filterId}-category`} value={query.category} onChange={(value) => { changeQuery({ ...query, category: value, page: 0 }); }} disabled={busy} options={[{ value: "all", label: "All categories" }, { value: "none", label: "No category" }, ...categories.map((category) => ({ value: category.id, label: category.name }))]} /></div>
        <div className="account-field"><label htmlFor={`${filterId}-priority`}>Filter priority</label><PreferenceSelect id={`${filterId}-priority`} value={query.priority} onChange={(value) => { changeQuery({ ...query, priority: value as TaskQuery["priority"], page: 0 }); }} disabled={busy} options={[{ value: "all", label: "All priorities" }, { value: "high", label: "High" }, { value: "normal", label: "Normal" }, { value: "low", label: "Low" }]} /></div>
        <div className="account-field"><label htmlFor={`${filterId}-schedule`}>Filter due date</label><PreferenceSelect id={`${filterId}-schedule`} value={query.schedule} onChange={(value) => { changeQuery({ ...query, schedule: value as TaskQuery["schedule"], page: 0 }); }} disabled={busy} options={[{ value: "all", label: "Any date" }, { value: "dated", label: "With a due date" }, { value: "undated", label: "No due date" }]} /></div>
        <div className="account-field"><label htmlFor={`${filterId}-status`}>Filter status</label><PreferenceSelect id={`${filterId}-status`} value={query.status} onChange={(value) => { changeQuery({ ...query, status: value as TaskQuery["status"], page: 0 }); }} disabled={busy} options={[{ value: "all", label: "To do and done" }, { value: "pending", label: "Still to do" }, { value: "completed", label: "Done" }]} /></div>
        <div className="account-field"><label htmlFor={`${filterId}-sort`}>Sort tasks</label><PreferenceSelect id={`${filterId}-sort`} value={query.sort} onChange={(value) => { changeQuery({ ...query, sort: value as TaskQuery["sort"], page: 0 }); }} disabled={busy} options={[{ value: "newest", label: "Newest first" }, { value: "priority", label: "Priority" }, { value: "title", label: "Title" }]} /></div>
      </div></Disclosure>
      {message && !dialog && <p className={`account-message${cheer ? " task-cheer" : ""}`} role="status">{cheer && <Mochi mood="cheer" size={44} />}<span>{message} {undo && <button className="inline-action" disabled={busy} onClick={() => { void (undo.kind === "archive" ? archive(undo.task, false) : complete(undo.task, false)); }}>{undo.kind === "archive" ? "Undo archive" : "Undo"}</button>}</span></p>}
      {error && !dialog && <p className="account-error" role="alert">{error}</p>}
      <section aria-label="Task list" aria-busy={loading}>
        {loading ? <p role="status" className="task-empty">Opening your tasks…</p> : loadError ? <div className="task-empty"><p role="alert" className="account-error">{loadError}</p><Button variant="outline" onClick={refresh}>Try again</Button></div> : data?.tasks.length ? <>
          <ul className="task-list">{data.tasks.map((task) => { const done = task.occurrence.status === "completed"; return <li key={task.id} className={`task-row${done ? " is-done" : ""}`}>
            {!query.archived && <button role="checkbox" aria-checked={done} className="task-check" aria-disabled={busy} onClick={() => { if (!busy) { void complete(task, !done); } }} aria-label={`Done: ${task.title}`}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12.5l4 4 8-9" /></svg></button>}
            <div className="task-row-content"><button className="task-title" onClick={(event) => { open({ kind: "edit", task, commandId: crypto.randomUUID() }, event); }} aria-label={`Edit task ${task.title}`}>{task.title}</button>
              <p className="task-due">{dueLabel(task, preferences)}</p>
              {task.notes && <p className="task-notes">{task.notes}</p>}
              <div className="task-tags">{done && <span className="done-tag">Done</span>}{task.occurrence.status === "skipped" && <span className="skipped-tag">Skipped</span>}{task.repeat && <span className="repeat-tag"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></svg>{repeatLabel(task.repeat)}</span>}{task.category && <span className={`category-chip category-${task.category.color}`}><span aria-hidden="true">{categorySymbols[task.category.icon]}</span> {task.category.name}</span>}<span className={`priority-tag priority-${task.priority}`}>{task.priority[0]!.toUpperCase() + task.priority.slice(1)} priority</span></div>
            </div>
            <div className="task-actions">{task.repeat && !query.archived && task.occurrence.status === "pending" && <button disabled={busy} onClick={() => { void skip(task); }} aria-label={`Skip this time: ${task.title}`}>Skip</button>}<button disabled={busy} onClick={() => { void archive(task, !query.archived); }} aria-label={`${query.archived ? "Restore" : "Archive"} task ${task.title}`}>{query.archived ? "Restore" : "Archive"}</button><button disabled={busy} onClick={(event) => { open({ kind: "delete", task }, event); }} aria-label={`Delete task ${task.title}`}>Delete</button></div>
          </li>; })}</ul>
          <div className="task-pagination"><p>{query.page * 30 + 1}–{query.page * 30 + data.tasks.length} of {data.total}</p><Button variant="outline" disabled={query.page === 0} onClick={() => { changeQuery({ ...query, page: query.page - 1 }); }}>Previous</Button><Button variant="outline" disabled={(query.page + 1) * 30 >= data.total} onClick={() => { changeQuery({ ...query, page: query.page + 1 }); }}>Next</Button></div>
        </> : <div className="task-empty"><Mochi mood="empty" size={110} /><h2>{query.search || query.category !== "all" || query.priority !== "all" || query.schedule !== "all" || query.status !== "all" ? "No tasks match these filters." : query.archived ? "No archived tasks." : "What’s on your mind?"}</h2><p>{query.archived ? "Archived tasks will stay here until you restore or delete them." : "Add a task with a due date, or leave it open for whenever you’re ready."}</p></div>}
      </section>
    </main>
    <Dialog.Root open={dialog !== null} onOpenChange={(open) => { if (!open && !busy) { setDialog(null); setError(""); } }}>
      <Dialog.Portal><Dialog.Overlay className="task-modal-overlay" /><Dialog.Content className="task-modal" onEscapeKeyDown={(event) => { if (busy) { event.preventDefault(); } }} onOpenAutoFocus={(event) => { if (dialog?.kind === "delete") { event.preventDefault(); cancelDelete.current?.focus(); } }} onCloseAutoFocus={(event) => { event.preventDefault(); (returnFocus.current && document.contains(returnFocus.current) ? returnFocus.current : addButton.current)?.focus(); }}>
        <div className="task-modal-heading"><div className="task-modal-title"><Mochi mood={dialog?.kind === "delete" ? "waiting" : "hello"} size={44} /><Dialog.Title>{dialog?.kind === "edit" ? (dialog.task ? "Edit task" : "Add a task") : dialog?.kind === "delete" ? "Delete this task?" : "Categories"}</Dialog.Title></div><Dialog.Close className="task-modal-close" disabled={busy} aria-label="Close dialog">×</Dialog.Close></div>
        <Dialog.Description className="field-help">{dialog?.kind === "delete" ? "This permanently removes the task and all its history. This cannot be undone." : dialog?.kind === "categories" ? "Give related tasks a name, colour and icon." : "A title is enough. Add the other details whenever they help."}</Dialog.Description>
        {error && <p className="account-error" role="alert">{error}</p>}{message && <p className="account-message" role="status">{message}</p>}
        {dialog?.kind === "edit" && <>
          {errorCode === "STALE" && dialog.task && <Button variant="outline" disabled={busy} onClick={() => { void perform({ kind: "get-task", id: dialog.task!.id }).then((result) => { if (result?.kind === "task") { setDialog({ ...dialog, task: result.task }); } }); }}>Discard changes and reload</Button>}
          <TaskEditor key={`${dialog.task?.id ?? dialog.commandId}-${dialog.task?.version ?? 0}`} task={dialog.task} preferences={preferences} categories={categories} busy={busy} onSave={async (draft) => {
            const result = await perform(dialog.task ? { kind: "update-task", id: dialog.task.id, version: dialog.task.version, draft } : { kind: "create-task", commandId: dialog.commandId, draft });
            if (result?.kind === "task") { setMessage(dialog.task ? "Task saved." : "Task added."); setDialog(null); setUndo(null); setCheer(false); if (!dialog.task) { setSearch(""); changeQuery({ ...defaultTaskQuery }); } else { refresh(); } }
          }} />
        </>}
        {dialog?.kind === "categories" && <CategoryEditor categories={categories} busy={busy} onSave={async (draft, current, commandId) => {
          const result = await perform(current ? { kind: "update-category", id: current.id, version: current.version, draft } : { kind: "create-category", commandId, draft });
          if (result?.kind !== "category") { return null; }
          setCategories((previous) => [...previous.filter((category) => category.id !== result.category.id), result.category].sort((a, b) => a.name.localeCompare(b.name))); setMessage("Category saved."); refresh(); return result.category;
        }} />}
        {dialog?.kind === "delete" && <><p className="delete-task-name">{dialog.task.title}</p><div className="task-confirm-actions"><Button variant="outline" ref={cancelDelete} disabled={busy} onClick={() => { setDialog(null); setError(""); }}>Keep task</Button><Button className="destructive-button" disabled={busy} onClick={() => { void perform({ kind: "delete-task", id: dialog.task.id, version: dialog.task.version }).then((result) => { if (result?.kind === "deleted") { setDialog(null); setUndo(null); setMessage("Task permanently deleted."); refresh(); } }); }}>{busy ? "Deleting…" : "Delete permanently"}</Button></div></>}
      </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  </FoundationScreen>;
}
