"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { categoryColors, defaultTaskQuery, formatPreferenceDate, TaskActionError, type TaskCategory, type TaskRecord } from "@mochi/api-contracts";
import { Mochi } from "./mascot";
import { TaskEditor } from "./task-editor";
import { usePlaces } from "./places";

function SearchIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>;
}

// Quick search: find any task by name from anywhere (Ctrl+K, or the search
// button), then open it to edit or tick it off without leaving the screen.
export function QuickSearch() {
  const places = usePlaces();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [results, setResults] = useState<TaskRecord[] | null>(null);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<TaskRecord | null>(null);
  const [categories, setCategories] = useState<TaskCategory[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  const prefix = useId();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); };
  }, []);

  useEffect(() => {
    if (!open || !places) { return; }
    const search = text.trim();
    if (!search) { return; }
    let current = true;
    const timer = setTimeout(() => {
      void places.client.tasks({ kind: "list-tasks", query: { ...defaultTaskQuery, search: search.slice(0, 100), sort: "soonest" } }).then((result) => {
        if (current && result.kind === "tasks") { setResults(result.tasks.slice(0, 8)); setTotal(result.total); setFailed(false); }
      }).catch(() => { if (current) { setFailed(true); } });
    }, 200);
    return () => { current = false; clearTimeout(timer); };
  }, [open, text, places]);

  if (!places) { return null; }
  const { client, preferences } = places;

  function close() {
    setOpen(false); setEditing(null); setText(""); setResults(null); setError("");
    if (changed) { setChanged(false); places?.onTasksChanged(); }
  }
  async function openTask(task: TaskRecord) {
    setError("");
    if (categories.length === 0) {
      try { const list = await client.tasks({ kind: "list-categories" }); if (list.kind === "categories") { setCategories(list.categories); } } catch { /* The editor works without categories. */ }
    }
    setEditing(task);
  }
  async function run<T>(action: () => Promise<T>): Promise<T | null> {
    setBusy(true); setError("");
    try { return await action(); }
    catch (cause) { setError(cause instanceof TaskActionError || cause instanceof Error ? cause.message : "This could not be saved. Try again."); return null; }
    finally { setBusy(false); }
  }
  const dueText = (task: TaskRecord) => {
    if (task.occurrence.status === "completed") { return "Done"; }
    if (!task.occurrence.dueDate) { return "No date"; }
    return `${formatPreferenceDate(new Date(`${task.occurrence.dueDate}T12:00:00Z`), { ...preferences, timezone: "UTC" })}${task.occurrence.dueTime ? ` · ${task.occurrence.dueTime}` : ""}`;
  };

  return <>
    <button type="button" className="workspace-nav-item rail-search" onClick={() => { setOpen(true); }} aria-keyshortcuts="Control+K Meta+K"><SearchIcon /> Search<kbd aria-hidden="true">Ctrl K</kbd></button>
    <button type="button" className="phone-search" aria-label="Search tasks" onClick={() => { setOpen(true); }}><SearchIcon /></button>
    <Dialog.Root open={open} onOpenChange={(next) => { if (next) { setOpen(true); } else if (!busy) { close(); } }}>
      <Dialog.Portal><Dialog.Overlay className="task-modal-overlay" /><Dialog.Content className={`task-modal quick-search${editing ? " task-modal-editor" : ""}`} aria-describedby={undefined} onOpenAutoFocus={(event) => { event.preventDefault(); input.current?.focus(); }}>
        <div className="task-modal-heading"><div className="task-modal-title"><Mochi mood="hello" size={44} /><Dialog.Title>{editing ? "Edit task" : "Find a task"}</Dialog.Title></div><Dialog.Close className="task-modal-close" disabled={busy} aria-label="Close dialog">×</Dialog.Close></div>
        {error && <p className="account-error" role="alert">{error}</p>}
        {editing ? <TaskEditor key={`${editing.id}-${editing.version}`} task={editing} preferences={preferences} categories={categories} busy={busy}
          onCancel={() => { setEditing(null); setError(""); }}
          onCreateCategory={async (name) => {
            const result = await run(() => client.tasks({ kind: "create-category", commandId: crypto.randomUUID(), draft: { name, color: categoryColors[categories.length % categoryColors.length]!, icon: "home" } }));
            if (result?.kind !== "category") { return null; }
            setCategories((previous) => [...previous, result.category]); return result.category;
          }}
          onSave={async (draft) => {
            const result = await run(() => client.tasks({ kind: "update-task", id: editing.id, version: editing.version, draft }));
            if (result?.kind === "task") { setChanged(true); setResults((rows) => rows?.map((row) => row.id === result.task.id ? result.task : row) ?? null); setEditing(null); }
          }} />
          : <>
            <div className="quick-search-field" role="search">
              <label className="sr-only" htmlFor={`${prefix}-search`}>Task name</label>
              <SearchIcon />
              <input ref={input} id={`${prefix}-search`} type="search" maxLength={100} autoComplete="off" placeholder="Type a few letters…" value={text} onChange={(event) => { setText(event.target.value); if (!event.target.value.trim()) { setResults(null); setFailed(false); } }} />
            </div>
            <div aria-live="polite">
              {failed ? <p className="account-error" role="alert">Search isn’t reachable just now. Check your connection.</p>
                : results === null ? <p className="field-help">Search every task by its name or notes.</p>
                : results.length === 0 ? <p className="quick-search-empty"><Mochi mood="empty" size={56} /><span>No task matches “{text.trim()}”.</span></p>
                : <ul className="quick-search-results" aria-label="Matching tasks">{results.map((task) => {
                  const done = task.occurrence.status === "completed";
                  return <li key={task.id} className={done ? "is-done" : undefined}>
                    <button type="button" className="quick-search-result" onClick={() => { void openTask(task); }}>
                      {task.category && <span className={`quick-search-dot category-${task.category.color}`} aria-hidden="true" />}
                      <strong>{task.title}</strong>
                      <span>{dueText(task)}{task.archivedAt ? " · Archived" : ""}</span>
                    </button>
                  </li>;
                })}</ul>}
              {results && total > results.length && <p className="field-help">And {total - results.length} more. Try a few more letters.</p>}
            </div>
          </>}
      </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  </>;
}
