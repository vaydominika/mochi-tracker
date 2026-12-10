"use client";
import { useId, useState } from "react";
import { taskDraftSchema, type RepeatFrequency, type RepeatRule, type TaskCategory, type TaskDraft, type TaskRecord, type Preferences } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { PreferenceSelect, TimezonePicker } from "./components/preference-picker";
import { ordinal, weekdayLabel, weekdayShort, weekOrder } from "./repeat";

const units: Record<RepeatFrequency, string> = { daily: "day", weekly: "week", monthly: "month", yearly: "year" };
function todayIn(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function isoWeekday(date: string) { const day = new Date(`${date}T12:00:00Z`).getUTCDay(); return day === 0 ? 7 : day; }

export function TaskEditor({ task, preferences, categories, busy, onSave }: { task: TaskRecord | null; preferences: Preferences; categories: TaskCategory[]; busy: boolean; onSave: (draft: TaskDraft) => Promise<void> }) {
  const prefix = useId();
  const [draft, setDraft] = useState<TaskDraft>(() => {
    if (!task) { return { title: "", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null }; }
    const base = { title: task.title, notes: task.notes, priority: task.priority, categoryId: task.category?.id ?? null };
    if (!task.repeat) { return { ...base, dueDate: task.occurrence.dueDate, dueTime: task.occurrence.dueTime, timezone: task.occurrence.timezone, repeat: null }; }
    // A repeating task edits its rule: the start date, not the date of one repeat.
    const { start, ...repeat } = task.repeat;
    return { ...base, dueDate: start, dueTime: task.occurrence.dueTime, timezone: task.occurrence.timezone, repeat };
  });
  const [validation, setValidation] = useState("");
  const [zones] = useState(() => [...new Set(["UTC", preferences.timezone, draft.timezone ?? preferences.timezone, ...Intl.supportedValuesOf("timeZone")])].sort());
  const repeat = draft.repeat;
  function setRepeat(next: RepeatRule | null) {
    if (!next) { setDraft({ ...draft, repeat: null }); return; }
    // A repeat needs a start date; today is the natural one.
    const timezone = draft.timezone ?? preferences.timezone;
    const dueDate = draft.dueDate ?? todayIn(timezone);
    const weekdays = next.frequency === "weekly" && !next.flexible && next.weekdays.length === 0 ? [isoWeekday(dueDate)] : next.weekdays;
    setDraft({ ...draft, dueDate, timezone, dueTime: next.flexible ? null : draft.dueTime, repeat: { ...next, weekdays } });
  }
  function chooseFrequency(value: string) {
    if (value === "none") { setRepeat(null); return; }
    const frequency = value as RepeatFrequency;
    setRepeat({ frequency, interval: repeat?.interval ?? 1, weekdays: [], flexible: false, until: repeat?.until ?? null, missed: repeat?.missed ?? "keep" });
  }
  function toggleDay(day: number) {
    if (!repeat) { return; }
    const chosen = repeat.weekdays.includes(day) ? repeat.weekdays.filter((value) => value !== day) : [...repeat.weekdays, day].sort((a, b) => a - b);
    setDraft({ ...draft, repeat: { ...repeat, weekdays: chosen } });
  }
  const startDay = draft.dueDate ? new Date(`${draft.dueDate}T12:00:00Z`) : null;
  return <form className="task-editor" onSubmit={(event) => {
    event.preventDefault();
    if (repeat?.frequency === "weekly" && !repeat.flexible && repeat.weekdays.length === 0) { setValidation("Choose at least one day of the week."); return; }
    const parsed = taskDraftSchema.safeParse(draft);
    if (!parsed.success) {
      const custom = parsed.error.issues.find((issue) => issue.code === "custom" && issue.path.length === 0);
      setValidation(custom?.message ?? "Enter a title and check the date, time and timezone."); return;
    }
    setValidation(""); void onSave(parsed.data);
  }}>
    {validation && <p role="alert" className="account-error">{validation}</p>}
    <fieldset disabled={busy} className="task-fields">
      <div className="account-field"><label htmlFor={`${prefix}-title`}>Task title</label><input id={`${prefix}-title`} required maxLength={200} value={draft.title} onChange={(event) => { setDraft({ ...draft, title: event.target.value }); }} autoComplete="off" /></div>
      <div className="preferences-pair">
        <div className="account-field"><label htmlFor={`${prefix}-priority`}>Priority</label><PreferenceSelect id={`${prefix}-priority`} value={draft.priority} onChange={(value) => { setDraft({ ...draft, priority: value as TaskDraft["priority"] }); }} disabled={busy} options={[{ value: "low", label: "Low" }, { value: "normal", label: "Normal" }, { value: "high", label: "High" }]} /></div>
        <div className="account-field"><label htmlFor={`${prefix}-category`}>Category</label><PreferenceSelect id={`${prefix}-category`} value={draft.categoryId ?? "none"} onChange={(value) => { setDraft({ ...draft, categoryId: value === "none" ? null : value }); }} disabled={busy} options={[{ value: "none", label: "No category" }, ...categories.map((category) => ({ value: category.id, label: category.name }))]} /></div>
      </div>
      <div className="account-field"><label htmlFor={`${prefix}-repeat`}>Repeat</label><PreferenceSelect id={`${prefix}-repeat`} value={repeat?.frequency ?? "none"} onChange={chooseFrequency} disabled={busy} options={[{ value: "none", label: "Does not repeat" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }]} /></div>
      {repeat && <div className="repeat-fields">
        <div className="repeat-every">
          <label htmlFor={`${prefix}-interval`}>Every</label>
          <input id={`${prefix}-interval`} type="number" inputMode="numeric" min={1} max={99} required value={repeat.interval} onChange={(event) => { const value = Math.trunc(Number(event.target.value)); setDraft({ ...draft, repeat: { ...repeat, interval: Number.isFinite(value) ? value : 1 } }); }} />
          <span>{units[repeat.frequency]}{repeat.interval === 1 ? "" : "s"}</span>
        </div>
        {(repeat.frequency === "weekly" || repeat.frequency === "monthly") && <div className="repeat-toggle"><input id={`${prefix}-flexible`} type="checkbox" checked={repeat.flexible} aria-describedby={`${prefix}-flexible-help`} onChange={(event) => { setRepeat({ ...repeat, flexible: event.target.checked, weekdays: [] }); }} /><div><label htmlFor={`${prefix}-flexible`}>Any day {repeat.frequency === "weekly" ? "that week" : "that month"}</label><p id={`${prefix}-flexible-help`} className="field-help">Do it whenever suits; it waits until the {repeat.frequency === "weekly" ? "week" : "month"} ends.</p></div></div>}
        {repeat.frequency === "weekly" && !repeat.flexible && <fieldset className="repeat-days"><legend>On these days</legend><div>
          {weekOrder(preferences.weekStart).map((day) => <button type="button" key={day} className="repeat-day" aria-pressed={repeat.weekdays.includes(day)} aria-label={weekdayLabel(day)} onClick={() => { toggleDay(day); }}>{weekdayShort(day)}</button>)}
        </div></fieldset>}
        {repeat.frequency === "monthly" && !repeat.flexible && startDay && <p className="field-help">On the {ordinal(startDay.getUTCDate())} of the month{startDay.getUTCDate() > 28 ? ", or the last day when a month is shorter" : ""}.</p>}
        {repeat.frequency === "yearly" && startDay && <p className="field-help">Every year on {new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(startDay)}.</p>}
        <div className="repeat-toggle"><input id={`${prefix}-missed`} type="checkbox" checked={repeat.missed === "skip"} aria-describedby={`${prefix}-missed-help`} onChange={(event) => { setDraft({ ...draft, repeat: { ...repeat, missed: event.target.checked ? "skip" : "keep" } }); }} /><div><label htmlFor={`${prefix}-missed`}>Let missed ones go</label><p id={`${prefix}-missed-help`} className="field-help">A repeat you miss is skipped instead of waiting for you.</p></div></div>
      </div>}
      <div className="preferences-pair task-due-fields">
        <div className="account-field"><label htmlFor={`${prefix}-date`}>{repeat ? "Starts on" : "Due date"}</label><input id={`${prefix}-date`} type="date" min="1900-01-01" max="2100-12-31" required={Boolean(repeat)} value={draft.dueDate ?? ""} onChange={(event) => { const date = event.target.value || null; setDraft({ ...draft, dueDate: date, dueTime: date ? draft.dueTime : null, timezone: date ? (draft.timezone ?? preferences.timezone) : null }); }} /><span className="field-help">{repeat ? "The first day it can repeat on." : "Leave blank for an undated task."}</span></div>
        <div className="account-field"><label htmlFor={`${prefix}-time`}>{repeat ? "At" : "Due time"}</label><input id={`${prefix}-time`} type="time" disabled={!draft.dueDate || Boolean(repeat?.flexible)} value={draft.dueTime ?? ""} onChange={(event) => { setDraft({ ...draft, dueTime: event.target.value || null }); }} /><span className="field-help">{repeat?.flexible ? "No set time for any-day tasks." : "Leave blank for all day."}</span></div>
      </div>
      {repeat && <div className="account-field"><label htmlFor={`${prefix}-until`}>Ends on</label><input id={`${prefix}-until`} type="date" min={draft.dueDate ?? "1900-01-01"} max="2100-12-31" value={repeat.until ?? ""} onChange={(event) => { setDraft({ ...draft, repeat: { ...repeat, until: event.target.value || null } }); }} /><span className="field-help">Leave blank to keep repeating.</span></div>}
      {draft.dueDate && <div className="account-field"><label htmlFor={`${prefix}-zone`}>Task timezone</label><TimezonePicker id={`${prefix}-zone`} value={draft.timezone ?? preferences.timezone} timezones={zones} onChange={(timezone) => { setDraft({ ...draft, timezone }); }} disabled={busy} describedBy={`${prefix}-zone-help`} /><span id={`${prefix}-zone-help`} className="field-help">The saved date and time stay in this timezone.</span></div>}
      <div className="account-field"><label htmlFor={`${prefix}-notes`}>Notes</label><textarea id={`${prefix}-notes`} rows={3} maxLength={4000} value={draft.notes} onChange={(event) => { setDraft({ ...draft, notes: event.target.value }); }} /></div>
      <Button type="submit">{busy ? "Saving…" : task ? "Save task" : "Add task"}</Button>
    </fieldset>
  </form>;
}
