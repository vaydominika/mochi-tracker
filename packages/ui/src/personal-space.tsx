"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { formatPreferenceDate, formatPreferenceTime, preferencesSchema, suggestedPreferences, type AccountClient, type AccountSettings, type AccountUser, type Preferences } from "@mochi/api-contracts";
import { Brand } from "./brand";
import { Mochi } from "./mascot";
import { HeaderAccount } from "./header-account";
import { Button } from "./components/button";
import { PreferenceSelect, TimezonePicker } from "./components/preference-picker";
import { CalendarScreen } from "./calendar-screen";
import { RoutinesScreen } from "./routines-screen";
import { TasksScreen } from "./tasks-screen";
import { MyDayScreen } from "./my-day";
import { applyLook } from "./look";
import { PlacesContext } from "./places";
import { StickiesScreen } from "./stickies-screen";
import { WeekScreen } from "./week-screen";

type SettingsState = { status: "loading" } | { status: "error" } | { status: "ready"; settings: AccountSettings | null };

function PreferencesForm({ settings, onSave, onHome, embedded = false }: { settings: AccountSettings | null; onSave: (preferences: Preferences) => Promise<void>; onHome: () => void; embedded?: boolean }) {
  const [defaults] = useState(suggestedPreferences);
  const [draft, setDraft] = useState<Preferences>(() => settings ? { timezone: settings.timezone, weekStart: settings.weekStart, dateFormat: settings.dateFormat } : defaults);
  const [instant] = useState(() => new Date());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const prefix = useId();
  const onboarding = settings === null;
  const [timezones] = useState(() => [...new Set(["UTC", draft.timezone, ...Intl.supportedValuesOf("timeZone")])].sort());

  async function save(input: Preferences) {
    const parsed = preferencesSchema.safeParse(input);
    setMessage(""); setError("");
    if (!parsed.success) { setError("Choose a valid timezone, week start and date format."); return; }
    setBusy(true);
    try { await onSave(parsed.data); setMessage("Your preferences have been saved."); }
    catch { setError("Your preferences could not be saved. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  return <>
    {(!embedded || onboarding) && <p className="account-intro">{onboarding ? "A few preferences for your everyday life. Keep the defaults, or make them your own." : "Choose how dates and weeks appear in your space. The interface stays in English."}</p>}
    {error && <p className="account-error" role="alert">{error}</p>}
    {message && <p className="account-message" role="status">{message}</p>}
    <form onSubmit={(event) => { event.preventDefault(); void save(draft); }}>
      <fieldset className="preferences-fields" disabled={busy}>
        <div className="account-field preferences-timezone">
          <label htmlFor={`${prefix}-timezone`}>Timezone</label>
          <TimezonePicker id={`${prefix}-timezone`} value={draft.timezone} onChange={(timezone) => { setDraft({ ...draft, timezone }); }} timezones={timezones} describedBy={`${prefix}-timezone-help`} disabled={busy} />
          <p className="field-help" id={`${prefix}-timezone-help`}>{onboarding ? "Suggested from this device. Your saved choice will be used on your other devices too." : "Travelling? This stays as you set it until you change it."}</p>
        </div>
        <div className="preferences-pair">
          <div className="account-field"><label htmlFor={`${prefix}-week`}>Week starts on</label>
            <PreferenceSelect id={`${prefix}-week`} value={String(draft.weekStart)} onChange={(value) => { setDraft({ ...draft, weekStart: Number(value) as 0 | 1 }); }} disabled={busy} options={[{ value: "1", label: "Monday" }, { value: "0", label: "Sunday" }]} />
          </div>
          <div className="account-field"><label htmlFor={`${prefix}-date`}>Date format</label>
            <PreferenceSelect id={`${prefix}-date`} value={draft.dateFormat} onChange={(value) => { setDraft({ ...draft, dateFormat: value as Preferences["dateFormat"] }); }} disabled={busy} options={[
              { value: "DD/MM/YYYY", label: "DD/MM/YYYY", description: "Day / month / year" },
              { value: "MM/DD/YYYY", label: "MM/DD/YYYY", description: "Month / day / year" },
              { value: "YYYY-MM-DD", label: "YYYY-MM-DD", description: "Year – month – day" },
            ]} />
          </div>
        </div>
        <div className="preferences-preview" aria-label="Date preview" aria-live="polite">
          <span>Today, in your space</span>
          <strong>{formatPreferenceDate(instant, draft)}</strong>
          <span>{formatPreferenceTime(instant, draft)} · {draft.timezone.replaceAll("_", " ")}</span>
          <span>Weeks begin on {draft.weekStart === 1 ? "Monday" : "Sunday"}.</span>
        </div>
        <Button type="submit">{busy ? "Saving…" : onboarding ? "Save and continue" : "Save preferences"}</Button>
      </fieldset>
      {(onboarding || !embedded) && <div className="account-links preferences-actions">
        {onboarding ? <button type="button" disabled={busy} onClick={() => { void save(defaults); }}>Skip setup</button> : <button type="button" disabled={busy} onClick={onHome}>Back to My Day</button>}
      </div>}
    </form>
    {onboarding && <p className="field-help preferences-footnote">Skipping keeps the defaults. You can change these later in Settings.</p>}
  </>;
}

export function useSettings(client: AccountClient) {
  const [state, setState] = useState<SettingsState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    let current = true;
    void client.getSettings().then((settings) => {
      if (current) { setState({ status: "ready", settings }); if (settings) { applyLook(settings); } }
    }).catch(() => { if (current) { setState({ status: "error" }); } });
    return () => { current = false; active.current = false; };
  }, [client, attempt]);

  async function save(preferences: Preferences): Promise<boolean> {
    const settings = await client.saveSettings(preferences);
    if (!active.current) { return false; }
    setState({ status: "ready", settings });
    applyLook(settings);
    return true;
  }
  function retry() { setState({ status: "loading" }); setAttempt((value) => value + 1); }
  return { state, save, retry };
}

function SettingsFeedback({ retry, failed }: { retry: () => void; failed: boolean }) {
  return failed ? <><p className="account-error" role="alert">We couldn’t load your preferences. Check your connection and try again.</p><Button onClick={retry}>Try again</Button></> : <p role="status">Checking your preferences…</p>;
}

export function PreferencesPanel({ client, onHome }: { client: AccountClient; onHome: () => void }) {
  const { state, save, retry } = useSettings(client);
  return state.status === "ready"
    ? <PreferencesForm settings={state.settings} onHome={onHome} embedded onSave={async (preferences) => { await save(preferences); }} />
    : <SettingsFeedback retry={retry} failed={state.status === "error"} />;
}

export type SpaceView = "home" | "tasks" | "calendar" | "routines" | "stickies" | "week";
export function PersonalSpace({ client, user, view, apiBaseUrl, onSettings, onHome, onTasks, onCalendar, onRoutines, onStickies, onWeek }: {
  client: AccountClient; user: AccountUser; apiBaseUrl: string;
  view: SpaceView; onSettings: () => void; onHome: () => void; onTasks: () => void; onCalendar: () => void; onRoutines: () => void; onStickies: () => void; onWeek: () => void;
}) {
  const { state, save, retry } = useSettings(client);
  // Bumped when quick search changes a task, so the open screen loads afresh.
  const [freshness, setFreshness] = useState(0);

  if (state.status === "ready" && state.settings) {
    const places = { onSettings, onHome, onTasks, onCalendar, onRoutines };
    const props = { client, user, preferences: state.settings, apiBaseUrl, ...places };
    const screen = view === "routines" ? <RoutinesScreen {...props} />
      : view === "calendar" ? <CalendarScreen {...props} />
      : view === "tasks" ? <TasksScreen {...props} />
      : view === "stickies" ? <StickiesScreen {...props} />
      : view === "week" ? <WeekScreen {...props} />
      : <MyDayScreen {...props} />;
    return <PlacesContext.Provider value={{ client, preferences: state.settings, onStickies, onWeek, onTasksChanged: () => { setFreshness((value) => value + 1); } }}><Fragment key={freshness}>{screen}</Fragment></PlacesContext.Provider>;
  }

  let content: ReactNode;
  let heading = "Opening your preferences…";
  if (state.status === "loading") { content = <SettingsFeedback retry={retry} failed={false} />; }
  else if (state.status === "error") {
    heading = "Your preferences";
    content = <SettingsFeedback retry={retry} failed />;
  } else {
    heading = state.settings ? "Your preferences" : "Make this space yours";
    content = <PreferencesForm settings={state.settings} onHome={onHome} onSave={async (preferences) => {
      if (await save(preferences)) { onHome(); }
    }} />;
  }
  return <div className="mochi-shell account-shell">
    <a className="skip-link" href="#preferences-content">Skip to content</a>
    <header className="brand-bar"><Brand /><HeaderAccount name={user.name} onSettings={onSettings} /></header>
    <main id="preferences-content" className="account-main preferences-main">
      <section className="account-card preferences-card" aria-labelledby="preferences-heading"><Mochi className="account-mascot" mood="hello" size={88} /><h1 id="preferences-heading">{heading}</h1>{content}</section>
    </main>
    <footer className="account-footer">Life happens. Mochi remembers.</footer>
  </div>;
}
