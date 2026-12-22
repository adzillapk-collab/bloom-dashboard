import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { members, toMember, type Member, type MemberRecord } from "@/db/schema";
import { AUTH_COOKIE, SESSION_DAYS, createSessionToken, readSession, scopeOf } from "./auth";

/**
 * The person using the app. The signed cookie fixes who they are; raising their session version
 * (new email) or deactivating them ends it everywhere.
 */
export const getCurrentMember = cache(async (): Promise<Member | null> => {
  const session = await readSession((await cookies()).get(AUTH_COOKIE)?.value);
  if (!session) return null;
  const [m] = await db.select().from(members).where(eq(members.id, session.memberId));
  if (!m || !m.active || m.sessionVersion !== session.version || scopeOf(m.role) !== session.scope) return null;
  return toMember(m);
});

/** Our team or a partner. Clients are turned away here, so every page and action refuses them unless it lives in /client. */
export async function requireMember(): Promise<Member> {
  const m = await getCurrentMember();
  if (!m) redirect("/logout");
  if (m.role === "client") redirect("/client");
  return m;
}

/** Signs this browser in as someone. Only callable where cookies can be set (actions, route handlers). */
export async function startSession(m: Pick<MemberRecord, "id" | "role" | "sessionVersion">) {
  (await cookies()).set(AUTH_COOKIE, await createSessionToken({ memberId: m.id, scope: scopeOf(m.role), version: m.sessionVersion }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_DAYS * 86400,
    path: "/",
  });
}
