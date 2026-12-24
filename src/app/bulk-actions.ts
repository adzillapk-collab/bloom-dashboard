"use server";

import { revalidatePath } from "next/cache";
import { asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { creatives, versions, type Status } from "@/db/schema";
import { requireMember } from "@/lib/session";
import { visibleClientIds } from "@/lib/access";
import { handOverFamilies } from "@/lib/families";
import { can } from "@/lib/format";
import { requireViewer } from "@/lib/client-area";
import { approveAs, noteAs } from "@/lib/client-decisions";
import { addComment, approveCreative, setStatus, type ActionState } from "./actions";

/**
 * The same actions as the buttons on one ad, for many at once. Each ad goes through the single action's own
 * checks, so nothing can be done here that couldn't be done one by one. What can't be done is skipped and said.
 */
export type BulkResult = { error?: string; done: number; skipped: { why: string; n: number }[] };
export type BulkAction = { do: "approve" } | { do: "changes"; note: string } | { do: "status"; status: Status } | { do: "delete" };

const MOST = 300;
const refuse = (error: string): BulkResult => ({ error, done: 0, skipped: [] });

/** Ten at a time: quick, without flooding the database. */
async function each<T>(list: T[], act: (item: T) => Promise<ActionState>): Promise<BulkResult> {
  const why = new Map<string, number>();
  let done = 0;
  for (let i = 0; i < list.length; i += 10) {
    const results = await Promise.all(list.slice(i, i + 10).map((x) => act(x).catch(() => ({ error: "Something went wrong with this one. Try it again." }) as ActionState)));
    for (const r of results) {
      if (r?.error) why.set(r.error, (why.get(r.error) ?? 0) + 1);
      else done++;
    }
  }
  return { done, skipped: [...why].map(([text, n]) => ({ why: text, n })) };
}

const asIds = (list: unknown) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];

/** Our team and partners. */
export async function bulkAds(list: number[], action: BulkAction): Promise<BulkResult> {
  const me = await requireMember();
  const ids = asIds(list);
  if (ids.length === 0) return refuse("Select at least one ad.");
  if (ids.length > MOST) return refuse(`That's ${ids.length} ads. Do up to ${MOST} at a time.`);

  if (action.do === "delete") return deleteAds(ids);
  if (action.do === "status") return each(ids, (id) => setStatus(id, action.status));
  if (!can.review(me)) return refuse("Only the partner, the creative director or an admin can do that.");
  // Only what's in review. An ad waiting for a client isn't approved for them by accident.
  if (action.do === "approve") return each(ids, (id) => approveCreative(id));

  const note = String(action.note ?? "").trim();
  if (!note) return refuse("Write what should change first.");
  if (note.length > 5000) return refuse("That note is too long. Keep it under 5,000 characters.");
  const clientIds = await visibleClientIds(me);
  const rows = await db.select({ id: creatives.id, clientId: creatives.clientId, status: creatives.status }).from(creatives).where(inArray(creatives.id, ids));
  const newest = new Map(
    (await db.select({ id: versions.id, creativeId: versions.creativeId }).from(versions).where(inArray(versions.creativeId, ids)).orderBy(asc(versions.number))).map((v) => [v.creativeId, v.id]),
  );
  return each(ids, async (id) => {
    const ad = rows.find((r) => r.id === id);
    if (!ad || (clientIds && !clientIds.includes(ad.clientId))) return { error: "That ad isn't one of yours." };
    if (ad.status !== "review") return { error: "It isn't in review." };
    const res = await addComment(id, newest.get(id) ?? null, note);
    // The note of whoever approves the ad sends it back by itself. An admin on a partner's client does it here.
    return res?.error || res?.notice ? res : setStatus(id, "revisions");
  });
}

/** Deletes ads with their versions and notes. Only our team. The videos stay in Drive. */
async function deleteAds(ids: number[]): Promise<BulkResult> {
  const me = await requireMember();
  if (!can.create(me)) return refuse("Only the team can delete ads.");
  await handOverFamilies(ids);
  const gone = await db.delete(creatives).where(inArray(creatives.id, ids)).returning({ id: creatives.id });
  revalidatePath("/", "layout");
  const missing = ids.length - gone.length;
  return { done: gone.length, skipped: missing ? [{ why: "Already deleted.", n: missing }] : [] };
}

/** A direct client, on the versions they were looking at. */
export async function bulkClientVideos(list: { id: number; versionId: number }[], action: { do: "approve" } | { do: "changes"; note: string }): Promise<BulkResult> {
  const viewer = await requireViewer();
  const picked = [...new Map((Array.isArray(list) ? list : []).map((x) => [Number(x?.id), Number(x?.versionId)] as const)).entries()].filter(([id, v]) => id > 0 && v > 0);
  if (picked.length === 0) return refuse("Select at least one video.");
  if (picked.length > MOST) return refuse(`That's ${picked.length} videos. Do up to ${MOST} at a time.`);
  const res = await each(picked, ([id, versionId]) => (action.do === "approve" ? approveAs(viewer, id, versionId) : noteAs(viewer, id, versionId, action.note)));
  revalidatePath("/", "layout");
  return res;
}
