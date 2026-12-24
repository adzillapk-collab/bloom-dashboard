import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, isNotNull, or } from "drizzle-orm";
import { db } from "@/db";
import { clients, comments, creatives, members, projects, versions, type Member, type Status } from "@/db/schema";
import { canSeeClient } from "./access";
import { isTeamRole } from "./format";
import { getCurrentMember } from "./session";

/**
 * Everything a direct client gets to see. Fields are picked one by one, so our briefs, notes,
 * drafts and names can't reach them by accident.
 */
export type ClientAdState = "waiting" | "changes" | "approved" | "live";
export type ClientAd = {
  id: number;
  title: string;
  state: ClientAdState;
  campaignId: number | null;
  /** Folder inside the campaign. */
  folder: string;
  /** The newest version we approved for them. Later ones stay hidden until we approve those too. */
  versionId: number;
  versionNumber: number;
  fileId: string;
  format: string;
};

export type Viewer = {
  me: Member;
  /** Our team looking at what the client sees: nothing can be clicked. */
  preview: boolean;
};

export async function requireViewer(): Promise<Viewer> {
  const me = await getCurrentMember();
  if (!me) redirect("/logout");
  if (me.role !== "client" && !isTeamRole(me.role)) redirect("/review");
  return { me, preview: me.role !== "client" };
}

/** The client's name, if this person may see their area. */
export async function clientFor({ me }: Viewer, clientId: number) {
  if (!clientId || !(await canSeeClient(me, clientId))) return null;
  const [c] = await db.select({ id: clients.id, name: clients.name }).from(clients).where(eq(clients.id, clientId));
  return c ?? null;
}

/** Whose area to show: a client's own, or the one our team picked to look at. */
export async function pickedClient(asked?: string) {
  const { me, preview } = await requireViewer();
  return preview ? Number(asked) || null : me.clientId;
}

/** Everything around the page: the client, their campaigns that have something to watch, and all their videos. */
export async function clientArea(clientId: number) {
  const viewer = await requireViewer();
  const client = await clientFor(viewer, clientId);
  if (!client) return null;
  const [ads, all] = await Promise.all([getClientAds(clientId), getClientCampaigns(clientId)]);
  return {
    viewer,
    client,
    ads,
    campaigns: all.filter((p) => ads.some((a) => a.campaignId === p.id)),
    /** The preview has to remember which client it's showing. */
    link: (path: string, query = "") => {
      const q = [viewer.preview && `c=${clientId}`, query].filter(Boolean).join("&");
      return q ? `${path}?${q}` : path;
    },
  };
}
export type ClientArea = NonNullable<Awaited<ReturnType<typeof clientArea>>>;

const stateOf = (s: Status): ClientAdState => (s === "client_review" ? "waiting" : s === "approved" || s === "live" ? s : "changes");

export const getClientAds = cache(async (clientId: number): Promise<ClientAd[]> => {
  const [rows, all] = await Promise.all([
    db
      .select({ id: creatives.id, title: creatives.title, status: creatives.status, campaignId: creatives.projectId, folder: creatives.folder, format: creatives.format })
      .from(creatives)
      .where(eq(creatives.clientId, clientId))
      .orderBy(asc(creatives.number), asc(creatives.variantLetter)),
    // Only versions we approved for them; the first per ad is the newest.
    db
      .select({ id: versions.id, creativeId: versions.creativeId, number: versions.number, fileId: versions.driveFileId })
      .from(versions)
      .innerJoin(creatives, eq(creatives.id, versions.creativeId))
      .where(and(eq(creatives.clientId, clientId), or(isNotNull(versions.sentToClientAt), eq(versions.status, "approved"))))
      .orderBy(desc(versions.number)),
  ]);
  const newest = new Map<number, (typeof all)[number]>();
  for (const v of all) if (!newest.has(v.creativeId)) newest.set(v.creativeId, v);
  return rows.flatMap(({ status, ...r }) => {
    const v = newest.get(r.id);
    return v ? [{ ...r, state: stateOf(status), versionId: v.id, versionNumber: v.number, fileId: v.fileId }] : [];
  });
});

export async function getClientCampaigns(clientId: number) {
  return db
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(and(eq(projects.clientId, clientId), eq(projects.archived, false)))
    .orderBy(desc(projects.createdAt));
}

export const getClientCampaign = cache(async (id: number) => {
  const [p] = await db.select({ id: projects.id, name: projects.name, clientId: projects.clientId }).from(projects).where(eq(projects.id, id));
  return p ?? null;
});

/** One ad with the notes the client wrote. Our own notes are never included. */
export const getClientAd = cache(async (id: number) => {
  const [c] = await db.select({ clientId: creatives.clientId }).from(creatives).where(eq(creatives.id, id));
  if (!c) return null;
  const ad = (await getClientAds(c.clientId)).find((a) => a.id === id);
  if (!ad) return null;
  const notes = await db
    .select({ id: comments.id, body: comments.body, resolved: comments.resolved, createdAt: comments.createdAt })
    .from(comments)
    .innerJoin(members, eq(members.id, comments.authorId))
    .where(and(eq(comments.creativeId, id), eq(members.role, "client")))
    .orderBy(asc(comments.createdAt));
  return { clientId: c.clientId, ad, notes };
});
