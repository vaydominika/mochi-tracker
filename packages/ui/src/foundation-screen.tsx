"use client";

import type { ReactNode } from "react";
import type { Preferences } from "@mochi/api-contracts";
import { Brand } from "./brand";
import { HeaderAccount } from "./header-account";

export interface FoundationScreenProps {
  apiBaseUrl?: string;
  accountName?: string;
  onSettings?: () => void;
  preferences?: Preferences;
  onTasks?: (() => void) | undefined;
  onHome?: (() => void) | undefined;
  activeView?: "home" | "tasks";
  children: ReactNode;
}

function DayIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></svg>;
}

function TasksIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1.5" /><circle cx="4.5" cy="12" r="1.5" /><circle cx="4.5" cy="18" r="1.5" /></svg>;
}

export function FoundationScreen({ accountName, onSettings, onTasks, onHome, activeView = "home", children }: FoundationScreenProps) {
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
        {children}
      </div>
    </div>
  );
}
