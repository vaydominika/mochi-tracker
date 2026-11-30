"use client";
import { useId, useState } from "react";
import { taskDraftSchema, type TaskCategory, type TaskDraft, type TaskRecord, type Preferences } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { PreferenceSelect, TimezonePicker } from "./components/preference-picker";

export function TaskEditor({ task, preferences, categories, busy, onSave }: { task: TaskRecord | null; preferences: Preferences; categories: TaskCategory[]; busy: boolean; onSave: (draft: TaskDraft) => Promise<void> }) {
  const prefix = useId();
  const [draft, setDraft] = useState<TaskDraft>(() => task ? { title: task.title, notes: task.notes, priority: task.priority, categoryId: task.category?.id ?? null, dueDate: task.occurrence.dueDate, dueTime: task.occurrence.dueTime, timezone: task.occurrence.timezone } : { title: "", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null });
  const [validation, setValidation] = useState("");
  const [zones] = useState(() => [...new Set(["UTC", preferences.timezone, draft.timezone ?? preferences.timezone, ...Intl.supportedValuesOf("timeZone")])].sort());
  return <form className="task-editor" onSubmit={(event) => {
    event.preventDefault(); const parsed = taskDraftSchema.safeParse(draft);
    if (!parsed.success) { setValidation("Enter a title and check the date, time and timezone."); return; }
    setValidation(""); void onSave(parsed.data);
  }}>
    {validation && <p role="alert" className="account-error">{validation}</p>}
    <fieldset disabled={busy} className="task-fields">
      <div className="account-field"><label htmlFor={`${prefix}-title`}>Task title</label><input id={`${prefix}-title`} required maxLength={200} value={draft.title} onChange={(event) => { setDraft({ ...draft, title: event.target.value }); }} autoComplete="off" /></div>
      <div className="preferences-pair">
        <div className="account-field"><label htmlFor={`${prefix}-priority`}>Priority</label><PreferenceSelect id={`${prefix}-priority`} value={draft.priority} onChange={(value) => { setDraft({ ...draft, priority: value as TaskDraft["priority"] }); }} disabled={busy} options={[{ value: "low", label: "Low" }, { value: "normal", label: "Normal" }, { value: "high", label: "High" }]} /></div>
        <div className="account-field"><label htmlFor={`${prefix}-category`}>Category</label><PreferenceSelect id={`${prefix}-category`} value={draft.categoryId ?? "none"} onChange={(value) => { setDraft({ ...draft, categoryId: value === "none" ? null : value }); }} disabled={busy} options={[{ value: "none", label: "No category" }, ...categories.map((category) => ({ value: category.id, label: category.name }))]} /></div>
      </div>
      <div className="preferences-pair task-due-fields">
        <div className="account-field"><label htmlFor={`${prefix}-date`}>Due date</label><input id={`${prefix}-date`} type="date" min="1900-01-01" max="2100-12-31" value={draft.dueDate ?? ""} onChange={(event) => { const date = event.target.value || null; setDraft({ ...draft, dueDate: date, dueTime: date ? draft.dueTime : null, timezone: date ? (draft.timezone ?? preferences.timezone) : null }); }} /><span className="field-help">Leave blank for an undated task.</span></div>
        <div className="account-field"><label htmlFor={`${prefix}-time`}>Due time</label><input id={`${prefix}-time`} type="time" disabled={!draft.dueDate} value={draft.dueTime ?? ""} onChange={(event) => { setDraft({ ...draft, dueTime: event.target.value || null }); }} /><span className="field-help">Leave blank for all day.</span></div>
      </div>
      {draft.dueDate && <div className="account-field"><label htmlFor={`${prefix}-zone`}>Task timezone</label><TimezonePicker id={`${prefix}-zone`} value={draft.timezone ?? preferences.timezone} timezones={zones} onChange={(timezone) => { setDraft({ ...draft, timezone }); }} disabled={busy} describedBy={`${prefix}-zone-help`} /><span id={`${prefix}-zone-help`} className="field-help">The saved date and time stay in this timezone.</span></div>}
      <div className="account-field"><label htmlFor={`${prefix}-notes`}>Notes</label><textarea id={`${prefix}-notes`} rows={3} maxLength={4000} value={draft.notes} onChange={(event) => { setDraft({ ...draft, notes: event.target.value }); }} /></div>
      <Button type="submit">{busy ? "Saving…" : task ? "Save task" : "Add task"}</Button>
    </fieldset>
  </form>;
}
