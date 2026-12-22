import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { members } from "@/db/schema";
import { skipLogin } from "@/lib/auth";
import { startSession } from "@/lib/session";

/** While we're still building: opens the tool as the admin, no sign-in. Off unless SKIP_LOGIN=1, and never on the live site. */
export async function GET() {
  if (!skipLogin()) return new Response("Not found", { status: 404 });
  const [admin] = await db.select().from(members).where(and(eq(members.role, "admin"), eq(members.active, true))).orderBy(asc(members.id)).limit(1);
  if (!admin) return new Response("There's no active admin to open the tool as.", { status: 500 });
  await startSession(admin);
  return new Response(null, { status: 303, headers: { Location: "/", "Cache-Control": "no-store" } });
}
