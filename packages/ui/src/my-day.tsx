"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { formatPreferenceDate, formatPreferenceTime, levelProgress, TaskActionError, type Progress, type AccountClient, type AccountUser, type MyDay, type Preferences, type TaskCommand, type TaskRecord, type TaskResult } from "@mochi/api-contracts";
import { FoundationScreen } from "./foundation-screen";
import { Button } from "./components/button";
import { Mochi, type MochiMood } from "./mascot";
import { repeatLabel } from "./repeat";
import { TaskSteps } from "./task-steps";
import { usePlaces } from "./places";

type Part = "morning" | "afternoon" | "evening" | "anytime";
const parts: { part: Part; label: string }[] = [{ part: "morning", label: "Morning" }, { part: "afternoon", label: "Afternoon" }, { part: "evening", label: "Evening" }, { part: "anytime", label: "Any time today" }];
const counting = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

function localHour(instant: Date, timezone: string) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(instant));
}
function localDate(instant: Date, timezone: string) {
  return formatPreferenceDate(instant, { timezone, weekStart: 1, dateFormat: "YYYY-MM-DD" });
}
function partOfDay(task: TaskRecord, timezone: string): Part {
  if (!task.occurrence.dueAt) { return "anytime"; }
  const hour = localHour(new Date(task.occurrence.dueAt), timezone);
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}
function greeting(hour: number) {
  if (hour >= 5 && hour < 12) { return "Good morning"; }
  if (hour >= 12 && hour < 17) { return "Good afternoon"; }
  return "Good evening";
}
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}
// Due dates are date-only intents, so they are formatted at noon UTC to avoid shifting a day.
function sinceLabel(dueDate: string, today: string, preferences: Preferences) {
  const days = daysBetween(dueDate, today);
  const noon = new Date(`${dueDate}T12:00:00Z`);
  if (days === 1) { return "since yesterday"; }
  if (days < 7) { return `since ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(noon)}`; }
  return `since ${formatPreferenceDate(noon, { ...preferences, timezone: "UTC" })}`;
}
// "until Sun" within a week, else the saved date format.
function untilLabel(dueDate: string, today: string, preferences: Preferences) {
  const days = daysBetween(today, dueDate);
  const noon = new Date(`${dueDate}T12:00:00Z`);
  if (days === 0) { return "until today"; }
  if (days < 7) { return `until ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(noon)}`; }
  return `until ${formatPreferenceDate(noon, { ...preferences, timezone: "UTC" })}`;
}
// "Sat" for a day this week, as the Coming up card shows it.
function weekdayLabel(dueDate: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(new Date(`${dueDate}T12:00:00Z`));
}
function RepeatMark({ task }: { task: TaskRecord }) {
  if (!task.repeat) { return null; }
  return <span className="repeat-mark" title={repeatLabel(task.repeat)}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></svg><span className="sr-only">Repeats: {repeatLabel(task.repeat)}</span></span>;
}
function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** The level, shown quietly under the greeting: a star, the level and a small bar. */
function LevelChip({ progress }: { progress: Progress }) {
  const { level, into, needed } = levelProgress(progress.points);
  return <div className="level-chip">
    <span className="level-star" aria-hidden="true">★</span>
    <strong>Level {level}</strong>
    <span className="level-bar" role="progressbar" aria-label={`Points towards level ${level + 1}`} aria-valuemin={0} aria-valuemax={needed} aria-valuenow={into} aria-valuetext={`${into} of ${needed} points`}>
      {/* A new level starts a fresh bar rather than sliding back. */}
      <span key={level} style={{ width: `${Math.round(into * 100 / needed)}%` }} />
    </span>
    <span className="level-points">{into}/{needed}</span>
  </div>;
}

function Check({ task, busy, onToggle }: { task: TaskRecord; busy: boolean; onToggle: (task: TaskRecord, completed: boolean) => void }) {
  const done = task.occurrence.status === "completed";
  return <button role="checkbox" aria-checked={done} className="task-check" aria-disabled={busy} onClick={() => { if (!busy) { onToggle(task, !done); } }} aria-label={`Done: ${task.title}`}>
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12.5l4 4 8-9" /></svg>
  </button>;
}

export function MyDayScreen({ client, user, preferences, apiBaseUrl, onSettings, onTasks, onCalendar, onRoutines }: {
  client: AccountClient; user: AccountUser; preferences: Preferences; apiBaseUrl: string;
  onSettings: () => void; onTasks: () => void; onCalendar?: () => void; onRoutines?: () => void;
}) {
  const [day, setDay] = useState<MyDay | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [cheer, setCheer] = useState(false);
  const [undo, setUndo] = useState<TaskRecord | null>(null);
  const [title, setTitle] = useState("");
  const [commandId, setCommandId] = useState(() => crypto.randomUUID());
  const [now, setNow] = useState(() => new Date());
  // On a phone, My Day shows one part at a time (design board 3).
  const [phoneTab, setPhoneTab] = useState<"today" | "week" | "waiting">("today");
  const places = usePlaces();
  const active = useRef(false);
  const todayHeading = useRef<HTMLHeadingElement>(null);
  const prefix = useId();

  useEffect(() => {
    active.current = true;
    let current = true;
    void client.tasks({ kind: "my-day" }).then((result) => {
      if (!current || result.kind !== "my-day") { return; }
      setDay(result); setLoadError(""); setLoading(false);
    }).catch(() => { if (current) { setLoadError("We couldn’t open your day. Check your connection and try again."); setLoading(false); } });
    return () => { current = false; active.current = false; };
  }, [client, attempt]);

  const loadedDate = useRef<string | null>(null);
  useEffect(() => { loadedDate.current = day?.date ?? null; }, [day]);
  useEffect(() => {
    const timer = setInterval(() => {
      const next = new Date();
      setNow(next);
      // Past midnight in the saved timezone, yesterday's list quietly becomes today's.
      if (loadedDate.current && loadedDate.current !== localDate(next, preferences.timezone)) { setAttempt((value) => value + 1); }
    }, 60000);
    return () => { clearInterval(timer); };
  }, [preferences.timezone]);
  const dateNow = localDate(now, preferences.timezone);

  function refresh() { setAttempt((value) => value + 1); }
  async function perform(command: TaskCommand): Promise<TaskResult | null> {
    setBusy(true); setError(""); setMessage(""); setCheer(false);
    try { const result = await client.tasks(command); return active.current ? result : null; }
    catch (cause) {
      if (active.current) {
        setError(cause instanceof Error ? cause.message : "This could not be saved. Try again.");
        if (cause instanceof TaskActionError && cause.code === "STALE") { refresh(); }
      }
      return null;
    } finally { if (active.current) { setBusy(false); } }
  }
  function replace(task: TaskRecord) {
    // Rows are single occurrences: a repeating task can be both waiting and due today.
    const swap = (rows: TaskRecord[]) => rows.map((row) => row.occurrence.id === task.occurrence.id ? task : row);
    setDay((current) => current && { ...current, today: swap(current.today), overdue: swap(current.overdue), flexible: swap(current.flexible) });
  }
  async function complete(task: TaskRecord, completed: boolean) {
    const result = await perform({ kind: "complete-task", id: task.id, occurrenceId: task.occurrence.id, completed });
    if (result?.kind !== "task") { return; }
    // A level up gets a little extra cheer, unless the level is hidden.
    const before = day ? levelProgress(day.progress.points).level : 1;
    const progress = result.progress;
    const levelUp = completed && progress?.showLevel && levelProgress(progress.points).level > before ? levelProgress(progress.points).level : null;
    if (progress) { setDay((current) => current && { ...current, progress }); }
    setMessage(completed ? `Yay! “${task.title}” is done.${levelUp ? ` You reached level ${levelUp}!` : ""}` : `“${task.title}” is back on your list.`);
    setUndo(completed ? result.task : null); setCheer(completed);
    // Replace the row in place so keyboard focus stays on its checkbox.
    replace(result.task);
  }
  async function tickStep(task: TaskRecord, stepId: string, done: boolean) {
    const result = await perform({ kind: "tick-step", id: task.id, stepId, done });
    if (result?.kind !== "task") { return; }
    // Steps belong to the task, so every row of it shows the same ticks.
    const swap = (rows: TaskRecord[]) => rows.map((row) => row.id === task.id ? { ...row, steps: result.task.steps } : row);
    setDay((current) => current && { ...current, today: swap(current.today), overdue: swap(current.overdue), flexible: swap(current.flexible) });
  }
  async function skip(task: TaskRecord) {
    const result = await perform({ kind: "skip-task", id: task.id, occurrenceId: task.occurrence.id });
    if (result?.kind !== "task") { return; }
    setMessage(`“${task.title}” is skipped this time.`); setUndo(result.task);
    replace(result.task);
  }
  async function moveToToday(task: TaskRecord) {
    if (!day) { return; }
    const result = await perform({ kind: "reschedule-task", id: task.id, version: task.version, dueDate: day.date });
    if (result?.kind !== "task") { return; }
    setMessage(`“${task.title}” is now on today’s list.`); setUndo(null); setPhoneTab("today");
    todayHeading.current?.focus();
    refresh();
  }
  async function quickAdd(event: FormEvent) {
    event.preventDefault();
    if (!day) { return; }
    if (!title.trim()) { setError("Write a few words first."); return; }
    const result = await perform({ kind: "create-task", commandId, draft: { title: title.trim(), notes: "", priority: "normal", categoryId: null, dueDate: day.date, dueTime: null, timezone: day.timezone, repeat: null } });
    if (result?.kind !== "task") { return; }
    setTitle(""); setCommandId(crypto.randomUUID()); setUndo(null);
    setMessage(`“${result.task.title}” is on today’s list.`);
    refresh();
  }

  const today = day?.today ?? [];
  const overdue = day?.overdue ?? [];
  const done = today.filter((task) => task.occurrence.status === "completed").length;
  const left = today.length - done;
  const waiting = overdue.filter((task) => task.occurrence.status === "pending").length;
  const flexible = day?.flexible ?? [];
  const upcoming = day?.upcoming ?? [];
  // Coming up mixes the next few days' tasks with events still to come, soonest
  // first. Today's events show their time; later days show the weekday.
  const comingUp = day ? [
    ...upcoming.map((task) => {
      const time = task.occurrence.dueAt ? formatPreferenceTime(new Date(task.occurrence.dueAt), preferences) : null;
      const tomorrow = daysBetween(day.date, task.occurrence.dueDate!) === 1;
      return { key: task.occurrence.id, date: task.occurrence.dueDate!, order: task.occurrence.dueAt ?? "~", label: tomorrow ? "Tmrw" : weekdayLabel(task.occurrence.dueDate!), spoken: tomorrow ? "tomorrow" : "", text: `${task.title}${time ? `, ${time}` : ""}`, task };
    }),
    ...day.upcomingEvents.map((event) => {
      const date = event.startDate < day.date ? day.date : event.startDate;
      const isToday = date === day.date;
      const tomorrow = daysBetween(day.date, date) === 1;
      const time = event.allDay ? null : event.startDate === date ? event.startTime : null;
      return { key: `${event.id}-${event.occurrence ?? ""}`, date, order: event.startAt ?? "", label: isToday ? (time ?? "Today") : tomorrow ? "Tmrw" : weekdayLabel(date), spoken: tomorrow ? "tomorrow" : isToday && time ? "today" : "", text: `${event.title}${!isToday && time ? `, ${time}` : ""}`, task: null };
    }),
  ].sort((left, right) => left.date.localeCompare(right.date) || (left.order < right.order ? -1 : left.order > right.order ? 1 : 0)).slice(0, 5) : [];
  const thisWeek = flexible.filter((task) => task.repeat?.frequency === "weekly");
  const thisMonth = flexible.filter((task) => task.repeat?.frequency !== "weekly");
  const hour = localHour(now, preferences.timezone);
  let mood: MochiMood = "hello";
  let bubble = "";
  if (day) {
    if (today.length > 0 && left === 0) { mood = "cheer"; bubble = "All done for today. Splendid!"; }
    else if (hour >= 22 || hour < 5) { mood = "sleepy"; bubble = left ? "The rest can wait for tomorrow." : "A quiet night. Sleep well."; }
    else if (left > 0) { bubble = `${left <= 10 ? counting[left] : left} little thing${left === 1 ? "" : "s"} today. No rush.`; }
    else if (waiting > 0) { mood = "waiting"; bubble = "A few things are still waiting. No rush."; }
    else { mood = "empty"; bubble = "A clear day. Add something, or simply rest."; }
  }
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: preferences.timezone, weekday: "long" }).format(now);
  const ring = 2 * Math.PI * 30;
  const groups = parts.map((group) => ({ ...group, tasks: today.filter((task) => partOfDay(task, preferences.timezone) === group.part) })).filter((group) => group.tasks.length > 0);

  return <FoundationScreen apiBaseUrl={apiBaseUrl} accountName={user.name} onSettings={onSettings} preferences={preferences} activeView="home" onTasks={onTasks} onCalendar={onCalendar} onRoutines={onRoutines}>
    <main id="main-content" className="day-view my-day">
      <div className="my-day-heading">
        <div>
          <p className="day-date">{weekday}, <time dateTime={dateNow}>{formatPreferenceDate(now, preferences)}</time></p>
          <h1>{greeting(hour)}, {firstName(user.name)}</h1>
          <div className="my-day-chips">
            {day?.progress.showLevel && <LevelChip progress={day.progress} />}
            {places && <button type="button" className="week-chip" onClick={places.onWeek}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 20V12M10 20V7M15 20v-6M20 20V4" /></svg>Your week</button>}
          </div>
        </div>
        {day && <div className="my-day-mochi"><p className="mochi-bubble">{bubble}</p><Mochi mood={mood} size={72} /></div>}
      </div>

      <form className="quick-add" onSubmit={(event) => { void quickAdd(event); }}>
        <label className="sr-only" htmlFor={`${prefix}-quick`}>Add a task for today</label>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        <input id={`${prefix}-quick`} placeholder="Add something for today…" maxLength={200} value={title} disabled={!day} onChange={(event) => { setTitle(event.target.value); }} />
        <Button type="submit" disabled={busy || !day}>Add</Button>
      </form>

      {day && <div className="day-progress phone-only">
        <svg className="day-progress-track" viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect width="100" height="14" rx="7" className="track" />{done > 0 && <rect width={Math.max(14, Math.round(done * 100 / today.length))} height="14" rx="7" className="fill" />}</svg>
        <span>{today.length ? `${done} of ${today.length} done` : "Nothing planned yet."}</span>
      </div>}
      {day && <div className="day-tabs phone-only" role="group" aria-label="Show">
        <button type="button" aria-pressed={phoneTab === "today"} onClick={() => { setPhoneTab("today"); }}>Today</button>
        <button type="button" aria-pressed={phoneTab === "week"} onClick={() => { setPhoneTab("week"); }}>This week</button>
        <button type="button" className="day-tab-waiting" aria-pressed={phoneTab === "waiting"} onClick={() => { setPhoneTab("waiting"); }}>Waiting · {waiting}</button>
      </div>}

      {message && <p className={`account-message${cheer ? " task-cheer" : ""}`} role="status">{cheer && <Mochi mood="cheer" size={44} />}<span>{message} {undo && <button className="inline-action" disabled={busy} onClick={() => { void complete(undo, false); }}>Undo</button>}</span></p>}
      {error && <p className="account-error" role="alert">{error}</p>}

      {loading ? <p role="status" className="task-empty">Opening your day…</p> : loadError || !day ? <div className="task-empty"><p role="alert" className="account-error">{loadError}</p><Button variant="outline" onClick={() => { setLoading(true); refresh(); }}>Try again</Button></div> : <div className="my-day-columns" data-tab={phoneTab}>
        <section className="my-day-today" aria-labelledby={`${prefix}-today`}>
          <h2 id={`${prefix}-today`} ref={todayHeading} tabIndex={-1} className="sr-only">Today</h2>
          {groups.length === 0 ? <div className="my-day-empty"><Mochi mood="empty" size={96} /><h3>Nothing planned for today.</h3><p>Add something above, or give a task today’s date in Tasks.</p></div> : groups.map((group) => {
            const groupDone = group.tasks.filter((task) => task.occurrence.status === "completed").length;
            return <section key={group.part} className="day-part" aria-labelledby={`${prefix}-${group.part}`}>
              <h3 id={`${prefix}-${group.part}`}>{group.label} <span>{groupDone} of {group.tasks.length} done</span></h3>
              <ul className="day-list">{group.tasks.map((task) => {
                const isDone = task.occurrence.status === "completed";
                const time = task.occurrence.dueAt ? formatPreferenceTime(new Date(task.occurrence.dueAt), preferences) : null;
                // Several times a day: "1 of 2 today", as on the design board.
                const times = task.repeat?.times ?? [];
                const place = task.occurrence.dueTime ? times.indexOf(task.occurrence.dueTime) + 1 : 0;
                const slot = times.length > 1 && place > 0 ? `${place} of ${times.length} today` : null;
                const detail = isDone && task.occurrence.completedAt ? `Done at ${formatPreferenceTime(new Date(task.occurrence.completedAt), preferences)}` : [time, slot, task.priority === "high" ? "Important" : null].filter(Boolean).join(" · ");
                return <li key={task.occurrence.id} className={`day-row${isDone ? " is-done" : ""}`}>
                  <Check task={task} busy={busy} onToggle={(row, completed) => { void complete(row, completed); }} />
                  <div className="day-row-content"><strong>{task.title}</strong>{detail && <span>{detail}</span>}<TaskSteps task={task} busy={busy} onTick={(row, stepId, done) => { void tickStep(row, stepId, done); }} /></div>
                  <RepeatMark task={task} />
                  {task.category && <span className={`category-chip category-${task.category.color}`}>{task.category.name}</span>}
                </li>;
              })}</ul>
            </section>;
          })}
        </section>

        <aside className="my-day-side" aria-label="Your day at a glance">
          <section className="day-card day-summary" aria-labelledby={`${prefix}-summary`}>
            <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true" focusable="false"><circle cx="38" cy="38" r="30" className="ring-track" />{done > 0 && <circle cx="38" cy="38" r="30" className="ring-fill" strokeDasharray={`${ring * done / today.length} ${ring}`} transform="rotate(-90 38 38)" />}<text x="38" y="44" textAnchor="middle">{done}/{today.length}</text></svg>
            <div><h2 id={`${prefix}-summary`}>Today so far</h2><p>{today.length === 0 ? "Nothing planned yet." : left === 0 ? `All ${today.length} done. Lovely work.` : `${done} of ${today.length} done.${done > 0 ? " Lovely start." : ""}`}</p></div>
          </section>
          {overdue.length > 0 && <section className="day-card day-waiting" aria-labelledby={`${prefix}-waiting`}>
            <h2 id={`${prefix}-waiting`}>Still waiting for you</h2>
            <ul>{overdue.map((task) => {
              const isDone = task.occurrence.status === "completed";
              const skipped = task.occurrence.status === "skipped";
              return <li key={task.occurrence.id} className={isDone || skipped ? "is-done" : undefined}>
                <div className="waiting-row"><Check task={task} busy={busy} onToggle={(row, completed) => { void complete(row, completed); }} /><strong>{task.title}</strong><RepeatMark task={task} /><span>{isDone ? "Done" : skipped ? "Skipped" : sinceLabel(task.occurrence.dueDate!, day.date, preferences)}</span></div>
                {/* A repeat keeps its own schedule, so it can be let go rather than moved. */}
                {!isDone && !skipped && (task.repeat
                  ? <button className="inline-action waiting-action" disabled={busy} onClick={() => { void skip(task); }} aria-label={`Skip this time: ${task.title}`}>Skip this time</button>
                  : <button className="inline-action waiting-action" disabled={busy} onClick={() => { void moveToToday(task); }} aria-label={`Do today: ${task.title}`}>Do today</button>)}
              </li>;
            })}</ul>
            {day.overdueTotal > overdue.length && <p className="field-help">And {day.overdueTotal - overdue.length} more. <button className="inline-action" onClick={onTasks}>See them all</button></p>}
          </section>}
          {flexible.length === 0 && <p className="day-card phone-only phone-empty-week">Nothing to fit in this week. Lovely.</p>}
          {overdue.length === 0 && <p className="day-card phone-only phone-empty-waiting">Nothing is waiting for you. Lovely.</p>}
          {[{ key: "week", title: "This week, whenever", rows: thisWeek }, { key: "month", title: "This month, whenever", rows: thisMonth }].filter((card) => card.rows.length > 0).map((card) => <section key={card.key} className="day-card day-whenever" aria-labelledby={`${prefix}-${card.key}`}>
            <h2 id={`${prefix}-${card.key}`}>{card.title}</h2>
            <ul>{card.rows.map((task) => {
              const isDone = task.occurrence.status === "completed";
              return <li key={task.occurrence.id} className={isDone ? "is-done" : undefined}>
                <div className="waiting-row"><Check task={task} busy={busy} onToggle={(row, completed) => { void complete(row, completed); }} /><strong>{task.title}</strong><span>{isDone ? "Done" : untilLabel(task.occurrence.dueDate!, day.date, preferences)}</span></div>
              </li>;
            })}</ul>
          </section>)}
          {comingUp.length === 0 ? <p className="day-card phone-only phone-empty-upcoming">Nothing coming up in the next few days.</p> : <section className="day-card day-upcoming" aria-labelledby={`${prefix}-upcoming`}>
            <h2 id={`${prefix}-upcoming`}>Coming up</h2>
            <ul>{comingUp.map((row) => <li key={row.key}>
              <strong><time dateTime={row.date}>{row.label}</time>{row.spoken && <span className="sr-only"> ({row.spoken})</span>}</strong>
              <span>{row.text}</span>
              {row.task && <RepeatMark task={row.task} />}
            </li>)}</ul>
            {(day.upcomingTotal > upcoming.length || (onCalendar && day.upcomingEvents.length > 0)) && <p className="field-help">{day.upcomingTotal > upcoming.length ? `And ${day.upcomingTotal - upcoming.length} more. ` : ""}<button className="inline-action" onClick={day.upcomingEvents.length > 0 && onCalendar ? onCalendar : onTasks}>{day.upcomingEvents.length > 0 && onCalendar ? "Open the calendar" : "See them all"}</button></p>}
          </section>}
        </aside>
      </div>}
    </main>
  </FoundationScreen>;
}
