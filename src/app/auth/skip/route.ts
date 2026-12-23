import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { members } from "@/db/schema";
import { HOME, scopeOf, skipLogin } from "@/lib/auth";
import { startSession } from "@/lib/session";

/**
 * While we're still building: opens the tool as the admin, no sign-in. Off unless SKIP_LOGIN=1, and never on the live site.
 * On the sample data only, ?as=partner, client, buyer or editor opens what they see, also with sign-in on.
 */
export async function GET(request: Request) {
  const as = new URL(request.url).searchParams.get("as");
  if (as) {
    const role = ({ partner: "reviewer", client: "client", buyer: "media_buyer", editor: "editor" } as const)[as] ?? null;
    const sample = process.env.NODE_ENV === "development" && !process.env.DATABASE_URL && !!process.env.PGLITE_DIR?.endsWith(".pglite-sample");
    if (!role || !sample) return new Response("Not found", { status: 404 });
    const [m] = await db.select().from(members).where(and(eq(members.role, role), eq(members.active, true))).orderBy(asc(members.id)).limit(1);
    if (!m) return new Response(`There's no ${as} in the sample data.`, { status: 404 });
    await startSession(m);
    return new Response(null, { status: 303, headers: { Location: HOME[scopeOf(m.role)], "Cache-Control": "no-store" } });
  }
  if (!skipLogin()) return new Response("Not found", { status: 404 });
  const [admin] = await db.select().from(members).where(and(eq(members.isAdmin, true), eq(members.active, true))).orderBy(asc(members.id)).limit(1);
  if (!admin) return new Response("There's no active admin to open the tool as.", { status: 500 });
  await startSession(admin);
  return new Response(null, { status: 303, headers: { Location: "/", "Cache-Control": "no-store" } });
}
