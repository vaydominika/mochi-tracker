import { resolve, sep } from "node:path";
import type { DesktopAccountCommand } from "@mochi/api-contracts/desktop";

export const DEVELOPMENT_RENDERER = "http://127.0.0.1:5173";

export function parseAccountCommand(input: unknown): DesktopAccountCommand {
  if (!input || typeof input !== "object" || Array.isArray(input) || !("action" in input)) { throw new Error("Invalid account request."); }
  const record = input as Record<string, unknown>;
  const text = (key: string, maximum: number) => typeof record[key] === "string" && record[key].length > 0 && record[key].length <= maximum;
  const exact = (...keys: string[]) => Object.keys(record).every((key) => ["action", ...keys].includes(key));
  switch (record.action) {
    case "get": case "start-google-sign-in": case "sign-out":
      if (exact()) { return { action: record.action }; } break;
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
