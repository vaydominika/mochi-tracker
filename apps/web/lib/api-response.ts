export function apiHeaders(request: Request): Headers {
  const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin" });
  const origin = request.headers.get("origin");
  const allowed = new Set(["mochi://app"]);
  if (process.env.NODE_ENV !== "production") {
    allowed.add("http://127.0.0.1:5173");
  }
  if (origin && allowed.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  }
  return headers;
}
