export const DESKTOP_AUTH_SCHEME = "com.mochitracker.app";

export function googleProviderConfiguration(environment: Record<string, string | undefined> = process.env) {
  const clientId = environment.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = environment.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) { return undefined; }
  return { clientId, clientSecret, accessType: "online" as const, includeGrantedScopes: false, disableIdTokenSignIn: true, prompt: "select_account" as const };
}

export function authConfiguration() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("A strong BETTER_AUTH_SECRET must be configured.");
  }
  const url = new URL(process.env.BETTER_AUTH_URL || "http://127.0.0.1:3000");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("BETTER_AUTH_URL must be an HTTPS origin, or loopback HTTP for local development.");
  }
  const origins = new Set([url.origin, `${DESKTOP_AUTH_SCHEME}:/`]);
  if (local) {
    origins.add(`http://localhost:${url.port || "80"}`);
    origins.add(`http://127.0.0.1:${url.port || "80"}`);
  }
  for (const raw of (process.env.AUTH_TRUSTED_ORIGINS || "").split(",").filter(Boolean)) {
    const origin = new URL(raw.trim());
    if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash || !["http:", "https:"].includes(origin.protocol)) {
      throw new Error("AUTH_TRUSTED_ORIGINS must contain exact web origins.");
    }
    if (!local && origin.protocol !== "https:") { throw new Error("Production trusted origins require HTTPS."); }
    origins.add(origin.origin);
  }
  return { secret, baseURL: url.origin, local, trustedOrigins: [...origins] };
}
