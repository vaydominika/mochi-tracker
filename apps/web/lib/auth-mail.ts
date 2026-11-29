import "server-only";
import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import { getDatabase } from "@mochi/db";
import { authConfiguration } from "./auth-config";

export function emailTokenDigest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function sendAccountMail(to: string, kind: "verify" | "reset", token: string, userId?: string): Promise<void> {
  const config = authConfiguration();
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  const port = Number(process.env.SMTP_PORT || "587");
  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Account email transport is not configured.");
  }
  const localMail = config.local && ["127.0.0.1", "localhost", "[::1]"].includes(host);
  const transport = nodemailer.createTransport({
    host, port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    requireTLS: !localMail,
    connectionTimeout: 5000,
    socketTimeout: 10000,
    ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || "" } } : {}),
  });
  const link = new URL("/account", config.baseURL);
  // Fragments never reach HTTP access logs. The form posts the token in a body.
  link.hash = new URLSearchParams({ action: kind, token }).toString();
  if (kind === "verify") {
    if (!userId) { throw new Error("Verification requires an owning account."); }
    await getDatabase().authEmailLink.upsert({
      where: { digest: emailTokenDigest(token) },
      create: { digest: emailTokenDigest(token), userId, expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
      update: {},
    });
  }
  try {
    await transport.sendMail({
      from, to,
      subject: kind === "verify" ? "Verify your Mochi email" : "Reset your Mochi password",
      text: `${kind === "verify" ? "Confirm your email address or approve your email change" : "Choose a new password"}:\n\n${link.href}\n\nThis link expires in one hour. If you did not request this, you can ignore this email.`,
    });
  } finally {
    transport.close();
  }
}
