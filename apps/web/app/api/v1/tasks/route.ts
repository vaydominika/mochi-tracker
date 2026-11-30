import { taskCommandSchema } from "@mochi/api-contracts";
import { currentAccount, validMutationOrigin } from "../../../../lib/account";
import { executeTaskCommand, TaskProblem } from "../../../../lib/tasks";

const headers = { "Cache-Control": "no-store" };
export async function POST(request: Request): Promise<Response> {
  if (!validMutationOrigin(request)) { return Response.json({ message: "This request is not allowed.", code: "ORIGIN" }, { status: 403, headers }); }
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") { return Response.json({ message: "Send task details as JSON.", code: "JSON" }, { status: 415, headers }); }
  try {
    const account = await currentAccount(request.headers);
    if (!account) { return Response.json({ message: "Please sign in.", code: "SIGN_IN" }, { status: 401, headers }); }
    const reader = request.body?.getReader();
    if (!reader) { throw new TaskProblem(400, "INVALID", "Choose a task action."); }
    let text = "", size = 0;
    const decoder = new TextDecoder();
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) { break; }
        size += chunk.value.byteLength;
        if (size > 24576) { await reader.cancel(); throw new TaskProblem(413, "TOO_LARGE", "These task details are too long."); }
        text += decoder.decode(chunk.value, { stream: true });
      }
      text += decoder.decode();
    } finally { reader.releaseLock(); }
    let input: unknown;
    try { input = JSON.parse(text); } catch { throw new TaskProblem(400, "INVALID", "Send valid task details."); }
    const parsed = taskCommandSchema.safeParse(input);
    if (!parsed.success) { throw new TaskProblem(400, "INVALID", "Check the task fields, due date, time and timezone."); }
    return Response.json(await executeTaskCommand(account.id, parsed.data), { headers });
  } catch (error) {
    if (error instanceof TaskProblem) { return Response.json({ message: error.message, code: error.code }, { status: error.status, headers }); }
    return Response.json({ message: "Your tasks are unavailable. Please try again.", code: "UNAVAILABLE" }, { status: 503, headers });
  }
}
