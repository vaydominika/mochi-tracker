import { getDatabase } from "@mochi/db";
import { currentAccount, validMutationOrigin } from "../../../../lib/account";
import { profileUpdateSchema } from "@mochi/api-contracts";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  try {
    const account = await currentAccount(request.headers);
    return account ? Response.json({ user: account }, { headers }) : Response.json({ message: "Please sign in." }, { status: 401, headers });
  } catch { return Response.json({ message: "Account service is unavailable." }, { status: 503, headers }); }
}

export async function PATCH(request: Request): Promise<Response> {
  if (!validMutationOrigin(request)) { return Response.json({ message: "This request is not allowed." }, { status: 403, headers }); }
  try {
    const account = await currentAccount(request.headers);
    if (!account) { return Response.json({ message: "Please sign in." }, { status: 401, headers }); }
    const parsed = profileUpdateSchema.safeParse(await request.json());
    if (!parsed.success) { return Response.json({ message: "Enter a name between 1 and 80 characters." }, { status: 400, headers }); }
    // The authenticated owner determines the target; no client ID is accepted.
    const updated = await getDatabase().user.update({
      where: { id: account.id }, data: parsed.data,
      select: { id: true, name: true, email: true, emailVerified: true },
    });
    return Response.json({ user: updated }, { headers });
  } catch { return Response.json({ message: "Your profile could not be saved." }, { status: 400, headers }); }
}
