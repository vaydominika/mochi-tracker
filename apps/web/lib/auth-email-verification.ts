import "server-only";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { getDatabase } from "@mochi/db";
import { emailVerificationSchema } from "@mochi/api-contracts";
import { emailTokenDigest } from "./auth-mail";

export function singleUseEmailVerification(verify: (token: string, headers: Headers) => Promise<Response>) {
  return {
    id: "mochi-single-use-email",
    endpoints: {
      verifyEmailOnce: createAuthEndpoint("/verify-email-once", {
        method: "POST", body: emailVerificationSchema, requireHeaders: true,
      }, async (context) => {
        const claimed = await getDatabase().authEmailLink.updateMany({
          where: { digest: emailTokenDigest(context.body.token), usedAt: null, expiresAt: { gt: new Date() } },
          data: { usedAt: new Date() },
        });
        if (claimed.count !== 1) { throw new APIError("BAD_REQUEST", { message: "This verification link is invalid, expired or already used." }); }
        const result = await verify(context.body.token, context.headers);
        if (!result.ok) { throw new APIError("BAD_REQUEST", { message: "This verification link is invalid or expired." }); }
        return context.json({ ok: true });
      }),
    },
  } satisfies BetterAuthPlugin;
}
