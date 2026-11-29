"use client";

import { useEffect, useState } from "react";
import { checkServer } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { Brand } from "./brand";

export interface FoundationScreenProps {
  apiBaseUrl?: string;
  accountName?: string;
  onManageAccount?: () => void;
}

export function FoundationScreen({ apiBaseUrl = "", accountName, onManageAccount }: FoundationScreenProps) {
  const [connection, setConnection] = useState<"checking" | "online" | "offline">("checking");
  const [attempt, setAttempt] = useState(0);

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
        {onManageAccount ? <Button variant="outline" onClick={onManageAccount}>Your account<span className="account-name"> · {accountName}</span></Button> : <span className="brand-caption">A little room for everyday life.</span>}
      </header>

      <div className="workspace">
        <aside className="workspace-rail" aria-label="Your space">
          <span className="rail-current" aria-current="page"><span aria-hidden="true">◒</span> My Day</span>
          <p className="rail-note">Life happens.<br />Mochi remembers.</p>
        </aside>

        <main id="main-content" className="day-view">
          <div className="day-heading">
            <h1>My Day</h1>
            <p>A little order. A little breathing room.</p>
          </div>

          <section className="welcome-note" aria-labelledby="welcome-title">
            <span className="note-tab" aria-hidden="true" />
            <span className="note-symbol" aria-hidden="true">✳</span>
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
        </main>
      </div>
    </div>
  );
}
