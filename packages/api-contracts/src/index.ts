import { z } from "zod";

export const healthResponseSchema = z.object({
  service: z.literal("mochi"),
  status: z.literal("ok"),
  apiVersion: z.literal("v1"),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export type { DesktopRuntime, DesktopBridge } from "./desktop";

export async function checkServer(apiBaseUrl: string, signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${apiBaseUrl}/api/v1/health`, {
    cache: "no-store",
    signal: signal ?? AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error("The server is unavailable.");
  }
  return healthResponseSchema.parse(await response.json());
}
