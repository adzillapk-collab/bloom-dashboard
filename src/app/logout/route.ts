import { cookies } from "next/headers";
import { AUTH_COOKIE } from "@/lib/auth";

/** Clears a session that ended (changed email, removed person) and goes back to sign in. */
export async function GET() {
  (await cookies()).delete(AUTH_COOKIE);
  // Relative, so it stays on whichever address the person is using.
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}
