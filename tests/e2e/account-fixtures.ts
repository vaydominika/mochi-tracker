import { randomUUID } from "node:crypto";
import { request, expect, type APIRequestContext } from "@playwright/test";
import pg from "pg";
import { accountTestEnvironment } from "../../scripts/testing.mjs";

export const baseURL = "http://127.0.0.1:3300";
export const fixturePassword = "mochi-test-only-long-passphrase";
export function fixtureEmail() { return `core02-${randomUUID()}@mochi.test`; }

export async function testDatabase() {
  const client = new pg.Client({ connectionString: accountTestEnvironment().DATABASE_URL });
  await client.connect();
  return client;
}

export async function accountRequest(origin = baseURL) {
  return request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
}

export async function emailLink(email: string, subject: string) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const response = await fetch(`http://127.0.0.1:8025/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const data = await response.json() as { messages: Array<{ ID: string; Subject: string }> };
    const found = data.messages?.find((message) => message.Subject === subject);
    if (found) {
      const messageResponse = await fetch(`http://127.0.0.1:8025/api/v1/message/${found.ID}`);
      const message = await messageResponse.json() as { Text: string };
      const link = message.Text.match(/https?:\/\/[^\s]+/u)?.[0];
      if (!link) { throw new Error("Fixture email did not contain an account link."); }
      return new URL(link);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Fixture email did not arrive in the local inbox.");
}

export async function signUp(context: APIRequestContext, email: string, name = "Mochi Tester") {
  const response = await context.post("/api/auth/sign-up/email", { data: { name, email, password: fixturePassword } });
  expect(response.status(), "Fixture registration should succeed").toBe(200);
}

export async function verify(context: APIRequestContext, email: string) {
  const link = await emailLink(email, "Verify your Mochi email");
  const token = new URLSearchParams(link.hash.slice(1)).get("token");
  const response = await context.post("/api/v1/account/verify-email", { data: { token } });
  expect(response.status(), "Fixture email verification should succeed").toBe(200);
  return token;
}

export async function verifiedAccount(origin = baseURL) {
  const context = await accountRequest(origin);
  const email = fixtureEmail();
  await signUp(context, email);
  await verify(context, email);
  const response = await context.post("/api/auth/sign-in/email", { data: { email, password: fixturePassword } });
  expect(response.status()).toBe(200);
  const profile = await (await context.get("/api/v1/account")).json() as { user: { id: string; name: string; email: string } };
  return { context, email, id: profile.user.id };
}
