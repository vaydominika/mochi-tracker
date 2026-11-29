import "server-only";
import { getAuth } from "./auth";
import { validMutationOrigin } from "./account";
import { desktopOAuthQuerySchema, profileUpdateSchema } from "@mochi/api-contracts";
import { authConfiguration, googleProviderConfiguration } from "./auth-config";

const routes = new Set([
  "/sign-up/email", "/sign-in/email", "/sign-out", "/get-session",
  "/request-password-reset", "/reset-password", "/send-verification-email",
  "/change-password", "/change-email", "/electron/token", "/electron/transfer-user",
  "/verify-email-once",
  "/sign-in/social", "/callback/google",
]);

function failure(message: string, status: number): Response {
  return Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handleAuth(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "");
  if (!routes.has(path)) { return failure("Not found.", 404); }
  if (path === "/callback/google" && request.method !== "GET") { return failure("Use the Google browser callback.", 405); }
  if (path === "/sign-in/social" && request.method !== "POST") { return failure("Use a sign-in request.", 405); }
  if (request.method !== "GET" && !validMutationOrigin(request)) { return failure("This request is not allowed.", 403); }
  if (request.method !== "GET" && !request.headers.get("content-type")?.includes("application/json")) { return failure("Use a JSON request.", 415); }
  const headers = new Headers(request.headers);
  headers.set("x-mochi-auth-ip", "127.0.0.1");
  let body: string | undefined;
  if (request.method === "POST") {
    const raw = await request.text();
    if (raw.length > 16384) { return failure("The request is too large.", 413); }
    try {
      const data: Record<string, unknown> = JSON.parse(raw || "{}");
      if (!data || typeof data !== "object" || Array.isArray(data)) { return failure("Invalid request.", 400); }
      for (const field of ["email", "newEmail"]) {
        if (typeof data[field] === "string") { data[field] = data[field].trim().toLowerCase(); }
      }
      if (path === "/sign-up/email") {
        const profile = profileUpdateSchema.safeParse({ name: data.name });
        if (!profile.success) { return failure("Enter a name between 1 and 80 characters.", 400); }
        data.name = profile.data.name;
      }
      if (path === "/change-password") { data.revokeOtherSessions = true; }
      if (path === "/sign-in/social") {
        const allowed = ["provider", "callbackURL", "newUserCallbackURL", "errorCallbackURL", "disableRedirect"];
        if (data.provider !== "google" || Object.keys(data).some((key) => !allowed.includes(key))) {
          return failure("Only Google browser sign-in is supported.", 400);
        }
        if (!googleProviderConfiguration()) { return failure("Google sign-in is temporarily unavailable. Please use email and password.", 503); }
        const config = authConfiguration();
        const callback = new URL("/", config.baseURL);
        const incoming = new URL(request.url).searchParams;
        if (["client_id", "state", "code_challenge"].some((key) => incoming.has(key))) {
          const desktop = desktopOAuthQuerySchema.safeParse(Object.fromEntries(incoming));
          if (!desktop.success) { return failure("Start Google sign-in again from Mochi.", 400); }
          callback.search = new URLSearchParams(desktop.data).toString();
        }
        // Only our canonical return page is allowed; ignore client redirect targets.
        body = JSON.stringify({ provider: "google", callbackURL: callback.href, newUserCallbackURL: callback.href, errorCallbackURL: `${config.baseURL}/account`, disableRedirect: data.disableRedirect === true });
      } else {
        body = JSON.stringify(data);
      }
    } catch { return failure("Invalid request.", 400); }
  }
  try {
    const response = await getAuth().handler(new Request(request.url, { method: request.method, headers, ...(body === undefined ? {} : { body }) }));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch { return failure("Account service is temporarily unavailable. Please try again.", 503); }
}

export async function verifyEmail(request: Request): Promise<Response> {
  const url = new URL("/api/auth/verify-email-once", request.url);
  // Use the library HTTP pipeline so receipt verification shares its persisted limiter.
  return handleAuth(new Request(url, { method: "POST", headers: request.headers, body: await request.text() }));
}
