import "server-only";
import { cache } from "react";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { clients, creatives, members, type Member } from "@/db/schema";
import { can, isTeamRole } from "./format";
import { getCurrentMember, requireMember } from "./session";

/**
 * Which clients someone may see. null = all of them (our team).
 * A partner sees the clients they brought us, a direct client only themselves.
 */
export const visibleClientIds = cache(async (me: Member): Promise<number[] | null> => {
  if (isTeamRole(me.role)) return null;
  if (me.role === "client") {
    // Handed to a partner or archived: their own sign-in stops showing anything.
    const own = await db.select({ id: clients.id }).from(clients).where(and(eq(clients.id, me.clientId ?? -1), isNull(clients.partnerId), eq(clients.archived, false)));
    return own.map((r) => r.id);
  }
  const rows = await db.select({ id: clients.id }).from(clients).where(eq(clients.partnerId, me.id));
  return rows.map((r) => r.id);
});

export async function canSeeClient(me: Member, clientId: number) {
  const ids = await visibleClientIds(me);
  return ids === null || ids.includes(clientId);
}

/** The creative's client, if this person may see it. */
export async function creativeClientFor(me: Member, creativeId: number) {
  const [c] = await db.select({ clientId: creatives.clientId }).from(creatives).where(eq(creatives.id, creativeId));
  if (!c || !(await canSeeClient(me, c.clientId))) return null;
  return c.clientId;
}

/** Team-only pages and actions. Partners are sent to their reviews. */
export async function requireTeam(): Promise<Member> {
  const me = await requireMember();
  if (!isTeamRole(me.role)) redirect("/review");
  return me;
}

/** For page titles: whether the signed-in person may see this client (false when signed out). */
export async function currentCanSee(clientId: number | undefined) {
  if (!clientId) return false;
  const me = await getCurrentMember();
  return !!me && (await canSeeClient(me, clientId));
}

/** Who gives the approval: the client's partner, or for our direct clients (no active partner) the creative director or an admin. */
export async function isReviewerFor(me: Member, clientId: number) {
  if (me.role === "reviewer") return canSeeClient(me, clientId);
  if (!can.review(me)) return false;
  const [partner] = await db
    .select({ id: members.id })
    .from(clients)
    .innerJoin(members, and(eq(members.id, clients.partnerId), eq(members.active, true)))
    .where(eq(clients.id, clientId));
  return !partner;
}

/** Whether this client approves their own ads in Bloom: direct, and someone there can sign in. */
export async function clientSignsOff(clientId: number) {
  const [m] = await db
    .select({ id: members.id })
    .from(members)
    .innerJoin(clients, eq(clients.id, members.clientId))
    .where(and(eq(members.clientId, clientId), eq(members.role, "client"), eq(members.active, true), isNotNull(members.email), isNull(clients.partnerId)));
  return !!m;
}

/** Matches the person one of whose Google emails is this one (lower case). */
export const hasEmail = (email: string) => sql`${email} = any(string_to_array(${members.email}, ','))`;
