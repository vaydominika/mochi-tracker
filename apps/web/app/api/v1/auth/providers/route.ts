import { authConfiguration, googleProviderConfiguration } from "../../../../../lib/auth-config";

export const runtime = "nodejs";

export function GET(): Response {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json({ google: !!googleProviderConfiguration(), authOrigin: authConfiguration().baseURL }, { headers });
  } catch {
    return Response.json({ message: "Sign-in service is unavailable." }, { status: 503, headers });
  }
}
