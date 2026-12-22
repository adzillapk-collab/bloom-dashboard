import { cookies } from "next/headers";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { members } from "@/db/schema";
import { LOGIN_NOTE_COOKIE, checkAdminLink } from "@/lib/auth";
import { startSession } from "@/lib/session";

/** The link from `npm run admin:login`: for the very first sign-in, or when Google login is broken. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
  const ok = await checkAdminLink((await params).token);
  const [admin] = ok
    ? await db.select().from(members).where(and(eq(members.role, "admin"), eq(members.active, true))).orderBy(asc(members.id)).limit(1)
    : [];
  if (!admin) {
    (await cookies()).set(LOGIN_NOTE_COOKIE, "That emergency link has expired. Run npm run admin:login for a new one.", {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60,
      path: "/login",
    });
    return new Response(null, { status: 303, headers: { ...headers, Location: "/login" } });
  }
  await startSession(admin);
  return new Response(null, { status: 303, headers: { ...headers, Location: "/settings" } });
}
