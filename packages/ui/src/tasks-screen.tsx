"use client";
import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { Dialog, DropdownMenu, Tabs } from "radix-ui";
import { categoryColors, defaultTaskQuery, formatPreferenceDate, formatPreferenceTime, levelProgress, pointsForPriority, TaskActionError, type AccountClient, type AccountUser, type Preferences, type TaskRecord, type TaskCategory, type TaskCommand, type TaskQuery, type TaskResult } from "@mochi/api-contracts";
import { FoundationScreen } from "./foundation-screen";
import { Button } from "./components/button";
import { TaskEditor } from "./task-editor";
import { CategoryEditor } from "./category-editor";
import { Mochi } from "./mascot";
import { repeatLabel } from "./repeat";
import { TaskSteps } from "./task-steps";

type TaskUndo = { kind: "archive" | "complete" | "skip"; task: TaskRecord };
type TaskDialog = { kind: "edit"; task: TaskRecord | null; commandId: string } | { kind: "delete"; task: TaskRecord } | { kind: "categories" };
const sortLabels: Record<TaskQuery["sort"], string> = { soonest: "Soonest first", priority: "Important first", title: "A to Z", category: "By category", newest: "Newest first", oldest: "Oldest first", changed: "Recently changed" };
const sortOrder: TaskQuery["sort"][] = ["soonest", "priority", "title", "category", "newest", "oldest", "changed"];
function todayIn(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
// A pending task whose day has passed in its own timezone is "still waiting".
function isLate(task: TaskRecord) {
  const due = task.occurrence;
  return due.status === "pending" && Boolean(due.dueDate && due.timezone) && due.dueDate! < todayIn(due.timezone!);
}
function dueLabel(task: TaskRecord, preferences: Preferences) {
  const due = task.occurrence;
  if (!due.dueDate) { return "No due date"; }
  // The date-only intent is formatted without shifting it to a different zone.
  const date = formatPreferenceDate(new Date(`${due.dueDate}T12:00:00Z`), { ...preferences, timezone: "UTC" });
  const zone = due.timezone && due.timezone !== preferences.timezone ? ` · ${due.timezone}` : "";
  // An any-day-this-week or month repeat is open until the end of its period.
  if (task.repeat?.flexible) { return `Any day until ${date}${zone}`; }
  return `${date} · ${due.dueAt ? formatPreferenceTime(new Date(due.dueAt), { ...preferences, timezone: due.timezone! }) : "All day"}${zone}`;
}
function rowMeta(task: TaskRecord, preferences: Preferences, late: boolean) {
  const parts = [late ? `Still waiting · was due ${dueLabel(task, preferences)}` : dueLabel(task, preferences)];
  if (task.priority === "high") { parts.push("Important"); }
  if (task.repeat) { parts.push(repeatLabel(task.repeat)); }
  if (task.occurrence.status === "completed") { parts.unshift("Done"); }
  if (task.occurrence.status === "skipped") { parts.unshift("Skipped"); }
  return parts.join(" · ");
}

export function TasksScreen({ client, user, preferences, apiBaseUrl, onSettings, onHome, onTasks, onCalendar, onRoutines }: {
  client: AccountClient; user: AccountUser; preferences: Preferences; apiBaseUrl: string;
  onSettings: () => void; onHome: () => void; onTasks: () => void; onCalendar?: () => void; onRoutines?: () => void;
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

  // Search as you type, after a short pause; Enter searches at once.
  useEffect(() => {
    if (search === query.search) { return; }
    const timer = setTimeout(() => { setLoading(true); setQuery((current) => ({ ...current, search, page: 0 })); }, 350);
    return () => { clearTimeout(timer); };
  }, [search, query.search]);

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
    // A level up gets a little extra cheer, unless the level is hidden.
    const progress = result.progress;
    const level = progress ? levelProgress(progress.points).level : 1;
    const levelUp = completed && progress?.showLevel && result.task.occurrence.status === "completed" && task.occurrence.status !== "completed"
      && level > levelProgress(progress.points - pointsForPriority(task.priority)).level;
    setMessage(completed ? `Nicely done! “${task.title}” is ticked off.${levelUp ? ` You reached level ${level}!` : ""}` : `“${task.title}” is back on your list.`);
    setUndo(completed ? { kind: "complete", task: result.task } : null); setCheer(completed);
    // Show the server-confirmed row in place so keyboard focus stays on its checkbox
    // (the checkbox uses aria-disabled while busy for the same reason).
    if (query.status === "all") { setData((current) => current && { ...current, tasks: current.tasks.map((row) => row.id === task.id ? result.task : row) }); }
    else { refresh(); }
  }

  // Ticking a step changes only that step, so the row keeps its place and focus.
  async function tickStep(task: TaskRecord, stepId: string, done: boolean) {
    const result = await perform({ kind: "tick-step", id: task.id, stepId, done });
    if (result?.kind === "task") { setData((current) => current && { ...current, tasks: current.tasks.map((row) => row.id === task.id ? { ...row, steps: result.task.steps } : row) }); }
  }
  async function skip(task: TaskRecord) {
    const result = await perform({ kind: "skip-task", id: task.id, occurrenceId: task.occurrence.id });
    if (result?.kind !== "task") { return; }
    setMessage(`“${task.title}” is skipped this time.`); setUndo({ kind: "skip", task: result.task });
    if (query.status === "all") { setData((current) => current && { ...current, tasks: current.tasks.map((row) => row.id === task.id ? result.task : row) }); }
    else { refresh(); }
  }

  return <FoundationScreen apiBaseUrl={apiBaseUrl} accountName={user.name} onSettings={onSettings} preferences={preferences} activeView="tasks" onTasks={onTasks} onHome={onHome} onCalendar={onCalendar} onRoutines={onRoutines}>
    <main id="main-content" className="tasks-view">
      <div className="tasks-heading"><div className="tasks-title"><Mochi mood="hello" size={64} /><div><h1>Tasks</h1><p>A little room for what needs doing.</p></div></div>
        <div className="tasks-heading-actions"><Button variant="outline" onClick={(event) => { open({ kind: "categories" }, event); }}>Categories</Button><Button ref={addButton} onClick={(event) => { open({ kind: "edit", task: null, commandId: crypto.randomUUID() }, event); }}><svg className="button-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14" /></svg>Add task</Button></div>
      </div>
      <div className="task-toolbar">
        <Tabs.Root value={query.archived ? "archived" : "active"} onValueChange={(value) => { changeQuery({ ...query, archived: value === "archived", page: 0 }); }} className="task-tabs">
          <Tabs.List aria-label="Task view"><Tabs.Trigger value="active">Active{!query.archived && data && !loading ? ` · ${data.total}` : ""}</Tabs.Trigger><Tabs.Trigger value="archived">Archived</Tabs.Trigger></Tabs.List>
        </Tabs.Root>
        <form className="task-search" role="search" onSubmit={(event) => { event.preventDefault(); changeQuery({ ...query, search, page: 0 }); }}><label className="sr-only" htmlFor={`${filterId}-search`}>Search tasks</label><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg><input id={`${filterId}-search`} type="search" placeholder="Search tasks and notes…" maxLength={100} value={search} onChange={(event) => { setSearch(event.target.value); }} /></form>
      </div>
      <div className="task-chips" role="group" aria-label="Filter tasks">
        <button type="button" className={`filter-chip${query.category === "all" ? " is-on" : ""}`} aria-pressed={query.category === "all"} onClick={() => { changeQuery({ ...query, category: "all", page: 0 }); }}>Everything</button>
        {categories.map((category) => { const on = query.category === category.id; return <button type="button" key={category.id} className={`filter-chip category-${category.color}${on ? " is-on" : ""}`} aria-pressed={on} onClick={() => { changeQuery({ ...query, category: on ? "all" : category.id, page: 0 }); }}>{category.name}</button>; })}
        <span className="task-chips-divider" aria-hidden="true" />
        <button type="button" className={`filter-chip filter-plain${query.priority === "high" ? " is-on" : ""}`} aria-pressed={query.priority === "high"} onClick={() => { changeQuery({ ...query, priority: query.priority === "high" ? "all" : "high", page: 0 }); }}>Important only</button>
        <button type="button" className={`filter-chip filter-plain${query.schedule === "dated" ? " is-on" : ""}`} aria-pressed={query.schedule === "dated"} onClick={() => { changeQuery({ ...query, schedule: query.schedule === "dated" ? "all" : "dated", page: 0 }); }}>Has a date</button>
        {!query.archived && <button type="button" className={`filter-chip filter-plain${query.status === "pending" ? " is-on" : ""}`} aria-pressed={query.status === "pending"} onClick={() => { changeQuery({ ...query, status: query.status === "pending" ? "all" : "pending", page: 0 }); }}>Hide done</button>}
        <span className="task-chips-spacer" />
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger className="sort-button">Sort: {sortLabels[query.sort].toLowerCase()}<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6" /></svg></DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content className="task-menu" align="end" sideOffset={4}>
            <DropdownMenu.Label className="task-menu-label">Sort tasks</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value={query.sort} onValueChange={(value) => { changeQuery({ ...query, sort: value as TaskQuery["sort"], page: 0 }); }}>
              {sortOrder.map((sort) => <DropdownMenu.RadioItem key={sort} value={sort} className="task-menu-item">{sortLabels[sort]}<DropdownMenu.ItemIndicator className="task-menu-check"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12.5l4 4 8-9" /></svg></DropdownMenu.ItemIndicator></DropdownMenu.RadioItem>)}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      {message && !dialog && <p className={`account-message${cheer ? " task-cheer" : ""}`} role="status">{cheer && <Mochi mood="cheer" size={44} />}<span>{message} {undo && <button className="inline-action" disabled={busy} onClick={() => { void (undo.kind === "archive" ? archive(undo.task, false) : complete(undo.task, false)); }}>{undo.kind === "archive" ? "Undo archive" : "Undo"}</button>}</span></p>}
      {error && !dialog && <p className="account-error" role="alert">{error}</p>}
      <section aria-label="Task list" aria-busy={loading}>
        {loading ? <p role="status" className="task-empty">Opening your tasks…</p> : loadError ? <div className="task-empty"><p role="alert" className="account-error">{loadError}</p><Button variant="outline" onClick={refresh}>Try again</Button></div> : data?.tasks.length ? <>
          <ul className="task-list">{data.tasks.map((task) => { const done = task.occurrence.status === "completed"; const late = isLate(task); return <li key={task.id} className={`task-row${done ? " is-done" : ""}`}>
            {!query.archived && <button role="checkbox" aria-checked={done} className={`task-check${late ? " is-late" : ""}`} aria-disabled={busy} onClick={() => { if (!busy) { void complete(task, !done); } }} aria-label={`Done: ${task.title}`}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12.5l4 4 8-9" /></svg></button>}
            <div className="task-row-content"><button className="task-title" onClick={(event) => { open({ kind: "edit", task, commandId: crypto.randomUUID() }, event); }} aria-label={`Edit task ${task.title}`}>{task.title}</button>
              <p className={`task-due${late ? " is-late" : ""}`}>{rowMeta(task, preferences, late)}</p>
              <TaskSteps task={task} busy={busy} onTick={(row, stepId, done) => { void tickStep(row, stepId, done); }} />
            </div>
            {task.category && <span className={`category-chip category-${task.category.color}`}>{task.category.name}</span>}
            <DropdownMenu.Root modal={false}>
              <DropdownMenu.Trigger id={`${filterId}-more-${task.id}`} className="task-more" disabled={busy} aria-label={`More for ${task.title}`}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg></DropdownMenu.Trigger>
              <DropdownMenu.Portal><DropdownMenu.Content className="task-menu" align="end" sideOffset={4}>
                {task.repeat && !query.archived && task.occurrence.status === "pending" && <DropdownMenu.Item className="task-menu-item" onSelect={() => { void skip(task); }}>Skip this time</DropdownMenu.Item>}
                <DropdownMenu.Item className="task-menu-item" onSelect={() => { void archive(task, !query.archived); }}>{query.archived ? "Restore" : "Archive"}</DropdownMenu.Item>
                <DropdownMenu.Item className="task-menu-item is-danger" onSelect={() => { returnFocus.current = document.getElementById(`${filterId}-more-${task.id}`); setError(""); setErrorCode(""); setMessage(""); setDialog({ kind: "delete", task }); }}>Delete…</DropdownMenu.Item>
              </DropdownMenu.Content></DropdownMenu.Portal>
            </DropdownMenu.Root>
          </li>; })}</ul>
          <div className="task-pagination"><p>{query.page * 30 + 1}–{query.page * 30 + data.tasks.length} of {data.total}</p><Button variant="outline" disabled={query.page === 0} onClick={() => { changeQuery({ ...query, page: query.page - 1 }); }}>Previous</Button><Button variant="outline" disabled={(query.page + 1) * 30 >= data.total} onClick={() => { changeQuery({ ...query, page: query.page + 1 }); }}>Next</Button></div>
        </> : <div className="task-empty"><Mochi mood="empty" size={110} /><h2>{query.search || query.category !== "all" || query.priority !== "all" || query.schedule !== "all" || query.status !== "all" ? "No tasks match these filters." : query.archived ? "No archived tasks." : "What’s on your mind?"}</h2><p>{query.archived ? "Archived tasks will stay here until you restore or delete them." : "Add a task with a due date, or leave it open for whenever you’re ready."}</p></div>}
      </section>
    </main>
    <Dialog.Root open={dialog !== null} onOpenChange={(open) => { if (!open && !busy) { setDialog(null); setError(""); } }}>
      <Dialog.Portal><Dialog.Overlay className="task-modal-overlay" /><Dialog.Content className={`task-modal${dialog?.kind === "edit" ? " task-modal-editor" : ""}`} aria-describedby={dialog?.kind === "edit" ? undefined : `${filterId}-dialog-help`} onEscapeKeyDown={(event) => { if (busy) { event.preventDefault(); } }} onOpenAutoFocus={(event) => { if (dialog?.kind === "delete") { event.preventDefault(); cancelDelete.current?.focus(); } }} onCloseAutoFocus={(event) => { event.preventDefault(); (returnFocus.current && document.contains(returnFocus.current) ? returnFocus.current : addButton.current)?.focus(); }}>
        <div className="task-modal-heading"><div className="task-modal-title"><Mochi mood={dialog?.kind === "delete" ? "waiting" : "hello"} size={44} /><Dialog.Title>{dialog?.kind === "edit" ? (dialog.task ? "Edit task" : "Add a task") : dialog?.kind === "delete" ? "Delete this task?" : "Categories"}</Dialog.Title></div><Dialog.Close className="task-modal-close" disabled={busy} aria-label="Close dialog">×</Dialog.Close></div>
        {dialog?.kind !== "edit" && <Dialog.Description id={`${filterId}-dialog-help`} className="field-help">{dialog?.kind === "delete" ? "This permanently removes the task and all its history. This cannot be undone." : "Give related tasks a name, colour and icon."}</Dialog.Description>}
        {error && <p className="account-error" role="alert">{error}</p>}{message && <p className="account-message" role="status">{message}</p>}
        {dialog?.kind === "edit" && <>
          {errorCode === "STALE" && dialog.task && <Button variant="outline" disabled={busy} onClick={() => { void perform({ kind: "get-task", id: dialog.task!.id }).then((result) => { if (result?.kind === "task") { setDialog({ ...dialog, task: result.task }); } }); }}>Discard changes and reload</Button>}
          <TaskEditor key={`${dialog.task?.id ?? dialog.commandId}-${dialog.task?.version ?? 0}`} task={dialog.task} preferences={preferences} categories={categories} busy={busy}
            onCancel={() => { setDialog(null); setError(""); }}
            onArchive={dialog.task && !query.archived ? () => { const task = dialog.task!; setDialog(null); void archive(task, true); } : undefined}
            onDelete={dialog.task ? () => { setError(""); setDialog({ kind: "delete", task: dialog.task! }); } : undefined}
            onCreateCategory={async (name) => {
              const result = await perform({ kind: "create-category", commandId: crypto.randomUUID(), draft: { name, color: categoryColors[categories.length % categoryColors.length]!, icon: "home" } });
              if (result?.kind !== "category") { return null; }
              setCategories((previous) => [...previous, result.category].sort((a, b) => a.name.localeCompare(b.name))); return result.category;
            }}
            onSave={async (draft) => {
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
