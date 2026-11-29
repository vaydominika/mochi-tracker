import { getDatabase } from "@mochi/db";
import { apiHeaders } from "../../../../lib/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    await getDatabase().$queryRaw`SELECT 1`;
    return Response.json({ status: "ready" }, { headers: apiHeaders(request) });
  } catch {
    // Do not return connection strings, credentials or database exceptions.
    return Response.json({ status: "unavailable" }, { status: 503, headers: apiHeaders(request) });
  }
}
