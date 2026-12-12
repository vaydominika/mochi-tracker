"use client";
import { createContext, useContext } from "react";
import type { AccountClient, Preferences } from "@mochi/api-contracts";

// What every signed-in screen shares without threading it through each one:
// the account client and preferences (for quick search), the newer places, and
// a way to tell the open screen that tasks changed elsewhere.
export type Places = {
  client: AccountClient; preferences: Preferences;
  onStickies: () => void; onWeek: () => void; onTasksChanged: () => void;
};
export const PlacesContext = createContext<Places | null>(null);
export function usePlaces(): Places | null { return useContext(PlacesContext); }
