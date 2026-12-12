"use client";
import { useEffect, useRef, useState } from "react";
import { formatPreferenceDate, formatPreferenceTime, type AccountClient, type AccountUser, type Preferences, type WeekOverview } from "@mochi/api-contracts";
import { FoundationScreen } from "./foundation-screen";
import { Button } from "./components/button";
import { Mochi, type MochiMood } from "./mascot";

function noon(date: string) { return new Date(`${date}T12:00:00Z`); }
const weekday = (date: string, style: "short" | "long") => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: style }).format(noon(date));
const shortDate = (date: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(noon(date));

function cheer(week: WeekOverview): { mood: MochiMood; words: string } {
  const busyDays = week.days.filter((day) => day.done > 0).length;
  if (week.total === 0) { return { mood: "sleepy", words: week.weeksAgo === 0 ? "A quiet week so far. That’s alright too." : "A quiet week. Rest counts as well." }; }
  if (busyDays >= 5) { return { mood: "cheer", words: `Something done on ${busyDays} days. What a lovely rhythm!` }; }
  if (week.total >= 10) { return { mood: "cheer", words: "Look at all you did. Splendid!" }; }
  return { mood: "happy", words: week.weeksAgo === 0 ? "A gentle week so far. Well done." : "A gentle week. Well done." };
}

// The weekly look back: what was finished and the points it earned, one week at a time.
export function WeekScreen({ client, user, preferences, apiBaseUrl, onSettings, onHome, onTasks, onCalendar, onRoutines }: {
  client: AccountClient; user: AccountUser; preferences: Preferences; apiBaseUrl: string;
  onSettings: () => void; onHome: () => void; onTasks: () => void; onCalendar?: () => void; onRoutines?: () => void;
}) {
  const [weeksAgo, setWeeksAgo] = useState(0);
  const [week, setWeek] = useState<WeekOverview | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let current = true;
    void client.tasks({ kind: "my-week", weeksAgo }).then((result) => {
      if (current && result.kind === "week") { setWeek(result.week); setLoadError(""); }
    }).catch(() => { if (current) { setLoadError("We couldn’t open your week. Check your connection and try again."); } });
    return () => { current = false; };
  }, [client, weeksAgo, attempt]);

  const shown = week && week.weeksAgo === weeksAgo ? week : null;
  const most = shown ? Math.max(1, ...shown.days.map((day) => day.done)) : 1;
  const best = shown && shown.total > 0 ? shown.days.reduce((top, day) => day.done > top.done ? day : top) : null;
  const title = weeksAgo === 0 ? "This week" : weeksAgo === 1 ? "Last week" : `${weeksAgo} weeks ago`;
  const words = shown ? cheer(shown) : null;
  const byDay = shown ? [...shown.days].reverse().map((day) => ({ ...day, rows: shown.finished.filter((row) => row.date === day.date) })).filter((day) => day.rows.length > 0) : [];

  return <FoundationScreen apiBaseUrl={apiBaseUrl} accountName={user.name} onSettings={onSettings} preferences={preferences} activeView="week" onTasks={onTasks} onHome={onHome} onCalendar={onCalendar} onRoutines={onRoutines}>
    <main id="main-content" className="tasks-view week-view">
      <div className="tasks-heading">
        <div className="tasks-title"><Mochi mood={words?.mood ?? "hello"} size={64} /><div><h1 ref={heading} tabIndex={-1}>Your week</h1><p>{words?.words ?? "A little look back."}</p></div></div>
        <div className="week-nav" role="group" aria-label="Choose a week">
          <button type="button" className="week-step" aria-label="Earlier week" disabled={weeksAgo >= 52} onClick={() => { setWeeksAgo(weeksAgo + 1); }}>‹</button>
          <span aria-live="polite"><strong>{title}</strong>{shown && <span className="week-range">{shortDate(shown.from)} – {shortDate(shown.to)}</span>}</span>
          <button type="button" className="week-step" aria-label="Later week" disabled={weeksAgo === 0} onClick={() => { setWeeksAgo(weeksAgo - 1); }}>›</button>
        </div>
      </div>
      {loadError ? <div className="task-empty"><p role="alert" className="account-error">{loadError}</p><Button variant="outline" onClick={() => { setLoadError(""); setAttempt((value) => value + 1); }}>Try again</Button></div>
        : !shown ? <p role="status" className="task-empty">Opening your week…</p>
        : <>
          <section className="week-stats" aria-label="Week in numbers">
            <div className="week-stat"><strong>{shown.total}</strong><span>{shown.total === 1 ? "thing finished" : "things finished"}</span></div>
            <div className="week-stat week-stat-points"><strong>{shown.points}</strong><span>points earned</span></div>
            <div className="week-stat"><strong>{best ? weekday(best.date, "short") : "–"}</strong><span>{best ? `busiest day · ${best.done} done` : "no busiest day yet"}</span></div>
          </section>
          <section className="day-card week-chart-card" aria-labelledby="week-chart-heading">
            <h2 id="week-chart-heading">Finished each day</h2>
            <ol className="week-chart">{shown.days.map((day) => <li key={day.date} title={`${weekday(day.date, "long")}: ${day.done} done, ${day.points} points`}>
              <span className="week-count">{day.done > 0 ? day.done : ""}</span>
              <span className="week-bar-track" aria-hidden="true"><span className="week-bar" style={{ height: day.done > 0 ? `${Math.max(8, Math.round(day.done * 100 / most))}%` : "0" }} /></span>
              <span className="week-day"><span aria-hidden="true">{weekday(day.date, "short").slice(0, 2)}</span><span className="sr-only">{weekday(day.date, "long")}: {day.done} done, {day.points} points</span></span>
            </li>)}</ol>
          </section>
          <section aria-labelledby="week-list-heading" className="week-list">
            <h2 id="week-list-heading">What you finished</h2>
            {byDay.length === 0 ? <div className="task-empty"><Mochi mood="empty" size={88} /><p>Nothing ticked off {weeksAgo === 0 ? "yet this week" : "that week"}.</p>{weeksAgo === 0 && <Button variant="outline" onClick={onHome}>Back to My Day</Button>}</div>
              : byDay.map((day) => <section key={day.date} className="day-card week-day-card" aria-label={`${weekday(day.date, "long")} ${formatPreferenceDate(noon(day.date), { ...preferences, timezone: "UTC" })}`}>
                <h3>{weekday(day.date, "long")} <span>{shortDate(day.date)} · {day.done} done · {day.points} pts</span></h3>
                <ul>{day.rows.map((row) => <li key={`${row.taskId}-${row.completedAt}`}>
                  <span className={`week-dot${row.categoryColor ? ` category-${row.categoryColor}` : ""}`} aria-hidden="true" />
                  <strong>{row.title}</strong>
                  <span className="week-meta">{formatPreferenceTime(new Date(row.completedAt), preferences)}{row.points > 0 ? ` · +${row.points}` : ""}</span>
                </li>)}</ul>
              </section>)}
            {shown.total > shown.finished.length && <p className="field-help">And {shown.total - shown.finished.length} more.</p>}
          </section>
        </>}
    </main>
  </FoundationScreen>;
}
