import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { electron } from "@better-auth/electron";
import { getDatabase } from "@mochi/db";
import { authConfiguration, googleProviderConfiguration } from "./auth-config";
import { sendAccountMail } from "./auth-mail";
import { singleUseEmailVerification } from "./auth-email-verification";

function createAuth() {
  const config = authConfiguration();
  const google = googleProviderConfiguration();
  return betterAuth({
    appName: "Mochi",
    secret: config.secret,
    baseURL: config.baseURL,
    trustedOrigins: config.trustedOrigins,
    database: prismaAdapter(getDatabase(), { provider: "postgresql", transaction: true }),
    logger: { disabled: true },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => { await sendAccountMail(user.email, "reset", token); },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: 3600,
      sendVerificationEmail: async ({ user, token }) => { await sendAccountMail(user.email, "verify", token, user.id); },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, freshAge: 60 * 15, cookieCache: { enabled: false } },
    user: {
      changeEmail: {
        enabled: true,
        sendChangeEmailConfirmation: async ({ user, token }) => { await sendAccountMail(user.email, "verify", token, user.id); },
      },
    },
    socialProviders: google ? { google } : {},
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    onAPIError: { errorURL: `${config.baseURL}/account` },
    plugins: [
      electron({ clientID: "mochi-desktop", cookiePrefix: "mochi" }),
      singleUseEmailVerification(async (token, headers): Promise<Response> => getAuth().api.verifyEmail({ query: { token }, headers, asResponse: true })),
    ],
    advanced: {
      cookiePrefix: "mochi",
      useSecureCookies: !config.local,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", path: "/" },
      // Until a trusted reverse proxy is configured, never trust client IP headers.
      // The route replaces this private header with a shared, conservative bucket.
      ipAddress: { ipAddressHeaders: ["x-mochi-auth-ip"] },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 10 },
        "/sign-in/social": { window: 60, max: 10 },
        "/request-password-reset": { window: 60, max: 5 },
        "/send-verification-email": { window: 60, max: 5 },
        "/change-email": { window: 60, max: 5 },
        "/verify-email-once": { window: 60, max: 20 },
      },
    },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  auth ??= createAuth();
  return auth;
}
