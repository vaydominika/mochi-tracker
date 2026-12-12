"use client";

import type { ReactNode } from "react";
import type { Preferences } from "@mochi/api-contracts";
import { Brand } from "./brand";
import { usePlaces } from "./places";
import { QuickSearch } from "./quick-search";

export interface FoundationScreenProps {
  apiBaseUrl?: string;
  accountName?: string;
  onSettings?: () => void;
  preferences?: Preferences;
  onTasks?: (() => void) | undefined;
  onHome?: (() => void) | undefined;
  onCalendar?: (() => void) | undefined;
  onRoutines?: (() => void) | undefined;
  activeView?: "home" | "tasks" | "calendar" | "routines" | "stickies" | "week";
  children: ReactNode;
}

function DayIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></svg>;
}

function TasksIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1.5" /><circle cx="4.5" cy="12" r="1.5" /><circle cx="4.5" cy="18" r="1.5" /></svg>;
}

function RoutinesIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></svg>;
}

function CalendarIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3.5" /><path d="M8 3v4M16 3v4M3.5 10h17" /><circle cx="8.5" cy="14.5" r="0.6" /><circle cx="12" cy="14.5" r="0.6" /><circle cx="15.5" cy="14.5" r="0.6" /></svg>;
}

function StickiesIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h14a1 1 0 0 1 1 1v9l-6 6H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" /><path d="M14 20v-5a1 1 0 0 1 1-1h5" /><path d="M8 9h8M8 13h4" /></svg>;
}

function WeekIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 20V12M10 20V7M15 20v-6M20 20V4" /></svg>;
}

function GearIcon() {
  return <svg className="rail-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9.4 3-.5 2-1.7 1-2-.6-2.6 4.5L4.2 11v2l-1.6 1.1 2.6 4.5 2-.6 1.7 1 .5 2h5.2l.5-2 1.7-1 2 .6 2.6-4.5-1.6-1.1v-2l1.6-1.1-2.6-4.5-2 .6-1.7-1-.5-2Z" /><circle cx="12" cy="12" r="3" /></svg>;
}

// The signed-in frame (design canvas boards 2 and 3). On wide screens a side rail
// holds the name, the places and the account card; on a phone the same places
// become a tab bar along the bottom.
export function FoundationScreen({ accountName, onSettings, onTasks, onHome, onCalendar, onRoutines, activeView = "home", children }: FoundationScreenProps) {
  const name = accountName ?? "Your space";
  const places = usePlaces();
  return (
    <div className="mochi-shell app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className="workspace">
        <nav className="workspace-rail" aria-label="Workspace">
          <span className="rail-brand"><Brand /></span>
          {activeView === "home" ? <span className="rail-current" aria-current="page"><DayIcon /> My Day</span> : <button className="workspace-nav-item" onClick={onHome}><DayIcon /> My Day</button>}
          {onTasks && (activeView === "tasks" ? <span className="rail-current" aria-current="page"><TasksIcon /> Tasks</span> : <button className="workspace-nav-item" onClick={onTasks}><TasksIcon /> Tasks</button>)}
          {onRoutines && (activeView === "routines" ? <span className="rail-current" aria-current="page"><RoutinesIcon /> Routines</span> : <button className="workspace-nav-item" onClick={onRoutines}><RoutinesIcon /> Routines</button>)}
          {onCalendar && (activeView === "calendar" ? <span className="rail-current" aria-current="page"><CalendarIcon /> Calendar</span> : <button className="workspace-nav-item" onClick={onCalendar}><CalendarIcon /> Calendar</button>)}
          {places && (activeView === "stickies" ? <span className="rail-current" aria-current="page"><StickiesIcon /> Stickies</span> : <button className="workspace-nav-item" onClick={places.onStickies}><StickiesIcon /> Stickies</button>)}
          {/* On a phone, the week is reached from My Day, so the tab bar stays roomy. */}
          {places && (activeView === "week" ? <span className="rail-current rail-wide-only" aria-current="page"><WeekIcon /> My week</span> : <button className="workspace-nav-item rail-wide-only" onClick={places.onWeek}><WeekIcon /> My week</button>)}
          {places && <QuickSearch />}
          {onSettings && <button className="workspace-nav-item rail-settings-tab" onClick={onSettings}><GearIcon /> Settings</button>}
          {onSettings && <div className="rail-account">
            <span className="rail-avatar" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || "M"}</span>
            <span className="rail-name" title={name}>{name}</span>
            <button className="rail-settings" type="button" aria-label="Settings" title="Settings" onClick={onSettings}><GearIcon /></button>
          </div>}
        </nav>
        {children}
      </div>
    </div>
  );
}
