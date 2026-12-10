"use client";

import { useEffect, useState, type ReactNode } from "react";
import { checkServer, formatPreferenceDate, type Preferences } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { Brand } from "./brand";
import { HeaderAccount } from "./header-account";
import { Mochi } from "./mascot";

export interface FoundationScreenProps {
  apiBaseUrl?: string;
  accountName?: string;
  onSettings?: () => void;
  preferences?: Preferences;
  onTasks?: (() => void) | undefined;
  onHome?: (() => void) | undefined;
  activeView?: "home" | "tasks";
  children?: ReactNode;
}

function DayIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></svg>;
}

function TasksIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1.5" /><circle cx="4.5" cy="12" r="1.5" /><circle cx="4.5" cy="18" r="1.5" /></svg>;
}

export function FoundationScreen({ apiBaseUrl = "", accountName, onSettings, preferences, onTasks, onHome, activeView = "home", children }: FoundationScreenProps) {
  const [connection, setConnection] = useState<"checking" | "online" | "offline">("checking");
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => { setNow(new Date()); }, 60000);
    return () => { clearInterval(timer); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
    void checkServer(apiBaseUrl, signal).then(
      () => { if (!controller.signal.aborted) { setConnection("online"); } },
      () => { if (!controller.signal.aborted) { setConnection("offline"); } },
    );
    return () => { controller.abort(); };
  }, [apiBaseUrl, attempt]);

  function retryConnection() {
    setConnection("checking");
    setAttempt((previous) => previous + 1);
  }

  const statusText = connection === "online"
    ? "Connected"
    : connection === "offline" ? "Connection unavailable" : "Checking connection…";

  return (
    <div className="mochi-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="brand-bar">
        <Brand />
        {onSettings ? <HeaderAccount name={accountName ?? "Your space"} onSettings={onSettings} /> : <span className="brand-caption">A little room for everyday life.</span>}
      </header>

      <div className="workspace">
        <aside className="workspace-rail" aria-label="Your space">
          {activeView === "home" ? <span className="rail-current" aria-current="page"><DayIcon /> My Day</span> : <button className="workspace-nav-item" onClick={onHome}><DayIcon /> My Day</button>}
          {onTasks && (activeView === "tasks" ? <span className="rail-current" aria-current="page"><TasksIcon /> Tasks</span> : <button className="workspace-nav-item" onClick={onTasks}><TasksIcon /> Tasks</button>)}
          <p className="rail-note">Life happens.<br />Mochi remembers.</p>
        </aside>

        {children ?? <main id="main-content" className="day-view">
          {onTasks && <nav className="mobile-workspace-nav" aria-label="Workspace"><span aria-current="page">My Day</span><button onClick={onTasks}>Tasks</button></nav>}
          <div className="day-heading">
            <h1>My Day</h1>
            <p>A little order. A little breathing room.</p>
            {preferences && <p className="day-date"><time dateTime={formatPreferenceDate(now, { ...preferences, dateFormat: "YYYY-MM-DD" })}>{formatPreferenceDate(now, preferences)}</time><span>{preferences.timezone.replaceAll("_", " ")}</span></p>}
          </div>

          <section className="welcome-note" aria-labelledby="welcome-title">
            <Mochi className="note-symbol" mood="hello" size={96} />
            <h2 id="welcome-title">Your space is taking shape.</h2>
            <p>Mochi is getting ready to hold your tasks, routines and little things to remember.</p>
            <p className="note-postscript">One small thing at a time.</p>
          </section>

          <section className="connection-panel" aria-label="Connection">
            <div>
              <p className="connection-title"><span className={`status-dot status-${connection}`} aria-hidden="true" />
                <span role="status" aria-live="polite">{statusText}</span>
              </p>
              <p className="connection-description">{connection === "offline" ? "Check your connection, then try again." : "A quiet place for the things you want to remember."}</p>
            </div>
            <Button variant="outline" disabled={connection === "checking"} onClick={retryConnection}>
              {connection === "checking" ? "Checking…" : "Check connection"}
            </Button>
          </section>
          <footer className="day-footer">A little order in your everyday chaos.</footer>
        </main>}
      </div>
    </div>
  );
}
