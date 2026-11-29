import "server-only";
import { getAuth } from "./auth";
import { authConfiguration } from "./auth-config";

export async function currentAccount(headers: Headers) {
  if (!headers.get("cookie")) { return null; }
  const session = await getAuth().api.getSession({ headers });
  if (!session?.user.emailVerified) { return null; }
  return { id: session.user.id, name: session.user.name, email: session.user.email, emailVerified: session.user.emailVerified };
}

export function validMutationOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && authConfiguration().trustedOrigins.includes(origin);
}
