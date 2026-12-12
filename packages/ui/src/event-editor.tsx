"use client";
import { useId, useState } from "react";
import { eventDraftSchema, type CalendarEventRecord, type EventDraft, type Preferences } from "@mochi/api-contracts";
import { Button } from "./components/button";

// The next whole hour after now, for a new timed event; an hour long by default.
function nextHour(): [string, string] {
  const hour = (new Date().getHours() + 1) % 24;
  const pad = (value: number) => String(value).padStart(2, "0");
  return [`${pad(hour)}:00`, `${pad(Math.min(hour + 1, 23))}:${hour === 23 ? "59" : "00"}`];
}

export function EventEditor({ event, date, preferences, busy, onSave, onCancel, onDelete }: {
  event: CalendarEventRecord | null; date: string; preferences: Preferences; busy: boolean; onSave: (draft: EventDraft) => Promise<void>;
  onCancel: () => void; onDelete?: (() => void) | undefined;
}) {
  const prefix = useId();
  const [draft, setDraft] = useState<EventDraft>(() => {
    if (event) { return { title: event.title, notes: event.notes, allDay: event.allDay, startDate: event.startDate, endDate: event.endDate, startTime: event.startTime, endTime: event.endTime, timezone: event.timezone }; }
    const [startTime, endTime] = nextHour();
    return { title: "", notes: "", allDay: false, startDate: date, endDate: date, startTime, endTime, timezone: preferences.timezone };
  });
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
    setDraft({ ...draft, startDate, endDate: startDate ? end.toISOString().slice(0, 10) : draft.endDate });
  }
  return <form className="task-editor event-editor" onSubmit={(submit) => {
    submit.preventDefault();
    const parsed = eventDraftSchema.safeParse(draft);
    if (!parsed.success) {
      const custom = parsed.error.issues.find((issue) => issue.code === "custom");
      setValidation(custom?.message ?? "Give the event a name and check its dates and times."); return;
    }
    setValidation(""); void onSave(parsed.data);
  }}>
    {validation && <p role="alert" className="account-error">{validation}</p>}
    <fieldset disabled={busy} className="task-fields">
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
