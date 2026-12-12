import { resolve, sep } from "node:path";
import type { DesktopAccountCommand } from "@mochi/api-contracts/desktop";

export const DEVELOPMENT_RENDERER = "http://127.0.0.1:5173";

export function parseAccountCommand(input: unknown): DesktopAccountCommand {
  if (!input || typeof input !== "object" || Array.isArray(input) || !("action" in input)) { throw new Error("Invalid account request."); }
  const record = input as Record<string, unknown>;
  const text = (key: string, maximum: number) => typeof record[key] === "string" && record[key].length > 0 && record[key].length <= maximum;
  const exact = (...keys: string[]) => Object.keys(record).every((key) => ["action", ...keys].includes(key));
  switch (record.action) {
    case "tasks": {
      const command = record.command;
      if (!exact("command") || !command || typeof command !== "object" || Array.isArray(command) || JSON.stringify(command).length > 24576) { break; }
      const input = command as Record<string, unknown>;
      const fields: Record<string, string[]> = {
        "list-tasks": ["kind", "query"], "get-task": ["kind", "id"], "create-task": ["kind", "commandId", "draft"],
        "update-task": ["kind", "id", "version", "draft"], "archive-task": ["kind", "id", "version", "archived"], "complete-task": ["kind", "id", "occurrenceId", "completed"], "skip-task": ["kind", "id", "occurrenceId"],
        "delete-task": ["kind", "id", "version"], "list-categories": ["kind"], "my-day": ["kind"], "reschedule-task": ["kind", "id", "version", "dueDate"], "create-category": ["kind", "commandId", "draft"], "update-category": ["kind", "id", "version", "draft"],
        "calendar": ["kind", "from", "to"], "create-event": ["kind", "commandId", "draft"], "update-event": ["kind", "id", "version", "draft"], "delete-event": ["kind", "id", "version"], "skip-event": ["kind", "id", "version", "occurrence"], "update-event-occurrence": ["kind", "id", "version", "occurrence", "draft"], "list-routines": ["kind"],
        "tick-step": ["kind", "id", "stepId", "done"], "list-stickies": ["kind"], "create-sticky": ["kind", "commandId", "draft"], "update-sticky": ["kind", "id", "version", "draft"], "delete-sticky": ["kind", "id", "version"],
        "my-week": ["kind", "weeksAgo"],
      };
      const allowed = typeof input.kind === "string" ? fields[input.kind] : undefined;
      if (!allowed || Object.keys(input).some((key) => !allowed.includes(key))) { break; }
      for (const key of ["draft", "query"]) {
        const nested = input[key];
        if (nested !== undefined) {
          const keys = key === "query" ? ["search", "archived", "category", "priority", "schedule", "status", "sort", "page"] : String(input.kind).endsWith("category") ? ["name", "color", "icon"] : String(input.kind).endsWith("sticky") ? ["text", "color"] : String(input.kind).includes("event") ? ["title", "notes", "allDay", "startDate", "endDate", "startTime", "endTime", "timezone", "repeat"] : ["title", "notes", "priority", "categoryId", "dueDate", "dueTime", "timezone", "repeat", "steps", "reminders"];
          if (!nested || typeof nested !== "object" || Array.isArray(nested) || Object.keys(nested).some((field) => !keys.includes(field))) { throw new Error("Invalid task request."); }
        }
      }
      return { action: "tasks", command: command as Extract<DesktopAccountCommand, { action: "tasks" }>["command"] };
    }
    case "get": case "get-settings": case "start-google-sign-in": case "sign-out": case "test-notification":
      if (exact()) { return { action: record.action }; } break;
    case "save-settings": {
      const preferences = record.preferences;
      if (exact("preferences") && preferences && typeof preferences === "object" && !Array.isArray(preferences)) {
        const fields = preferences as Record<string, unknown>;
        const keys = Object.keys(fields);
        if (["timezone", "weekStart", "dateFormat"].every((key) => keys.includes(key)) && keys.every((key) => ["timezone", "weekStart", "dateFormat", "showMascot", "appearance", "showLevel"].includes(key)) &&
          typeof fields.timezone === "string" && fields.timezone.length > 0 && fields.timezone.length <= 100 &&
          (fields.weekStart === 0 || fields.weekStart === 1) &&
          (fields.dateFormat === "DD/MM/YYYY" || fields.dateFormat === "MM/DD/YYYY" || fields.dateFormat === "YYYY-MM-DD") &&
          (fields.showMascot === undefined || typeof fields.showMascot === "boolean") &&
          (fields.appearance === undefined || fields.appearance === "system" || fields.appearance === "light" || fields.appearance === "dark") &&
          (fields.showLevel === undefined || typeof fields.showLevel === "boolean")) {
          // Transport bounds only; the server owns timezone/domain validation.
          return { action: "save-settings", preferences: {
            timezone: fields.timezone, weekStart: fields.weekStart, dateFormat: fields.dateFormat,
            ...(fields.showMascot === undefined ? {} : { showMascot: fields.showMascot }),
            ...(fields.appearance === undefined ? {} : { appearance: fields.appearance }),
            ...(fields.showLevel === undefined ? {} : { showLevel: fields.showLevel }),
          } };
        }
      }
      break;
    }
    case "sign-up":
      if (exact("name", "email", "password") && text("name", 80) && text("email", 254) && text("password", 128)) {
        return { action: "sign-up", name: record.name as string, email: record.email as string, password: record.password as string };
      } break;
    case "sign-in":
      if (exact("email", "password") && text("email", 254) && text("password", 128)) {
        return { action: "sign-in", email: record.email as string, password: record.password as string };
      } break;
    case "resend-verification": case "request-reset":
      if (exact("email") && text("email", 254)) { return { action: record.action, email: record.email as string }; } break;
    case "exchange":
      if (exact("code") && text("code", 2048)) { return { action: "exchange", code: record.code as string }; } break;
    case "profile":
      if (exact("name") && text("name", 80)) { return { action: "profile", name: record.name as string }; } break;
    case "change-email":
      if (exact("email") && text("email", 254)) { return { action: "change-email", email: record.email as string }; } break;
    case "change-password":
      if (exact("currentPassword", "newPassword") && text("currentPassword", 128) && text("newPassword", 128)) {
        return { action: "change-password", currentPassword: record.currentPassword as string, newPassword: record.newPassword as string };
      } break;
  }
  throw new Error("Invalid account request.");
}

export function isTrustedRenderer(rawUrl: string, development: boolean): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.username || url.password) {
      return false;
    }
    if (development) {
      return url.origin === DEVELOPMENT_RENDERER;
    }
    return url.protocol === "mochi:" && url.hostname === "app" && url.port === "";
  } catch {
    return false;
  }
}

export function rendererFile(root: string, rawPath: string): string | null {
  try {
    const decoded = decodeURIComponent(rawPath);
    if (decoded.includes("\0") || decoded.includes("\\")) {
      return null;
    }
    const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
    const target = resolve(root, relative);
    return target.startsWith(`${resolve(root)}${sep}`) ? target : null;
  } catch {
    return null;
  }
}

export function apiBaseUrl(value: string | undefined, packaged: boolean): string {
  if (!value && packaged) {
    throw new Error("A distributed build requires an HTTPS API URL.");
  }
  const url = new URL(value || "http://127.0.0.1:3000");
  const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const transportAllowed = url.protocol === "https:" || (!packaged && url.protocol === "http:" && loopback.has(url.hostname));
  if (!transportAllowed || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("The API URL must be an HTTPS origin (loopback HTTP is allowed in local development).");
  }
  return url.origin;
}

export function rendererCsp(serverOrigin: string, development: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self'${development ? " 'unsafe-inline'" : ""}`,
    `style-src 'self'${development ? " 'unsafe-inline'" : ""}`,
    `connect-src 'self' ${serverOrigin}${development ? " ws://127.0.0.1:5173" : ""}`,
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join("; ");
}
