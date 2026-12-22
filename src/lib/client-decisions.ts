import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { activity, comments, creatives, versions } from "@/db/schema";
import type { ActionState } from "@/app/actions";
import { canSeeClient } from "./access";
import { getClientAd, type Viewer } from "./client-area";

/** What a client can do with a video. Every check is here, whichever button it came from. */
const MOVED = { error: "This video has changed since you opened it. Reload the page to see the latest." };

/** The signed-in client and one of their videos, on the version they were looking at. */
async function open({ me, preview }: Viewer, creativeId: number, versionId: number) {
  if (preview) return { error: "This is a preview. Only the client can do this here." };
  const found = await getClientAd(creativeId);
  if (!found || !(await canSeeClient(me, found.clientId))) return { error: "That video isn't available any more." };
  if (found.ad.versionId !== versionId) return MOVED;
  return { me, ad: found.ad };
}

/** Moves the ad on only if it's still waiting for the client, so two clicks can't count twice. */
async function decide(creativeId: number, to: "approved" | "revisions") {
  const now = new Date();
  const [moved] = await db
    .update(creatives)
    .set({ status: to, updatedAt: now, ...(to === "approved" ? { approvedAt: now } : {}) })
    .where(and(eq(creatives.id, creativeId), eq(creatives.status, "client_review")))
    .returning({ id: creatives.id });
  return !!moved;
}

export async function approveAs(viewer: Viewer, creativeId: number, versionId: number): Promise<ActionState> {
  const o = await open(viewer, creativeId, versionId);
  if ("error" in o) return o;
  if (!(await decide(creativeId, "approved"))) return MOVED;
  await db.update(versions).set({ status: "approved" }).where(eq(versions.id, versionId));
  await db.insert(activity).values({ creativeId, actorId: o.me.id, message: `approved V${o.ad.versionNumber}` });
  return { ok: true };
}

/** What the client wants changed. The first note sends the video back to our editor; more can follow. */
export async function noteAs(viewer: Viewer, creativeId: number, versionId: number, text: string): Promise<ActionState> {
  const body = String(text ?? "").trim();
  if (!body) return { error: "Write what you'd like changed first." };
  if (body.length > 5000) return { error: "That's too long. Please keep it under 5,000 characters." };
  const o = await open(viewer, creativeId, versionId);
  if ("error" in o) return o;
  if (o.ad.state !== "waiting" && o.ad.state !== "changes") return { error: "You've already approved this one. Message us if something needs to change." };
  await db.insert(comments).values({ creativeId, versionId, authorId: o.me.id, body });
  if (o.ad.state === "waiting" && (await decide(creativeId, "revisions"))) {
    await db.update(versions).set({ status: "changes_requested" }).where(eq(versions.id, versionId));
    await db.insert(activity).values({ creativeId, actorId: o.me.id, message: `requested changes on V${o.ad.versionNumber}` });
  }
  return { ok: true };
}
