import { resolve, sep } from "node:path";

export const DEVELOPMENT_RENDERER = "http://127.0.0.1:5173";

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
