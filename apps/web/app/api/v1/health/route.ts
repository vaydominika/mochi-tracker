import type { HealthResponse } from "@mochi/api-contracts";
import { apiHeaders } from "../../../../lib/api-response";

export function GET(request: Request): Response {
  const body: HealthResponse = { service: "mochi", status: "ok", apiVersion: "v1" };
  return Response.json(body, { headers: apiHeaders(request) });
}

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: apiHeaders(request) });
}
