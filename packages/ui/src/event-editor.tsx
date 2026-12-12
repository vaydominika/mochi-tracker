"use client";
import { useId, useState } from "react";
import { eventDraftSchema, eventTimesLimit, type CalendarEventRecord, type EventDraft, type EventRepeat, type Preferences } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { PreferenceSelect } from "./components/preference-picker";
import { eventRepeatLabel, ordinal, weekdayLabel, weekdayOfMonth, weekdayShort, weekOrder } from "./repeat";

const units: Record<EventRepeat["frequency"], string> = { daily: "day", weekly: "week", monthly: "month", yearly: "year" };
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const fromMinutes = (value: number) => `${String(Math.floor(value / 60) % 24).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
const isoWeekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() || 7;

// The next whole hour after now, for a new timed event; an hour long by default.
function nextHour(): [string, string] {
  const hour = (new Date().getHours() + 1) % 24;
  const pad = (value: number) => String(value).padStart(2, "0");
  return [`${pad(hour)}:00`, `${pad(Math.min(hour + 1, 23))}:${hour === 23 ? "59" : "00"}`];
}

// Which repeats a save changes: the one that was opened, or the whole series.
export type EventScope = "one" | "all";

export function EventEditor({ event, date, preferences, busy, onSave, onCancel, onDelete }: {
  event: CalendarEventRecord | null; date: string; preferences: Preferences; busy: boolean; onSave: (draft: EventDraft, scope: EventScope) => Promise<void>;
  onCancel: () => void; onDelete?: (() => void) | undefined;
}) {
  const prefix = useId();
  const single = Boolean(event?.repeat && event.occurrence);
  const [scope, setScope] = useState<EventScope>(single ? "one" : "all");
  function draftFor(chosen: EventScope): EventDraft {
    // Just this one edits the repeat that was opened, as a plain event.
    if (event && chosen === "one") { return { title: event.title, notes: event.notes, allDay: event.allDay, startDate: event.startDate, endDate: event.endDate, startTime: event.startTime, endTime: event.endTime, timezone: event.timezone, repeat: null }; }
    // Every repeat edits the rule and first repeat, not the one that was opened.
    if (event?.repeat) {
      const { startDate, endDate, startTime, endTime, ...repeat } = event.repeat;
      return { title: event.title, notes: event.notes, allDay: event.allDay, startDate, endDate, startTime, endTime, timezone: event.timezone, repeat };
    }
    if (event) { return { title: event.title, notes: event.notes, allDay: event.allDay, startDate: event.startDate, endDate: event.endDate, startTime: event.startTime, endTime: event.endTime, timezone: event.timezone, repeat: null }; }
    const [startTime, endTime] = nextHour();
    return { title: "", notes: "", allDay: false, startDate: date, endDate: date, startTime, endTime, timezone: preferences.timezone, repeat: null };
  }
  const [draft, setDraft] = useState<EventDraft>(() => draftFor(scope));
  function chooseScope(chosen: EventScope) { setScope(chosen); setDraft(draftFor(chosen)); setValidation(""); }
  const [lastTimes, setLastTimes] = useState<[string, string]>(() => [draft.startTime ?? nextHour()[0], draft.endTime ?? nextHour()[1]]);
  const [validation, setValidation] = useState("");
  function setAllDay(allDay: boolean) {
    if (allDay) { setLastTimes([draft.startTime ?? lastTimes[0], draft.endTime ?? lastTimes[1]]); setDraft({ ...draft, allDay, startTime: null, endTime: null }); }
    else { setDraft({ ...draft, allDay, startTime: lastTimes[0], endTime: lastTimes[1] }); }
  }
  function setStartDate(startDate: string) {
    // Moving the start keeps the event's length in days.
    const span = Math.round((Date.parse(`${draft.endDate}T00:00:00Z`) - Date.parse(`${draft.startDate}T00:00:00Z`)) / 86400000);
    const end = new Date(`${startDate}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + Math.max(span, 0));
    // A weekday-of-the-month rule that no longer fits the new day goes back to the date.
    const keepsRule = !draft.repeat || draft.repeat.on === "date" || !startDate || weekdayOfMonth(startDate, draft.repeat.on) !== null;
    setDraft({ ...draft, startDate, endDate: startDate ? end.toISOString().slice(0, 10) : draft.endDate, repeat: draft.repeat && !keepsRule ? { ...draft.repeat, on: "date" } : draft.repeat });
  }
  const repeat = draft.repeat;
  // Several times a day suits a timed event within one day.
  const canRepeatTimes = !draft.allDay && draft.startDate === draft.endDate && Boolean(draft.startTime);
  const dayTimes = repeat && canRepeatTimes ? (repeat.times.length > 0 ? repeat.times : [draft.startTime!]) : [];
  function chooseFrequency(value: string) {
    if (value === "none") { setDraft({ ...draft, repeat: null }); return; }
    const frequency = value as EventRepeat["frequency"];
    setDraft({ ...draft, repeat: { frequency, interval: repeat?.interval ?? 1, weekdays: frequency === "weekly" && draft.startDate ? [isoWeekday(draft.startDate)] : [], until: repeat?.until ?? null, times: repeat?.times ?? [], on: "date" } });
  }
  function toggleDay(day: number) {
    if (!repeat) { return; }
    const weekdays = repeat.weekdays.includes(day) ? repeat.weekdays.filter((value) => value !== day) : [...repeat.weekdays, day].sort((a, b) => a - b);
    setDraft({ ...draft, repeat: { ...repeat, weekdays } });
  }
  function setTimes(times: string[]) {
    if (!repeat) { return; }
    setDraft({ ...draft, repeat: { ...repeat, times: times.length > 1 ? times : [] } });
  }
  function addTime() {
    const last = dayTimes.at(-1) ?? "08:00";
    setTimes([...dayTimes, fromMinutes(Math.min(toMinutes(last) + 240, 23 * 60 + Number(last.slice(3))))]);
  }
  const startDay = draft.startDate ? new Date(`${draft.startDate}T12:00:00Z`) : null;
  return <form className="task-editor event-editor" onSubmit={(submit) => {
    submit.preventDefault();
    let ready = draft;
    if (repeat?.frequency === "weekly" && repeat.weekdays.length === 0) { setValidation("Choose at least one day of the week."); return; }
    if (repeat && !canRepeatTimes && repeat.times.length > 0) { ready = { ...draft, repeat: { ...repeat, times: [] } }; }
    if (repeat && canRepeatTimes && repeat.times.length > 1) {
      // Times are kept in order; the earliest becomes the start, keeping the event's length.
      const times = [...repeat.times].sort();
      if (new Set(times).size !== times.length) { setValidation("Each time can be used once."); return; }
      const length = toMinutes(draft.endTime!) - toMinutes(draft.startTime!);
      ready = { ...draft, startTime: times[0]!, endTime: fromMinutes(toMinutes(times[0]!) + length), repeat: { ...repeat, times } };
    }
    const parsed = eventDraftSchema.safeParse(ready);
    if (!parsed.success) {
      const custom = parsed.error.issues.find((issue) => issue.code === "custom");
      setValidation(custom?.message ?? "Give the event a name and check its dates and times."); return;
    }
    setValidation(""); void onSave(parsed.data, scope);
  }}>
    {validation && <p role="alert" className="account-error">{validation}</p>}
    <fieldset disabled={busy} className="task-fields">
      {single && <div className="editor-segments event-scope" role="group" aria-label="Change">
        <button type="button" aria-pressed={scope === "one"} onClick={() => { chooseScope("one"); }}>Just this one</button>
        <button type="button" aria-pressed={scope === "all"} onClick={() => { chooseScope("all"); }}>Every repeat</button>
      </div>}
      {single && <p className="field-help event-scope-help">{scope === "one" ? `Changes only the one on ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${event!.occurrence!.slice(0, 10)}T12:00:00Z`))}.` : "Changes the whole series, from its first day."}</p>}
      <div className="account-field editor-title"><label htmlFor={`${prefix}-title`}>What’s happening?</label><input id={`${prefix}-title`} required maxLength={200} value={draft.title} onChange={(change) => { setDraft({ ...draft, title: change.target.value }); }} autoComplete="off" /></div>
      <div className="repeat-toggle"><input id={`${prefix}-all-day`} type="checkbox" checked={draft.allDay} onChange={(change) => { setAllDay(change.target.checked); }} /><div><label htmlFor={`${prefix}-all-day`}>All day</label></div></div>
      <fieldset className="editor-group">
        <legend>Starts</legend>
        <div className="preferences-pair">
          <div className="account-field"><label htmlFor={`${prefix}-start-date`}>Start date</label><input id={`${prefix}-start-date`} type="date" required min="1900-01-01" max="2100-12-31" value={draft.startDate} onChange={(change) => { setStartDate(change.target.value); }} /></div>
          {!draft.allDay && <div className="account-field"><label htmlFor={`${prefix}-start-time`}>Start time</label><input id={`${prefix}-start-time`} type="time" required value={draft.startTime ?? ""} onChange={(change) => { setDraft({ ...draft, startTime: change.target.value || null }); }} /></div>}
        </div>
      </fieldset>
      <fieldset className="editor-group">
        <legend>Ends</legend>
        <div className="preferences-pair">
          <div className="account-field"><label htmlFor={`${prefix}-end-date`}>{draft.allDay ? "Last day" : "End date"}</label><input id={`${prefix}-end-date`} type="date" required min={draft.startDate || "1900-01-01"} max="2100-12-31" value={draft.endDate} onChange={(change) => { setDraft({ ...draft, endDate: change.target.value }); }} /></div>
          {!draft.allDay && <div className="account-field"><label htmlFor={`${prefix}-end-time`}>End time</label><input id={`${prefix}-end-time`} type="time" required value={draft.endTime ?? ""} onChange={(change) => { setDraft({ ...draft, endTime: change.target.value || null }); }} /></div>}
        </div>
        {draft.timezone !== preferences.timezone && <p className="field-help">Times are in {draft.timezone}, where this event was planned.</p>}
      </fieldset>
      {scope === "all" && <fieldset className="editor-group event-repeat">
        <legend>Repeats</legend>
        <div className="account-field"><label htmlFor={`${prefix}-repeat`}>Repeat</label><PreferenceSelect id={`${prefix}-repeat`} value={repeat?.frequency ?? "none"} onChange={chooseFrequency} disabled={busy} options={[{ value: "none", label: "Does not repeat" }, { value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }]} /></div>
        {repeat && <div className="repeat-fields">
          <div className="repeat-every">
            <label htmlFor={`${prefix}-interval`}>Every</label>
            <input id={`${prefix}-interval`} type="number" inputMode="numeric" min={1} max={99} required value={repeat.interval} onChange={(change) => { const value = Math.trunc(Number(change.target.value)); setDraft({ ...draft, repeat: { ...repeat, interval: Number.isFinite(value) ? value : 1 } }); }} />
            <span>{units[repeat.frequency]}{repeat.interval === 1 ? "" : "s"}</span>
          </div>
          {repeat.frequency === "weekly" && <fieldset className="repeat-days"><legend>On these days</legend><div>
            {weekOrder(preferences.weekStart).map((day) => <button type="button" key={day} className="repeat-day" aria-pressed={repeat.weekdays.includes(day)} aria-label={weekdayLabel(day)} onClick={() => { toggleDay(day); }}>{weekdayShort(day)}</button>)}
          </div></fieldset>}
          {(repeat.frequency === "monthly" || repeat.frequency === "yearly") && startDay && <div className="account-field"><label htmlFor={`${prefix}-on`}>On</label><PreferenceSelect id={`${prefix}-on`} value={repeat.on} disabled={busy} onChange={(value) => { setDraft({ ...draft, repeat: { ...repeat, on: value as EventRepeat["on"] } }); }} options={[
            { value: "date", label: repeat.frequency === "monthly" ? `The ${ordinal(startDay.getUTCDate())}${startDay.getUTCDate() > 28 ? " (or the month’s last day)" : ""}` : new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(startDay) },
            ...(["weekday", "last-weekday"] as const).flatMap((on) => { const words = weekdayOfMonth(draft.startDate, on); return words ? [{ value: on, label: `${words[0]!.toUpperCase()}${words.slice(1)}${repeat.frequency === "yearly" ? ` of ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" }).format(startDay)}` : ""}` }] : []; }),
          ]} /></div>}
          {canRepeatTimes && <fieldset className="repeat-times"><legend>Times of day</legend>
            <div className="repeat-times-list">
              {dayTimes.map((time, index) => <span key={index} className="repeat-time">
                <label className="sr-only" htmlFor={`${prefix}-time-${index}`}>{index === 0 ? "First time" : `Time ${index + 1}`}</label>
                <input id={`${prefix}-time-${index}`} type="time" required value={time} disabled={index === 0} onChange={(change) => { const times = [...dayTimes]; times[index] = change.target.value; if (change.target.value) { setTimes(times); } }} />
                {index > 0 && <button type="button" className="repeat-time-remove" aria-label={`Remove ${time}`} onClick={() => { setTimes(dayTimes.filter((_, at) => at !== index)); }}>×</button>}
              </span>)}
              {dayTimes.length < eventTimesLimit && <button type="button" className="editor-chip editor-chip-new" onClick={addTime}>+ Add a time</button>}
            </div>
            <p className="field-help">{dayTimes.length > 1 ? "Each time lasts as long as the first." : "The first time is the start time above."}</p>
          </fieldset>}
          <div className="account-field"><label htmlFor={`${prefix}-until`}>Ends on</label><input id={`${prefix}-until`} type="date" min={draft.startDate || "1900-01-01"} max="2100-12-31" value={repeat.until ?? ""} onChange={(change) => { setDraft({ ...draft, repeat: { ...repeat, until: change.target.value || null } }); }} /><span className="field-help">Leave blank to keep repeating.</span></div>
          {draft.startDate && <p className="field-help event-repeat-summary" aria-live="polite">{eventRepeatLabel({ repeat: { ...repeat, times: dayTimes.length > 1 ? [...dayTimes].sort() : [], startDate: draft.startDate, endDate: draft.endDate, startTime: draft.startTime, endTime: draft.endTime } })}{repeat.until ? `, until ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${repeat.until}T12:00:00Z`))}` : ""}.</p>}
        </div>}
      </fieldset>}
      <div className="account-field"><label htmlFor={`${prefix}-notes`}>Notes</label><textarea id={`${prefix}-notes`} rows={3} maxLength={4000} value={draft.notes} onChange={(change) => { setDraft({ ...draft, notes: change.target.value }); }} /></div>
      <div className="editor-actions">
        {event && onDelete && <button type="button" className="editor-quiet" onClick={onDelete}>Delete…</button>}
        <span className="editor-spacer" />
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit">{busy ? "Saving…" : event ? "Save" : "Add event"}</Button>
      </div>
    </fieldset>
  </form>;
}
