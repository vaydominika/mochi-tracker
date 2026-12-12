"use client";
import { useId, useState } from "react";
import { reminderLabel, reminderLimit, stepLimit, taskDraftSchema, type RepeatFrequency, type RepeatRule, type StepDraft, type TaskCategory, type TaskDraft, type TaskRecord, type Preferences } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { PreferenceSelect, TimezonePicker } from "./components/preference-picker";
import { ordinal, repeatLabel, weekdayLabel, weekdayShort, weekOrder } from "./repeat";

const units: Record<RepeatFrequency, string> = { daily: "day", weekly: "week", monthly: "month", yearly: "year" };
function todayIn(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function isoWeekday(date: string) { const day = new Date(`${date}T12:00:00Z`).getUTCDay(); return day === 0 ? 7 : day; }
function addDays(date: string, days: number) { const value = new Date(`${date}T12:00:00Z`); value.setUTCDate(value.getUTCDate() + days); return value.toISOString().slice(0, 10); }
// "This weekend" is the coming Saturday, or today when it already is the weekend.
function weekendFrom(date: string) { const weekday = isoWeekday(date); return weekday >= 6 ? date : addDays(date, 6 - weekday); }
const priorities: Array<[TaskDraft["priority"], string]> = [["low", "Whenever"], ["normal", "Normal"], ["high", "Important"]];
// Reminder choices offered in the editor; an all-day task counts back from 09:00.
const timedReminders = [0, 5, 15, 30, 60, 1440];
const allDayReminders = [0, 1440];
type EditorStep = StepDraft & { key: string };

export function TaskEditor({ task, preferences, categories, busy, onSave, onCancel, onArchive, onDelete, onCreateCategory }: {
  task: TaskRecord | null; preferences: Preferences; categories: TaskCategory[]; busy: boolean; onSave: (draft: TaskDraft) => Promise<void>;
  onCancel?: (() => void) | undefined; onArchive?: (() => void) | undefined; onDelete?: (() => void) | undefined; onCreateCategory?: ((name: string) => Promise<TaskCategory | null>) | undefined;
}) {
  const prefix = useId();
  const [draft, setDraft] = useState<TaskDraft>(() => {
    if (!task) { return { title: "", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null, reminders: [] }; }
    const base = { title: task.title, notes: task.notes, priority: task.priority, categoryId: task.category?.id ?? null, reminders: task.reminders };
    if (!task.repeat) { return { ...base, dueDate: task.occurrence.dueDate, dueTime: task.occurrence.dueTime, timezone: task.occurrence.timezone, repeat: null }; }
    // A repeating task edits its rule: the start date, not the date of one repeat.
    const { start, ...repeat } = task.repeat;
    return { ...base, dueDate: start, dueTime: task.occurrence.dueTime, timezone: task.occurrence.timezone, repeat };
  });
  const [validation, setValidation] = useState("");
  const [steps, setSteps] = useState<EditorStep[]>(() => (task?.steps ?? []).map((step) => ({ ...step, key: step.id })));
  const [newStep, setNewStep] = useState("");
  function addStep() {
    const title = newStep.trim();
    if (!title || steps.length >= stepLimit) { return; }
    setSteps([...steps, { key: crypto.randomUUID(), title, done: false }]); setNewStep("");
  }
  const reminders = draft.reminders ?? [];
  const reminderChoices = draft.dueTime ? timedReminders : allDayReminders;
  function toggleReminder(minutes: number) {
    const next = reminders.includes(minutes) ? reminders.filter((value) => value !== minutes) : [...reminders, minutes].sort((a, b) => a - b);
    if (next.length <= reminderLimit) { setDraft({ ...draft, reminders: next }); }
  }
  const [zones] = useState(() => [...new Set(["UTC", preferences.timezone, draft.timezone ?? preferences.timezone, ...Intl.supportedValuesOf("timeZone")])].sort());
  const repeat = draft.repeat;
  function setRepeat(next: RepeatRule | null) {
    if (!next) { setDraft({ ...draft, repeat: null }); return; }
    // A repeat needs a start date; today is the natural one.
    const timezone = draft.timezone ?? preferences.timezone;
    const dueDate = draft.dueDate ?? todayIn(timezone);
    const weekdays = next.frequency === "weekly" && !next.flexible && next.weekdays.length === 0 ? [isoWeekday(dueDate)] : next.weekdays;
    setDraft({ ...draft, dueDate, timezone, dueTime: next.flexible ? null : draft.dueTime, repeat: { ...next, weekdays, times: next.flexible ? [] : next.times } });
  }
  function chooseFrequency(value: string) {
    if (value === "none") { setRepeat(null); return; }
    const frequency = value as RepeatFrequency;
    setRepeat({ frequency, interval: repeat?.interval ?? 1, weekdays: [], flexible: false, until: repeat?.until ?? null, missed: repeat?.missed ?? "keep", times: repeat?.times ?? [] });
  }
  function toggleDay(day: number) {
    if (!repeat) { return; }
    const chosen = repeat.weekdays.includes(day) ? repeat.weekdays.filter((value) => value !== day) : [...repeat.weekdays, day].sort((a, b) => a - b);
    setDraft({ ...draft, repeat: { ...repeat, weekdays: chosen } });
  }
  // Several times a day: the first time is the task's own time under When.
  const dayTimes = repeat && !repeat.flexible && draft.dueTime ? (repeat.times.length > 0 ? repeat.times : [draft.dueTime]) : [];
  function setTimes(times: string[]) {
    if (!repeat) { return; }
    setDraft({ ...draft, dueTime: times[0] ?? draft.dueTime, repeat: { ...repeat, times: times.length > 1 ? times : [] } });
  }
  function addTime() {
    const last = dayTimes.at(-1) ?? "08:00";
    const hour = Math.min(Number(last.slice(0, 2)) + 4, 23);
    setTimes([...dayTimes, `${String(hour).padStart(2, "0")}:${last.slice(3)}`]);
  }
  const startDay = draft.dueDate ? new Date(`${draft.dueDate}T12:00:00Z`) : null;
  const zone = draft.timezone ?? preferences.timezone;
  const today = todayIn(zone);
  const quickDays = { today, tomorrow: addDays(today, 1), weekend: weekendFrom(today) };
  const quickChoice = !draft.dueDate ? null : draft.dueDate === quickDays.today ? "today" : draft.dueDate === quickDays.tomorrow ? "tomorrow" : draft.dueDate === quickDays.weekend ? "weekend" : "pick";
  const [picking, setPicking] = useState(() => quickChoice === "pick" || (draft.timezone !== null && draft.timezone !== preferences.timezone));
  const [repeatOpen, setRepeatOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  function chooseDay(date: string | null) {
    setDraft({ ...draft, dueDate: date, dueTime: date ? draft.dueTime : null, timezone: date ? zone : null });
  }
  function addCategory() {
    const name = newCategory?.trim();
    if (!name || !onCreateCategory) { return; }
    void onCreateCategory(name).then((category) => { if (category) { setDraft((current) => ({ ...current, categoryId: category.id })); setNewCategory(null); } });
  }
  const pressed = (on: boolean) => ({ "aria-pressed": on, className: `editor-chip${on ? " is-on" : ""}` });
  return <form className="task-editor" onSubmit={(event) => {
    event.preventDefault();
    if (repeat?.frequency === "weekly" && !repeat.flexible && repeat.weekdays.length === 0) { setValidation("Choose at least one day of the week."); setRepeatOpen(true); return; }
    // Steps keep their ids; empty ones are dropped. Reminders follow the date and time.
    const choices = draft.dueTime ? timedReminders : allDayReminders;
    // A step still being typed is kept too, so nothing written is lost.
    const allSteps = newStep.trim() && steps.length < stepLimit ? [...steps, { key: "new", title: newStep, done: false }] : steps;
    let ready: TaskDraft = { ...draft, steps: allSteps.filter((step) => step.title.trim()).map(({ id, title, done }) => ({ ...(id ? { id } : {}), title: title.trim(), done })),
      reminders: draft.dueDate ? reminders.filter((minutes) => choices.includes(minutes)) : [] };
    if (repeat && repeat.times.length > 1) {
      // Keep the times in order, earliest first; the first is the task's time.
      const times = [...repeat.times].sort();
      if (new Set(times).size !== times.length) { setValidation("Each time can be used once."); setRepeatOpen(true); return; }
      ready = { ...ready, dueTime: times[0]!, repeat: { ...repeat, times } };
    }
    const parsed = taskDraftSchema.safeParse(ready);
    if (!parsed.success) {
      const custom = parsed.error.issues.find((issue) => issue.code === "custom" && issue.path.length === 0);
      setValidation(custom?.message ?? "Enter a title and check the date, time and timezone."); return;
    }
    setValidation(""); void onSave(parsed.data);
  }}>
    {validation && <p role="alert" className="account-error">{validation}</p>}
    <fieldset disabled={busy} className="task-fields">
      <div className="account-field editor-title"><label htmlFor={`${prefix}-title`}>What needs doing?</label><input id={`${prefix}-title`} required maxLength={200} value={draft.title} onChange={(event) => { setDraft({ ...draft, title: event.target.value }); }} autoComplete="off" /></div>

      <fieldset className="editor-group">
        <legend>When</legend>
        <div className="editor-chips">
          <button type="button" {...pressed(quickChoice === "today")} onClick={() => { setPicking(false); chooseDay(quickChoice === "today" ? null : quickDays.today); }}>Today</button>
          <button type="button" {...pressed(quickChoice === "tomorrow")} onClick={() => { setPicking(false); chooseDay(quickChoice === "tomorrow" ? null : quickDays.tomorrow); }}>Tomorrow</button>
          <button type="button" {...pressed(quickChoice === "weekend")} onClick={() => { setPicking(false); chooseDay(quickChoice === "weekend" ? null : quickDays.weekend); }}>This weekend</button>
          <button type="button" {...pressed(picking)} onClick={() => { setPicking(!picking); }}>Pick a date…</button>
        </div>
        {(picking || draft.dueDate) && <div className="preferences-pair task-due-fields">
          {picking && <div className="account-field"><label htmlFor={`${prefix}-date`}>{repeat ? "Starts on" : "Due date"}</label><input id={`${prefix}-date`} type="date" min="1900-01-01" max="2100-12-31" required={Boolean(repeat)} value={draft.dueDate ?? ""} onChange={(event) => { chooseDay(event.target.value || null); }} /></div>}
          <div className="account-field"><label htmlFor={`${prefix}-time`}>{repeat ? "At" : "Due time"}</label><input id={`${prefix}-time`} type="time" disabled={!draft.dueDate || Boolean(repeat?.flexible)} value={draft.dueTime ?? ""} onChange={(event) => { const time = event.target.value || null; setDraft({ ...draft, dueTime: time, repeat: repeat && repeat.times.length > 1 ? { ...repeat, times: time ? [time, ...repeat.times.slice(1)] : [] } : repeat }); }} /><span className="field-help">{repeat?.flexible ? "No set time for any-day tasks." : "Leave blank for all day."}</span></div>
        </div>}
        {picking && draft.dueDate && <div className="account-field"><label htmlFor={`${prefix}-zone`}>Task timezone</label><TimezonePicker id={`${prefix}-zone`} value={zone} timezones={zones} onChange={(timezone) => { setDraft({ ...draft, timezone }); }} disabled={busy} describedBy={`${prefix}-zone-help`} /><span id={`${prefix}-zone-help`} className="field-help">The saved date and time stay in this timezone.</span></div>}
      </fieldset>

      {draft.dueDate && <fieldset className="editor-group">
        <legend>Remind me</legend>
        <div className="editor-chips">
          {reminderChoices.map((minutes) => { const on = reminders.includes(minutes); return <button type="button" key={minutes} {...pressed(on)} disabled={!on && reminders.length >= reminderLimit} onClick={() => { toggleReminder(minutes); }}>{on && <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12l5 5 9-10" /></svg>}{reminderLabel(minutes, Boolean(draft.dueTime))}</button>; })}
        </div>
        <p className="field-help">{reminders.length ? "Mochi nudges every device with reminders turned on in Settings." : `Up to ${reminderLimit}. Turn reminders on for this device in Settings.`}</p>
      </fieldset>}

      <div className="repeat-card">
        <div className="repeat-card-head">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 12a8 8 0 0 1 14-5l2-2v6h-6l2-2a5 5 0 1 0 1 6" /></svg>
          <strong>{repeat && draft.dueDate ? `Repeats: ${repeatLabel({ ...repeat, start: draft.dueDate }).replace(/^Every/u, "every")}` : "Doesn’t repeat"}</strong>
          <button type="button" aria-expanded={repeatOpen} aria-controls={`${prefix}-repeat-panel`} onClick={() => { setRepeatOpen(!repeatOpen); }}>Change</button>
        </div>
        {repeat && !repeatOpen && (draft.dueTime || repeat.until) && <div className="repeat-card-times">{draft.dueTime && (dayTimes.length > 1 ? dayTimes.map((time) => <span key={time}>{time}</span>) : <span>{draft.dueTime}</span>)}{repeat.until && <span className="repeat-card-note">Until {repeat.until}</span>}</div>}
        <div id={`${prefix}-repeat-panel`} hidden={!repeatOpen} className="repeat-panel">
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
            {!repeat.flexible && <fieldset className="repeat-times"><legend>Times of day</legend>
              {dayTimes.length === 0 ? <p className="field-help">Choose a time under When to add more times of day.</p> : <div className="repeat-times-list">
                {dayTimes.map((time, index) => <span key={index} className="repeat-time">
                  <label className="sr-only" htmlFor={`${prefix}-time-${index}`}>{index === 0 ? "First time" : `Time ${index + 1}`}</label>
                  <input id={`${prefix}-time-${index}`} type="time" required value={time} onChange={(event) => { const times = [...dayTimes]; times[index] = event.target.value; if (event.target.value) { setTimes(times); } }} />
                  {index > 0 && <button type="button" className="repeat-time-remove" aria-label={`Remove ${time}`} onClick={() => { setTimes(dayTimes.filter((_, at) => at !== index)); }}>×</button>}
                </span>)}
                {dayTimes.length < 6 && <button type="button" className="editor-chip editor-chip-new" onClick={addTime}>+ Add a time</button>}
              </div>}
              {dayTimes.length > 1 && <p className="field-help">Each time is its own tick, so the morning one can be done while the evening one waits.</p>}
            </fieldset>}
            <div className="repeat-toggle"><input id={`${prefix}-missed`} type="checkbox" checked={repeat.missed === "skip"} aria-describedby={`${prefix}-missed-help`} onChange={(event) => { setDraft({ ...draft, repeat: { ...repeat, missed: event.target.checked ? "skip" : "keep" } }); }} /><div><label htmlFor={`${prefix}-missed`}>Let missed ones go</label><p id={`${prefix}-missed-help`} className="field-help">A repeat you miss is skipped instead of waiting for you.</p></div></div>
            <div className="account-field"><label htmlFor={`${prefix}-until`}>Ends on</label><input id={`${prefix}-until`} type="date" min={draft.dueDate ?? "1900-01-01"} max="2100-12-31" value={repeat.until ?? ""} onChange={(event) => { setDraft({ ...draft, repeat: { ...repeat, until: event.target.value || null } }); }} /><span className="field-help">Leave blank to keep repeating. It starts on the day chosen under When.</span></div>
          </div>}
        </div>
      </div>

      <fieldset className="editor-group">
        <legend>Category</legend>
        <div className="editor-chips">
          {categories.map((category) => { const on = draft.categoryId === category.id; return <button type="button" key={category.id} aria-pressed={on} className={`editor-chip category-pick category-${category.color}${on ? " is-on" : ""}`} onClick={() => { setDraft({ ...draft, categoryId: on ? null : category.id }); }}>{on && <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12l5 5 9-10" /></svg>}{category.name}</button>; })}
          {onCreateCategory && (newCategory === null
            ? <button type="button" className="editor-chip editor-chip-new" onClick={() => { setNewCategory(""); }}>+ New</button>
            : <span className="editor-new-category"><label className="sr-only" htmlFor={`${prefix}-new-category`}>New category name</label><input id={`${prefix}-new-category`} autoFocus maxLength={60} placeholder="New category" value={newCategory} onChange={(event) => { setNewCategory(event.target.value); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addCategory(); } else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setNewCategory(null); } }} /><button type="button" className="editor-chip is-on" disabled={!newCategory.trim()} onClick={addCategory}>Add</button></span>)}
        </div>
      </fieldset>

      <fieldset className="editor-group">
        <legend>How important?</legend>
        <div className="editor-segments">
          {priorities.map(([value, label]) => <button type="button" key={value} aria-pressed={draft.priority === value} onClick={() => { setDraft({ ...draft, priority: value }); }}>{label}</button>)}
        </div>
      </fieldset>

      <fieldset className="editor-group editor-steps">
        <legend>Little steps</legend>
        {steps.length > 0 && <ul className="editor-step-list">{steps.map((step, index) => <li key={step.key}>
          <input type="checkbox" id={`${prefix}-step-${step.key}`} checked={step.done} aria-label={`Done: ${step.title || `step ${index + 1}`}`} onChange={(event) => { setSteps(steps.map((row) => row.key === step.key ? { ...row, done: event.target.checked } : row)); }} />
          <label className="sr-only" htmlFor={`${prefix}-step-title-${step.key}`}>Step {index + 1}</label>
          <input id={`${prefix}-step-title-${step.key}`} className="editor-step-title" maxLength={200} value={step.title} onChange={(event) => { setSteps(steps.map((row) => row.key === step.key ? { ...row, title: event.target.value } : row)); }} />
          <button type="button" className="repeat-time-remove" aria-label={`Remove step ${step.title}`} onClick={() => { setSteps(steps.filter((row) => row.key !== step.key)); }}>×</button>
        </li>)}</ul>}
        {steps.length < stepLimit && <div className="editor-step-new">
          <label className="sr-only" htmlFor={`${prefix}-new-step`}>New step</label>
          <input id={`${prefix}-new-step`} maxLength={200} placeholder={steps.length ? "Another step…" : "Add a step, like “oat milk”"} value={newStep} onChange={(event) => { setNewStep(event.target.value); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addStep(); } }} />
          <button type="button" className="editor-chip editor-chip-new" disabled={!newStep.trim()} onClick={addStep}>+ Add step</button>
        </div>}
      </fieldset>

      <div className="account-field"><label htmlFor={`${prefix}-notes`}>Notes</label><textarea id={`${prefix}-notes`} rows={3} maxLength={4000} value={draft.notes} onChange={(event) => { setDraft({ ...draft, notes: event.target.value }); }} /></div>
      <div className="editor-actions">
        {task && onArchive && <button type="button" className="editor-quiet" onClick={onArchive}>Archive</button>}
        {task && onDelete && <button type="button" className="editor-quiet" onClick={onDelete}>Delete…</button>}
        <span className="editor-spacer" />
        {onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}
        <Button type="submit">{busy ? "Saving…" : task ? "Save" : "Add task"}</Button>
      </div>
    </fieldset>
  </form>;
}
