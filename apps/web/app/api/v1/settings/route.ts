import { getDatabase } from "@mochi/db";
import { preferencesSchema, settingsResponseSchema } from "@mochi/api-contracts";
import { currentAccount, validMutationOrigin } from "../../../../lib/account";

const headers = { "Cache-Control": "no-store" };
const selection = { timezone: true, weekStart: true, dateFormat: true, showMascot: true, appearance: true, showLevel: true, onboardingCompletedAt: true } as const;

export async function GET(request: Request): Promise<Response> {
  try {
    const account = await currentAccount(request.headers);
    if (!account) { return Response.json({ message: "Please sign in." }, { status: 401, headers }); }
    const settings = await getDatabase().userSettings.findUnique({ where: { userId: account.id }, select: selection });
    return Response.json(settingsResponseSchema.parse({ settings: settings ? { ...settings, onboardingCompletedAt: settings.onboardingCompletedAt.toISOString() } : null }), { headers });
  } catch { return Response.json({ message: "Your preferences are unavailable. Please try again." }, { status: 503, headers }); }
}

export async function PUT(request: Request): Promise<Response> {
  if (!validMutationOrigin(request)) { return Response.json({ message: "This request is not allowed." }, { status: 403, headers }); }
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return Response.json({ message: "Send preferences as JSON." }, { status: 415, headers });
  }
  try {
    const account = await currentAccount(request.headers);
    if (!account) { return Response.json({ message: "Please sign in." }, { status: 401, headers }); }
    // Bound streamed bodies as well as requests with a declared Content-Length.
    const reader = request.body?.getReader();
    if (!reader) { return Response.json({ message: "Choose your preferences." }, { status: 400, headers }); }
    let body = "", size = 0;
    const decoder = new TextDecoder();
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) { break; }
        size += chunk.value.byteLength;
        if (size > 2048) { await reader.cancel(); return Response.json({ message: "This request is too large." }, { status: 413, headers }); }
        body += decoder.decode(chunk.value, { stream: true });
      }
      body += decoder.decode();
    } finally { reader.releaseLock(); }
    let input: unknown;
    try { input = JSON.parse(body); } catch { return Response.json({ message: "Send valid JSON." }, { status: 400, headers }); }
    const parsed = preferencesSchema.safeParse(input);
    if (!parsed.success) { return Response.json({ message: "Choose a valid timezone, week start, date format and look." }, { status: 400, headers }); }
    // The look fields are optional: an omitted one keeps its saved value (or the default on first save).
    const { showMascot, appearance, showLevel, ...dates } = parsed.data;
    const data = { ...dates, ...(showMascot === undefined ? {} : { showMascot }), ...(appearance === undefined ? {} : { appearance }), ...(showLevel === undefined ? {} : { showLevel }) };
    // Upsert only the authenticated owner. Repeated saves keep the original setup date.
    const settings = await getDatabase().userSettings.upsert({
      where: { userId: account.id }, create: { userId: account.id, ...data }, update: data, select: selection,
    });
    return Response.json(settingsResponseSchema.parse({ settings: { ...settings, onboardingCompletedAt: settings.onboardingCompletedAt.toISOString() } }), { headers });
  } catch { return Response.json({ message: "Your preferences could not be saved. Please try again." }, { status: 503, headers }); }
}
