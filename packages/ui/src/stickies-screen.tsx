"use client";
import { useEffect, useId, useRef, useState } from "react";
import { stickyColors, TaskActionError, type AccountClient, type AccountUser, type Preferences, type Sticky, type StickyDraft, type TaskCommand, type TaskResult } from "@mochi/api-contracts";
import { FoundationScreen } from "./foundation-screen";
import { Button } from "./components/button";
import { Mochi } from "./mascot";

const colorNames: Record<Sticky["color"], string> = { lemon: "Lemon", sakura: "Sakura", matcha: "Matcha", taro: "Taro" };
function todayIn(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function ColorPicker({ value, onChange, label, disabled }: { value: Sticky["color"]; onChange: (color: Sticky["color"]) => void; label: string; disabled?: boolean }) {
  return <div className="sticky-colors" role="group" aria-label={label}>
    {stickyColors.map((color) => <button key={color} type="button" className={`sticky-swatch sticky-${color}`} aria-pressed={value === color} aria-label={colorNames[color]} title={colorNames[color]} disabled={disabled} onClick={() => { onChange(color); }} />)}
  </div>;
}

// One sticky on the board. It saves when you leave it, or with Ctrl+Enter.
function StickyNote({ sticky, busy, onSave, onDelete, onMakeTask }: {
  sticky: Sticky; busy: boolean; onSave: (sticky: Sticky, draft: StickyDraft) => Promise<boolean>; onDelete: (sticky: Sticky) => void; onMakeTask: (sticky: Sticky) => void;
}) {
  const [text, setText] = useState(sticky.text);
  const id = useId();
  const changed = text.trim() !== sticky.text;
  async function save() {
    if (!changed) { return; }
    if (!text.trim()) { setText(sticky.text); return; }
    if (!await onSave(sticky, { text: text.trim(), color: sticky.color })) { setText(sticky.text); }
  }
  return <li className={`sticky sticky-${sticky.color}`}>
    <label className="sr-only" htmlFor={id}>Sticky note</label>
    <textarea id={id} value={text} maxLength={2000} rows={Math.min(10, Math.max(3, text.split("\n").length + 1))} onChange={(event) => { setText(event.target.value); }}
      onBlur={() => { void save(); }} onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void save(); } else if (event.key === "Escape") { setText(sticky.text); } }} />
    <div className="sticky-foot">
      <ColorPicker value={sticky.color} label="Sticky colour" disabled={busy} onChange={(color) => { void onSave(sticky, { text: (text.trim() || sticky.text), color }); }} />
      <span className="sticky-actions">
        <button type="button" className="sticky-action" disabled={busy} onClick={() => { onMakeTask(sticky); }} title="Turn this into a task">Make a task</button>
        <button type="button" className="sticky-remove" disabled={busy} aria-label="Remove sticky" title="Remove" onClick={() => { onDelete(sticky); }}>×</button>
      </span>
    </div>
  </li>;
}

export function StickiesScreen({ client, user, preferences, apiBaseUrl, onSettings, onHome, onTasks, onCalendar, onRoutines }: {
  client: AccountClient; user: AccountUser; preferences: Preferences; apiBaseUrl: string;
  onSettings: () => void; onHome: () => void; onTasks: () => void; onCalendar?: () => void; onRoutines?: () => void;
}) {
  const [stickies, setStickies] = useState<Sticky[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [removed, setRemoved] = useState<Sticky | null>(null);
  const [draft, setDraft] = useState<StickyDraft>({ text: "", color: "lemon" });
  const [commandId, setCommandId] = useState(() => crypto.randomUUID());
  const active = useRef(false);
  const composer = useId();

  useEffect(() => {
    active.current = true;
    let current = true;
    void client.tasks({ kind: "list-stickies" }).then((result) => {
      if (current && result.kind === "stickies") { setStickies(result.stickies); setLoadError(""); }
    }).catch(() => { if (current) { setLoadError("We couldn’t open your stickies. Check your connection and try again."); } });
    return () => { current = false; active.current = false; };
  }, [client, attempt]);

  async function perform(command: TaskCommand): Promise<TaskResult | null> {
    setBusy(true); setError(""); setMessage("");
    try { const result = await client.tasks(command); return active.current ? result : null; }
    catch (cause) {
      if (active.current) {
        setError(cause instanceof Error ? cause.message : "This could not be saved. Try again.");
        if (cause instanceof TaskActionError && (cause.code === "STALE" || cause.code === "NOT_FOUND")) { setAttempt((value) => value + 1); }
      }
      return null;
    } finally { if (active.current) { setBusy(false); } }
  }
  async function add(note: StickyDraft, id = commandId) {
    const result = await perform({ kind: "create-sticky", commandId: id, draft: note });
    if (result?.kind !== "sticky") { return false; }
    setStickies((current) => [result.sticky, ...(current ?? [])]);
    return true;
  }
  async function save(sticky: Sticky, next: StickyDraft) {
    const result = await perform({ kind: "update-sticky", id: sticky.id, version: sticky.version, draft: next });
    if (result?.kind !== "sticky") { return false; }
    setStickies((current) => current?.map((row) => row.id === sticky.id ? result.sticky : row) ?? null);
    return true;
  }
  async function remove(sticky: Sticky, note: string) {
    const result = await perform({ kind: "delete-sticky", id: sticky.id, version: sticky.version });
    if (result?.kind !== "deleted") { return false; }
    setStickies((current) => current?.filter((row) => row.id !== sticky.id) ?? null);
    setMessage(note);
    return true;
  }
  async function makeTask(sticky: Sticky) {
    // The first line becomes the title; anything after it becomes the notes.
    const [first = "", ...rest] = sticky.text.split("\n");
    const title = first.trim().slice(0, 200) || "Sticky";
    const notes = [first.trim().length > 200 ? first.trim().slice(200) : "", ...rest].join("\n").trim().slice(0, 4000);
    const created = await perform({ kind: "create-task", commandId: crypto.randomUUID(), draft: { title, notes, priority: "normal", categoryId: null, dueDate: todayIn(preferences.timezone), dueTime: null, timezone: preferences.timezone, repeat: null } });
    if (created?.kind !== "task") { return; }
    if (await remove(sticky, `“${title}” is now a task for today.`)) { setRemoved(null); }
  }

  return <FoundationScreen apiBaseUrl={apiBaseUrl} accountName={user.name} onSettings={onSettings} preferences={preferences} activeView="stickies" onTasks={onTasks} onHome={onHome} onCalendar={onCalendar} onRoutines={onRoutines}>
    <main id="main-content" className="tasks-view stickies-view">
      <div className="tasks-heading">
        <div className="tasks-title"><Mochi mood="happy" size={64} /><div><h1>Stickies</h1><p>Little notes for thoughts that aren’t tasks yet.</p></div></div>
      </div>
      <form className={`sticky-composer sticky-${draft.color}`} onSubmit={(event) => {
        event.preventDefault();
        if (!draft.text.trim()) { setError("Write a few words first."); return; }
        void add({ text: draft.text.trim(), color: draft.color }).then((ok) => { if (ok) { setDraft({ text: "", color: draft.color }); setCommandId(crypto.randomUUID()); setRemoved(null); } });
      }}>
        <label className="sr-only" htmlFor={composer}>New sticky</label>
        <textarea id={composer} rows={3} maxLength={2000} placeholder="Jot something down…" value={draft.text} onChange={(event) => { setDraft({ ...draft, text: event.target.value }); }}
          onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
        <div className="sticky-foot">
          <ColorPicker value={draft.color} label="New sticky colour" onChange={(color) => { setDraft({ ...draft, color }); }} />
          <Button type="submit" disabled={busy || !stickies}>Stick it</Button>
        </div>
      </form>
      {message && <p className="account-message" role="status"><span>{message} {removed && <button className="inline-action" disabled={busy} onClick={() => { const note = removed; void add({ text: note.text, color: note.color }, crypto.randomUUID()).then((ok) => { if (ok) { setRemoved(null); setMessage("Sticky put back."); } }); }}>Undo</button>}</span></p>}
      {error && <p className="account-error" role="alert">{error}</p>}
      <section aria-label="Your stickies" aria-busy={!stickies && !loadError}>
        {loadError ? <div className="task-empty"><p role="alert" className="account-error">{loadError}</p><Button variant="outline" onClick={() => { setLoadError(""); setAttempt((value) => value + 1); }}>Try again</Button></div>
          : !stickies ? <p role="status" className="task-empty">Opening your stickies…</p>
          : stickies.length === 0 ? <div className="task-empty"><Mochi mood="empty" size={96} /><h2>No stickies yet.</h2><p>A shopping idea, a film to watch, a kind word to remember. Pop it here.</p></div>
          : <ul className="sticky-board">{stickies.map((sticky) => <StickyNote key={`${sticky.id}-${sticky.version}`} sticky={sticky} busy={busy} onSave={save} onMakeTask={(note) => { void makeTask(note); }}
            onDelete={(note) => { void remove(note, "Sticky removed.").then((ok) => { if (ok) { setRemoved(note); } }); }} />)}</ul>}
      </section>
    </main>
  </FoundationScreen>;
}
