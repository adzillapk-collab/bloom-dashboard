"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activity,
  clients,
  comments,
  creatives,
  members,
  namingOptions,
  projects,
  roleEnum,
  signupRequests,
  statusEnum,
  versions,
  type NamingKind,
  type Role,
  type Status,
} from "@/db/schema";
import { AUTH_COOKIE } from "@/lib/auth";
import { requireMember, startSession } from "@/lib/session";
import { clientSignsOff, creativeClientFor, hasEmail, isReviewerFor, requireTeam, visibleClientIds } from "@/lib/access";
import { can, isTeamRole, statusLabel, statusesFor } from "@/lib/format";
import { parseDriveFileId, isDriveFolderUrl, parseDriveFolderId, driveFolderUrl, driveViewUrl } from "@/lib/drive";
import { readFolderInfo, readDriveSource, readDriveText, formatFor, titleFromFileName, type DriveSource, type DriveVideo } from "@/lib/drive-api";
import { detailsFor, parseDetails, pickOption, type VideoDetails } from "@/lib/details";
import { creativeCode, nextVariantLetter } from "@/lib/naming";
import type { MatchAd } from "@/lib/match";
import { folderIn, folderParts, shouldRefile } from "@/lib/folders";
import { getClients, getProjects, getSignups, searchCreatives } from "@/lib/queries";

/** `notice` is a follow-up the UI should tell the user about (e.g. "Sent back to Abdul"). */
export type ActionState = { error?: string; ok?: boolean; notice?: string } | undefined;

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const num = (fd: FormData, key: string) => {
  const n = Number(fd.get(key));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

function refresh() {
  revalidatePath("/", "layout");
}

async function log(creativeId: number, actorId: number, message: string) {
  await db.insert(activity).values({ creativeId, actorId, message });
}

/** Runs the same small update for many ads, ten at a time: quick, without flooding the database. */
async function inTens<T>(list: T[], each: (item: T) => Promise<unknown>) {
  for (let i = 0; i < list.length; i += 10) await Promise.all(list.slice(i, i + 10).map(each));
}

async function touch(creativeId: number, data: Partial<typeof creatives.$inferInsert> = {}) {
  await db
    .update(creatives)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(creatives.id, creativeId));
}

async function latestVersion(creativeId: number) {
  const [v] = await db
    .select()
    .from(versions)
    .where(eq(versions.creativeId, creativeId))
    .orderBy(desc(versions.number))
    .limit(1);
  return v ?? null;
}

// ---------------------------------------------------------------- auth

export async function logout() {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE);
  redirect("/login");
}

// ---------------------------------------------------------------- creatives

export async function createCreative(_: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireMember();
  if (!can.create(me)) return { error: "Ads are made and added by the team. Start a campaign instead." };
  const clientId = num(fd, "clientId");
  const title = str(fd, "title");
  if (!clientId) return { error: "Pick a client." };
  if (!title) return { error: "Give the creative a short title." };
  const projectId = await projectFor(clientId, num(fd, "projectId"));

  // Atomic counter: one statement, no race between two people creating at once.
  const [counter] = await db
    .update(clients)
    .set({ nextNumber: sql`${clients.nextNumber} + 1` })
    .where(eq(clients.id, clientId))
    .returning({ next: clients.nextNumber });
  if (!counter) return { error: "Client not found." };

  const [c] = await db
    .insert(creatives)
    .values({
      clientId,
      number: counter.next - 1,
      title,
      service: str(fd, "service"),
      format: str(fd, "format"),
      angle: str(fd, "angle"),
      hook: str(fd, "hook"),
      brief: str(fd, "brief"),
      sourceFootage: str(fd, "sourceFootage"),
      assigneeId: num(fd, "assigneeId"),
      dueDate: str(fd, "dueDate") || null,
      projectId,
      createdById: me.id,
    })
    .returning();
  await log(c.id, me.id, "created this creative");
  refresh();
  redirect(`/creatives/${c.id}`);
}

export async function updateCreative(creativeId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireTeam();
  const title = str(fd, "title");
  if (!title) return { error: "Title can't be empty." };
  await touch(creativeId, {
    title,
    service: str(fd, "service"),
    format: str(fd, "format"),
    angle: str(fd, "angle"),
    hook: str(fd, "hook"),
    brief: str(fd, "brief"),
    sourceFootage: str(fd, "sourceFootage"),
    variantNote: str(fd, "variantNote"),
    assigneeId: num(fd, "assigneeId"),
    dueDate: str(fd, "dueDate") || null,
  });
  await log(creativeId, me.id, "updated the brief");
  refresh();
  return { ok: true };
}

/** Move an ad to another stage from a status menu. Keeps the latest version's state in step. */
export async function setStatus(creativeId: number, status: Status): Promise<ActionState> {
  const me = await requireMember();
  if (!statusEnum.enumValues.includes(status)) return { error: "Unknown status." };
  if (!statusesFor(me).includes(status)) return { error: `Your role can't move ads to ${statusLabel(status)}.` };
  if (!(await creativeClientFor(me, creativeId))) return { error: "That ad isn't one of yours." };
  const [cur] = await db.select({ status: creatives.status }).from(creatives).where(eq(creatives.id, creativeId));
  // The same approval as the button, so it shows up under Feedback too.
  if (status === "approved" && (cur?.status === "review" || !isTeamRole(me.role))) return approveCreative(creativeId);
  if (!isTeamRole(me.role) && cur?.status !== "review") return { error: "This ad isn't waiting for your review." };
  if (cur?.status === "client_review") {
    // The client has the last word here; only an admin can say it for them.
    if (status === "approved") return approveForClient(creativeId);
    if (status === "live") return { error: "The client hasn't approved this one yet." };
  }
  if (status === "client_review") return { error: "Approve the ad and it goes to the client by itself." };
  if (status === "live" && cur?.status !== "approved" && !can.manage(me)) return { error: "Only approved ads can go live." };
  const now = new Date();
  const v = await latestVersion(creativeId);
  if ((status === "review" || status === "approved" || status === "live") && !v) {
    return { error: "This ad has no video yet. Upload a version first." };
  }
  if (v) {
    const versionStatus =
      status === "review" ? "in_review" : status === "approved" || status === "live" ? "approved" : status === "revisions" ? "changes_requested" : null;
    if (versionStatus) await db.update(versions).set({ status: versionStatus }).where(eq(versions.id, v.id));
  }
  await touch(creativeId, {
    status,
    ...(status === "review" ? { submittedAt: now } : {}),
    ...(status === "approved" ? { approvedAt: now } : {}),
    ...(status === "live" ? { launchedAt: now } : {}),
  });
  await log(creativeId, me.id, `moved to ${statusLabel(status)}`);
  refresh();
  return { ok: true };
}

export async function assignCreative(creativeId: number, assigneeId: number | null) {
  const me = await requireTeam();
  await touch(creativeId, { assigneeId });
  const [m] = assigneeId ? await db.select().from(members).where(eq(members.id, assigneeId)) : [];
  await log(creativeId, me.id, m ? `assigned ${m.name}` : "removed the assignee");
  refresh();
}

export async function addVersion(creativeId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireMember();
  if (!can.edit(me)) return { error: "Only editors can upload versions." };
  const driveUrl = str(fd, "driveUrl");
  if (!driveUrl) return { error: "Paste the Google Drive link to the exported video." };
  const [ad] = await db.select({ status: creatives.status }).from(creatives).where(eq(creatives.id, creativeId));
  if (!ad) return { error: "That ad no longer exists." };
  // Its name is in Ads Manager and it's running: a changed video is a variation, not a new version.
  if (ad.status === "live") return { error: "This ad is live. Add the new video as a variation instead." };
  if (isDriveFolderUrl(driveUrl)) return { error: "That's a folder link. Open the video file in Drive and copy its link." };
  const driveFileId = parseDriveFileId(driveUrl);
  if (!driveFileId) return { error: "That doesn't look like a Google Drive file link." };

  const prev = await latestVersion(creativeId);
  const number = (prev?.number ?? 0) + 1;
  await db.insert(versions).values({
    creativeId,
    number,
    driveUrl,
    driveFileId,
    notes: str(fd, "notes"),
    uploadedById: me.id,
  });
  // The new version isn't submitted yet, so whatever stage the ad was in, it's being edited again.
  await touch(creativeId, { status: "editing" });
  await log(creativeId, me.id, `uploaded V${number}`);
  refresh();
  return { ok: true };
}

export async function submitForReview(creativeId: number): Promise<ActionState> {
  const me = await requireMember();
  if (!can.edit(me)) return { error: "Only editors can submit for review." };
  const v = await latestVersion(creativeId);
  if (!v) return { error: "Upload a version first." };
  await db.update(versions).set({ status: "in_review" }).where(eq(versions.id, v.id));
  await touch(creativeId, { status: "review", submittedAt: new Date() });
  await log(creativeId, me.id, `submitted V${v.number} for review`);
  refresh();
  return { ok: true };
}

/**
 * Approve the latest version: a partner for their own clients, our creative director or an admin for any.
 * A direct client who can sign in has the last word, so the admin's approval sends it on to them.
 */
export async function approveCreative(creativeId: number): Promise<ActionState> {
  const me = await requireMember();
  if (!can.review(me)) return { error: "Only the partner, the creative director or an admin can approve." };
  const clientId = await creativeClientFor(me, creativeId);
  if (!clientId) return { error: "That ad isn't one of yours." };
  const [cur] = await db.select({ status: creatives.status }).from(creatives).where(eq(creatives.id, creativeId));
  if (cur?.status !== "review") return { error: "This ad isn't waiting for review any more. Reload to see where it is." };
  const v = await latestVersion(creativeId);
  if (!v) return { error: "Nothing to approve yet." };
  if (await clientSignsOff(clientId)) {
    const [client] = await db.select({ name: clients.name }).from(clients).where(eq(clients.id, clientId));
    await db.update(versions).set({ sentToClientAt: new Date() }).where(eq(versions.id, v.id));
    await touch(creativeId, { status: "client_review" });
    await log(creativeId, me.id, `approved V${v.number} and sent it to the client`);
    refresh();
    return { ok: true, notice: `Approved. ${client.name} can see it now.` };
  }
  await db.update(versions).set({ status: "approved" }).where(eq(versions.id, v.id));
  await touch(creativeId, { status: "approved", approvedAt: new Date() });
  await log(creativeId, me.id, `approved V${v.number}`);
  refresh();
  return { ok: true };
}

/** The client said yes outside Bloom (WhatsApp, a call): the admin records it for them. */
export async function approveForClient(creativeId: number): Promise<ActionState> {
  const me = await requireTeam();
  if (!can.manage(me)) return { error: "Only an admin can approve for a client." };
  const v = await latestVersion(creativeId);
  if (!v) return { error: "Nothing to approve yet." };
  const [moved] = await db
    .update(creatives)
    .set({ status: "approved", approvedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(creatives.id, creativeId), eq(creatives.status, "client_review")))
    .returning({ id: creatives.id });
  if (!moved) return { error: "This ad isn't waiting for the client any more. Reload to see where it is." };
  await db.update(versions).set({ status: "approved" }).where(eq(versions.id, v.id));
  await log(creativeId, me.id, `approved V${v.number} for the client`);
  refresh();
  return { ok: true };
}

export async function markLive(creativeId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireMember();
  if (!can.launch(me)) return { error: "Only media buyers can mark ads live." };
  const [cur] = await db.select({ status: creatives.status }).from(creatives).where(eq(creatives.id, creativeId));
  if (cur?.status !== "approved") return { error: "Only approved ads can go live." };
  await touch(creativeId, { status: "live", launchedAt: new Date(), adSetNote: str(fd, "adSetNote") });
  await log(creativeId, me.id, "launched the ad");
  refresh();
  return { ok: true };
}

/** The original and its variations share one number; the next letter is always new, even if one was deleted before it. */
async function nextLetters(rootId: number, howMany: number) {
  const family = await db
    .select({ letter: creatives.variantLetter })
    .from(creatives)
    .where(or(eq(creatives.id, rootId), eq(creatives.parentId, rootId)));
  const used = family.map((f) => f.letter);
  return Array.from({ length: howMany }, () => {
    const l = nextVariantLetter(used);
    used.push(l);
    return l;
  });
}

/** A campaign that's still open, or none: a variation made months later shouldn't land in an archived one. */
async function openCampaign(projectId: number | null) {
  if (!projectId) return null;
  const [p] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.archived, false)));
  return p?.id ?? null;
}

/** Plan a variation for an editor: no video yet, it starts in To do with the brief. */
export async function planVariation(creativeId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireTeam();
  const variantNote = str(fd, "variantNote");
  if (!variantNote) return { error: "Say what should be different, e.g. \"New hook: start on the finished house\"." };
  const [src] = await db.select().from(creatives).where(eq(creatives.id, creativeId));
  if (!src) return { error: "That ad no longer exists." };
  const rootId = src.parentId ?? src.id;
  const [letter] = await nextLetters(rootId, 1);
  const projectId = await openCampaign(await projectFor(src.clientId, num(fd, "projectId")));
  const [v] = await db
    .insert(creatives)
    .values({
      clientId: src.clientId,
      number: src.number,
      variantLetter: letter,
      parentId: rootId,
      projectId,
      folder: projectId && projectId === src.projectId ? src.folder : "",
      variantNote,
      title: src.title,
      service: src.service,
      format: str(fd, "format") || src.format,
      angle: src.angle,
      hook: str(fd, "hook") || src.hook,
      brief: str(fd, "brief"),
      sourceFootage: src.sourceFootage,
      assigneeId: num(fd, "assigneeId"),
      dueDate: str(fd, "dueDate") || null,
      createdById: me.id,
    })
    .returning();
  await log(v.id, me.id, `planned this variation: ${variantNote}`);
  await log(rootId, me.id, `planned variation ${letter}: ${variantNote}`);
  refresh();
  redirect(`/creatives/${v.id}`);
}

/** Star an ad as one of the best, with why. */
export async function setWinner(creativeId: number, winner: boolean, note?: string): Promise<ActionState> {
  const me = await requireTeam();
  const winnerNote = note?.trim().slice(0, 500);
  await db
    .update(creatives)
    .set({ winner, ...(winnerNote !== undefined ? { winnerNote } : {}) })
    .where(eq(creatives.id, creativeId));
  await log(creativeId, me.id, winner ? `marked it a winner${winnerNote ? `: ${winnerNote}` : ""}` : "removed the winner star");
  refresh();
  return { ok: true };
}

/** What's in the video: search and the variations prompt both read this. */
export async function updateDetails(creativeId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireTeam();
  await touch(creativeId, {
    summary: str(fd, "summary"),
    script: str(fd, "script"),
    onScreenText: str(fd, "onScreenText"),
    tags: str(fd, "tags")
      .split(/[,\n]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 30),
  });
  refresh();
  return { ok: true };
}

/** Before originals are deleted: their oldest remaining variation takes over, so the family stays together. */
async function handOverFamilies(ids: number[]) {
  const orphans = await db
    .select({ id: creatives.id, parentId: creatives.parentId })
    .from(creatives)
    .where(and(inArray(creatives.parentId, ids), notInArray(creatives.id, ids)))
    .orderBy(asc(creatives.id));
  for (const root of new Set(orphans.map((o) => o.parentId!))) {
    const [next, ...rest] = orphans.filter((o) => o.parentId === root).map((o) => o.id);
    await db.update(creatives).set({ parentId: null }).where(eq(creatives.id, next));
    if (rest.length) await db.update(creatives).set({ parentId: next }).where(inArray(creatives.id, rest));
  }
}

/** Delete one ad with its versions and notes, then go back to its campaign (or client). */
export async function deleteCreative(creativeId: number): Promise<ActionState> {
  const me = await requireMember();
  if (!can.create(me)) return { error: "Only the team can delete ads." };
  const [c] = await db.select({ clientId: creatives.clientId, projectId: creatives.projectId }).from(creatives).where(eq(creatives.id, creativeId));
  if (!c) return { error: "That ad no longer exists." };
  await handOverFamilies([creativeId]);
  await db.delete(creatives).where(eq(creatives.id, creativeId));
  refresh();
  redirect(c.projectId ? `/campaigns/${c.projectId}` : `/clients/${c.clientId}`);
}

/** Delete a campaign and everything in it: its ads, their versions and notes. */
export async function deleteCampaign(projectId: number): Promise<ActionState> {
  const me = await requireMember();
  if (!can.create(me)) return { error: "Only the team can delete campaigns. You can archive it instead." };
  const [p] = await db.select({ clientId: projects.clientId, name: projects.name }).from(projects).where(eq(projects.id, projectId));
  if (!p) return { error: "That campaign no longer exists." };
  const ads = (await db.select({ id: creatives.id }).from(creatives).where(eq(creatives.projectId, projectId))).map((r) => r.id);
  if (ads.length) {
    await handOverFamilies(ads);
    // Versions, notes and activity go with each ad (cascade).
    await db.delete(creatives).where(inArray(creatives.id, ads));
  }
  await db.delete(projects).where(eq(projects.id, projectId));
  refresh();
  redirect(`/clients/${p.clientId}?deleted=${encodeURIComponent(p.name)}&ads=${ads.length}`);
}

// ---------------------------------------------------------------- projects & Drive import

/** Only accept a project that belongs to this client. */
async function projectFor(clientId: number, projectId: number | null) {
  if (!projectId) return null;
  const [p] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.clientId, clientId)));
  return p?.id ?? null;
}

type SourceDetails = { describe: (v: DriveVideo) => VideoDetails | null; from: string; error?: string };

/**
 * Descriptions of the videos: what was pasted in, or else each folder's creatives.json (or the nearest one above it).
 * A broken one is reported, never fatal.
 */
async function sourceDetails(source: DriveSource, pasted: string): Promise<SourceDetails | null> {
  const failed = (e: unknown) => (e instanceof Error ? e.message : "Couldn't read it.");
  // "AD - 1.mp4" can be in several folders: then a shared file has to say which, as "Fire/AD - 1.mp4".
  const times = Map.groupBy(source.videos, (v) => v.name.toLowerCase());
  const find = (v: DriveVideo, list: VideoDetails[], shared: DriveVideo[]) => {
    const path = folderParts(v.folder).concat(v.name).join("/");
    if (v.folder) {
      const exact = list.find((d) => d.file.toLowerCase() === path.toLowerCase());
      if (exact) return exact;
    }
    const twins = times.get(v.name.toLowerCase())!.filter((x) => x.folder !== v.folder && shared.includes(x));
    return twins.length ? null : detailsFor(v.name, list);
  };
  if (pasted.trim()) {
    try {
      const list = parseDetails(pasted);
      return { describe: (v) => find(v, list, source.videos), from: "What you pasted" };
    } catch (e) {
      return { describe: () => null, from: "What you pasted", error: failed(e) };
    }
  }
  const files = [...new Map(source.videos.flatMap((v) => (v.detailsFile ? [[v.detailsFile.id, v.detailsFile] as const] : []))).values()];
  if (files.length === 0) return null;
  const lists = new Map<string, VideoDetails[]>();
  let error: string | undefined;
  await inTens(files, async (f) => {
    try {
      lists.set(f.id, parseDetails(await readDriveText(f.id)));
    } catch (e) {
      error = failed(e);
    }
  });
  return {
    describe: (v) => (v.detailsFile ? find(v, lists.get(v.detailsFile.id) ?? [], source.videos.filter((x) => x.detailsFile?.id === v.detailsFile!.id)) : null),
    from: files.length === 1 ? files[0].name : `${files.length} description files`,
    error: error && files.length > 1 ? `one couldn't be read. ${error}` : error,
  };
}

/** For a version joined to its ad: is it the ad's newest? */
const isLatestVersion = sql<boolean>`${versions.number} = (select max(v.number) from versions v where v.creative_id = ${creatives.id})`;

type NamingLists = { hook: string[]; angle: string[] };

async function namingLists(): Promise<NamingLists> {
  const rows = await db.select({ kind: namingOptions.kind, value: namingOptions.value }).from(namingOptions);
  return { hook: rows.filter((r) => r.kind === "hook").map((r) => r.value), angle: rows.filter((r) => r.kind === "angle").map((r) => r.value) };
}

/**
 * Searchable fields from a details entry. Hook and angle go into the Ads Manager name, so they're only
 * taken when they're one of our naming options, and never change an ad that has them set or is live.
 */
function detailFields(d: VideoDetails, naming: NamingLists, current?: { hook: string; angle: string; service: string; status: Status }) {
  const out: Partial<typeof creatives.$inferInsert> = {};
  const summary = [d.summary, d.offer && `Offer: ${d.offer}`].filter(Boolean).join("\n");
  if (summary) out.summary = summary;
  if (d.script) out.script = d.script;
  if (d.onScreenText) out.onScreenText = d.onScreenText;
  if (d.tags.length) out.tags = d.tags;
  const nameLocked = current?.status === "live";
  const hook = pickOption(d.hook, naming.hook);
  const angle = pickOption(d.angle, naming.angle);
  if (hook && !nameLocked && !current?.hook) out.hook = hook;
  if (angle && !nameLocked && !current?.angle) out.angle = angle;
  if (d.service && !current?.service) out.service = d.service;
  return out;
}

export type VideoPreview = {
  error?: string;
  source?: {
    /** The one folder these came from, or "" for loose videos. */
    folderId: string;
    name: string;
    videos: (DriveVideo & { existing: { creativeId: number; code: string; clientId: number; projectId: number | null; folder: string; isLatest: boolean } | null })[];
  };
  /** Every campaign linked to this folder. */
  mainOf?: number[];
  /** A campaign already linked to this folder, so a re-import adds to it. */
  project?: { id: number; name: string; clientId: number } | null;
  /** The client's ads, so each new file can be a new version or a variation of one. */
  ads?: MatchAd[];
  /** Which videos are described, and for a variation: of which ad, and what's different. */
  details?: { from: string; error?: string; videos: Record<string, { variationOf: string; change: string }> } | null;
};

/** Step 1 of adding videos: what's behind the links, and which videos are already in the hub. */
export async function lookupVideos(links: string, pasted: string, clientId?: number): Promise<VideoPreview> {
  await requireTeam();
  let source: DriveSource;
  try {
    source = await readDriveSource(links);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't read that link." };
  }
  const ids = source.videos.map((v) => v.id);
  const existing = ids.length
    ? await db
        .select({
          fileId: versions.driveFileId,
          creativeId: creatives.id,
          clientId: creatives.clientId,
          projectId: creatives.projectId,
          folder: creatives.folder,
          isLatest: isLatestVersion,
          number: creatives.number,
          letter: creatives.variantLetter,
          code: clients.code,
        })
        .from(versions)
        .innerJoin(creatives, eq(creatives.id, versions.creativeId))
        .innerJoin(clients, eq(clients.id, creatives.clientId))
        .where(inArray(versions.driveFileId, ids))
    : [];
  const byFile = new Map(
    existing.map((e) => [
      e.fileId,
      { creativeId: e.creativeId, code: creativeCode(e.code, e.number, e.letter), clientId: e.clientId, projectId: e.projectId, folder: e.folder, isLatest: e.isLatest },
    ]),
  );
  const linked = source.folderId
    ? await db
        .select({ id: projects.id, name: projects.name, clientId: projects.clientId })
        .from(projects)
        .where(eq(projects.driveFolderId, source.folderId))
        .orderBy(desc(projects.id))
    : [];
  const project = linked[0];
  // The client picked in the drawer wins; otherwise the client of the campaign this folder belongs to.
  const forClient = clientId ?? project?.clientId;
  const details = await sourceDetails(source, pasted);
  const described: Record<string, { variationOf: string; change: string }> = {};
  for (const v of source.videos) {
    const d = details?.describe(v);
    if (d) described[v.id] = { variationOf: d.variationOf, change: d.change };
  }
  return {
    details: details && { from: details.from, error: details.error, videos: described },
    source: {
      folderId: source.folderId,
      name: source.name,
      videos: source.videos.map((v) => ({ ...v, existing: byFile.get(v.id) ?? null })),
    },
    project: project ?? null,
    mainOf: linked.map((p) => p.id),
    ads: forClient ? await adsForMatching(forClient, new Set(ids), project?.id ?? null) : [],
  };
}

/** The client's ads, for when the client is changed in the drawer after the links were read. */
export async function clientAds(clientId: number): Promise<MatchAd[]> {
  await requireTeam();
  return adsForMatching(clientId, new Set(), null);
}

/** A client's ads with their latest file, flagging ones whose file has gone from the folder they came from. */
async function adsForMatching(clientId: number, folderFileIds: Set<string>, folderCampaignId: number | null): Promise<MatchAd[]> {
  const list = await db
    .select({ id: creatives.id, number: creatives.number, letter: creatives.variantLetter, title: creatives.title, status: creatives.status, projectId: creatives.projectId, folder: creatives.folder, parentId: creatives.parentId, code: clients.code })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .where(eq(creatives.clientId, clientId))
    .orderBy(asc(creatives.number), asc(creatives.id));
  if (list.length === 0) return [];
  const vs = await db
    .select({ creativeId: versions.creativeId, number: versions.number, fileId: versions.driveFileId })
    .from(versions)
    .innerJoin(creatives, eq(creatives.id, versions.creativeId))
    .where(eq(creatives.clientId, clientId))
    .orderBy(asc(versions.number));
  // In version order, so the newest is the one that stays.
  const newest = new Map(vs.map((v) => [v.creativeId, v]));
  return list.map((c) => {
    const latest = newest.get(c.id);
    return {
      id: c.id,
      code: creativeCode(c.code, c.number, c.letter),
      title: c.title,
      status: c.status,
      projectId: c.projectId,
      folder: c.folder,
      parentId: c.parentId,
      versionCount: latest?.number ?? 0,
      fileMissing: !!latest && folderCampaignId !== null && c.projectId === folderCampaignId && !folderFileIds.has(latest.fileId),
    };
  });
}

/**
 * Step 2. Each ticked new video becomes one of three things, chosen per video ("as_<fileId>"):
 *   "new"             its own ad
 *   "version:<id>"    the next version of an ad
 *   "variation:<id>"  a variation of an ad: same number, next letter, linked to the original
 * Ticked videos already in the hub aren't duplicated: their ad is moved into the campaign.
 */
export async function importVideos(_: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireTeam();
  const clientId = num(fd, "clientId");
  const picked = new Set(fd.getAll("fileId").map(String));
  if (!clientId) return { error: "Pick a client." };

  // Read Drive again rather than trusting names and sizes sent from the browser.
  let source: DriveSource;
  try {
    source = await readDriveSource(str(fd, "links"));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't read that link." };
  }
  const [client] = await db.select().from(clients).where(eq(clients.id, clientId));
  if (!client) return { error: "That client no longer exists." };
  const details = await sourceDetails(source, str(fd, "details"));
  const naming = await namingLists();
  const describe = (v: DriveVideo) => details?.describe(v) ?? null;

  const inHub = source.videos.length
    ? await db
        .select({ fileId: versions.driveFileId, isLatest: isLatestVersion, c: creatives })
        .from(versions)
        .innerJoin(creatives, eq(creatives.id, versions.creativeId))
        .where(inArray(versions.driveFileId, source.videos.map((v) => v.id)))
    : [];
  const existing = inHub.filter((r) => picked.has(r.fileId));
  if (existing.some((r) => r.c.clientId !== clientId)) {
    return { error: "Some ticked videos belong to another client's ads. Untick them or pick that client." };
  }

  // The campaign it's going into, and where in it each video belongs: its Drive subfolder.
  const originalId = num(fd, "variationOf");
  const none = str(fd, "projectId") === "none";
  let projectId = none ? null : await projectFor(clientId, num(fd, "projectId"));
  const [[campaign], [foldered]] = projectId
    ? await Promise.all([
        db.select({ driveFolderId: projects.driveFolderId }).from(projects).where(eq(projects.id, projectId)),
        db.select({ id: creatives.id }).from(creatives).where(and(eq(creatives.projectId, projectId), ne(creatives.folder, ""))).limit(1),
      ])
    : [[], []];
  const isMain = !!source.folderId && (!campaign || campaign.driveFolderId === source.folderId);
  const hasFolders = !!foldered && !originalId;
  const folderFor = (v: DriveVideo) => (none ? "" : folderIn(v.folder, source, { isMain, hasFolders }));
  /** Put ads in their folders (and in this campaign), one update per folder. */
  const place = async (list: { id: number; folder: string }[], more: Partial<typeof creatives.$inferInsert> = {}) => {
    await inTens([...Map.groupBy(list, (x) => x.folder)], ([folder, ads]) =>
      db.update(creatives).set({ ...more, folder }).where(inArray(creatives.id, ads.map((a) => a.id))),
    );
  };
  // Ads already here follow their newest video when it's been moved, or its folder renamed, in Drive.
  const refile = inHub.flatMap((r) => {
    if (!projectId || r.c.projectId !== projectId || !r.isLatest) return [];
    const folder = folderFor(source.videos.find((v) => v.id === r.fileId)!);
    return shouldRefile(r.c.folder, folder, isMain) ? [{ id: r.c.id, folder }] : [];
  });

  // Everything is checked before anything is written.
  type Job = { video: DriveVideo; kind: "new" | "version" | "variation"; targetId: number; note: string };
  const jobs: Job[] = [];
  for (const video of source.videos) {
    if (!picked.has(video.id) || inHub.some((r) => r.fileId === video.id)) continue;
    const m = str(fd, `as_${video.id}`).match(/^(version|variation):(\d+)$/);
    jobs.push({
      video,
      kind: m ? (m[1] as "version" | "variation") : "new",
      targetId: m ? Number(m[2]) : 0,
      note: str(fd, `note_${video.id}`),
    });
  }
  const targetIds = [...new Set(jobs.filter((j) => j.targetId).map((j) => j.targetId))];
  const targets = new Map(
    (targetIds.length ? await db.select().from(creatives).where(and(inArray(creatives.id, targetIds), eq(creatives.clientId, clientId))) : []).map((c) => [c.id, c]),
  );
  if (targets.size !== targetIds.length) return { error: "A video points at an ad that isn't this client's. Pick the ad again." };
  const versionTargets = jobs.filter((j) => j.kind === "version").map((j) => j.targetId);
  if (versionTargets.some((id) => targets.get(id)!.status === "live")) {
    return { error: "A live ad can't get a new version: it's running under that name. Add the video as a variation of it." };
  }
  if (new Set(versionTargets).size !== versionTargets.length) return { error: "Two videos are set as the next version of the same ad. Change one of them." };

  // Ads already in the hub get descriptions too, so adding them later fills them in.
  const toDescribe = inHub.flatMap((r) => {
    const video = source.videos.find((v) => v.id === r.fileId)!;
    const d = describe(video);
    if (!d || r.c.clientId !== clientId) return [];
    const set = detailFields(d, naming, r.c);
    return Object.keys(set).length ? [{ id: r.c.id, set }] : [];
  });
  // Two versions of one ad can both be described: those stay in order, so the same one wins every time.
  await inTens([...Map.groupBy(toDescribe, (x) => x.id).values()], async (mine) => {
    for (const { id, set } of mine) await db.update(creatives).set(set).where(eq(creatives.id, id));
  });
  const described = toDescribe.length;
  await place(refile);
  const sorted = refile.length;
  if (jobs.length === 0 && existing.length === 0) {
    if (sorted) {
      refresh();
      redirect(`/campaigns/${projectId}?sorted=${sorted}${described ? `&described=${described}` : ""}`);
    }
    if (described === 0) return { error: "Tick at least one video." };
    refresh();
    redirect(`/search?client=${clientId}&described=${described}`);
  }

  // Campaign: an existing one, a new one, or none ("none").
  if (!projectId && !none) {
    const name = str(fd, "projectName") || source.name;
    if (!name) return { error: "Name the new campaign, or pick \"No campaign\"." };
    const [p] = await db
      .insert(projects)
      .values({ clientId, name, driveFolderId: source.folderId, driveFolderUrl: source.folderId ? driveFolderUrl(source.folderId) : "", createdById: me.id })
      .returning();
    projectId = p.id;
  } else if (projectId && source.folderId && !originalId && !(hasFolders && campaign?.driveFolderId)) {
    // Remembered for "Update from Drive". A folder of variations, or one more folder for a campaign with
    // folders, doesn't replace the campaign's own folder.
    await db
      .update(projects)
      .set({ driveFolderId: source.folderId, driveFolderUrl: driveFolderUrl(source.folderId) })
      .where(eq(projects.id, projectId));
  }

  // Two versions of one ad can both be ticked: the newest says which folder.
  const moving = new Map(
    existing
      .filter((r) => projectId && r.c.projectId !== projectId)
      .sort((a, b) => Number(a.isLatest) - Number(b.isLatest))
      .map((r) => [r.c.id, folderFor(source.videos.find((v) => v.id === r.fileId)!)]),
  );
  const toMove = [...moving.keys()];
  if (jobs.length === 0 && toMove.length === 0) {
    if (described === 0 && !sorted) return { error: "Those videos are already in this campaign." };
  } else if (toMove.length) {
    await place([...moving].map(([id, folder]) => ({ id, folder })), { projectId, updatedAt: new Date() });
    await db.insert(activity).values(toMove.map((id) => ({ creativeId: id, actorId: me.id, message: "moved this ad into the campaign" })));
  }

  const now = new Date();
  const live = str(fd, "stage") === "live";
  const formats = (await db.select({ value: namingOptions.value }).from(namingOptions).where(eq(namingOptions.kind, "format"))).map((r) => r.value);
  const assigneeId = num(fd, "assigneeId");

  // New versions of existing ads: next version number, straight back to review.
  await inTens(jobs.filter((j) => j.kind === "version"), async ({ video, targetId }) => {
    const number = ((await latestVersion(targetId))?.number ?? 0) + 1;
    await db.insert(versions).values({
      creativeId: targetId,
      number,
      driveUrl: driveViewUrl(video.id),
      driveFileId: video.id,
      notes: `From Drive: ${video.name}`,
      status: "in_review",
      uploadedById: me.id,
    });
    const d = describe(video);
    await touch(targetId, { status: "review", submittedAt: now, ...(d ? detailFields(d, naming, targets.get(targetId)) : {}) });
    await log(targetId, me.id, `added V${number} from Drive (${video.name}) and sent it for review`);
  });

  /** Finished videos as new rows: in review, or already running. Written together, however many there are. */
  const addAds = async (list: { video: DriveVideo; values: Pick<typeof creatives.$inferInsert, "number"> & Partial<typeof creatives.$inferInsert> }[]) => {
    const rows = await db
      .insert(creatives)
      .values(
        list.map(({ video, values }) => ({
          clientId,
          projectId,
          folder: folderFor(video),
          title: titleFromFileName(video.name),
          format: formatFor(video.width, video.height, formats),
          status: live ? ("live" as const) : ("review" as const),
          assigneeId,
          createdById: me.id,
          ...(live ? { launchedAt: now } : { submittedAt: now }),
          ...values,
        })),
      )
      .returning({ id: creatives.id, number: creatives.number, letter: creatives.variantLetter });
    // Number and letter are unique within a client, so they say which video each new row is.
    const idOf = new Map(rows.map((r) => [`${r.number}${r.letter}`, r.id]));
    const added = list.map(({ video, values }) => ({ video, creativeId: idOf.get(`${values.number}${values.variantLetter ?? ""}`)! }));
    await db.insert(versions).values(
      added.map(({ video, creativeId }) => ({
        creativeId,
        number: 1,
        driveUrl: driveViewUrl(video.id),
        driveFileId: video.id,
        notes: `Added from Drive: ${video.name}`,
        status: live ? ("approved" as const) : ("in_review" as const),
        uploadedById: me.id,
      })),
    );
    await db.insert(activity).values(
      added.map(({ video, creativeId }) => ({
        creativeId,
        actorId: me.id,
        message: live ? `added ${video.name}, already live` : `added ${video.name} from Drive and sent it for review`,
      })),
    );
  };

  // Variations, one original at a time so the letters follow each other.
  const variations = jobs.filter((j) => j.kind === "variation");
  for (const rootId of new Set(variations.map((j) => targets.get(j.targetId)!.parentId ?? j.targetId))) {
    const mine = variations.filter((j) => (targets.get(j.targetId)!.parentId ?? j.targetId) === rootId);
    const [root] = await db.select().from(creatives).where(eq(creatives.id, rootId));
    const letters = await nextLetters(rootId, mine.length);
    await addAds(
      mine.map(({ video, note }, i) => {
        const d = describe(video);
        return {
          video,
          values: {
            number: root.number,
            variantLetter: letters[i],
            parentId: rootId,
            // Loose variation videos go next to their original.
            folder: folderFor(video) || (projectId && root.projectId === projectId ? root.folder : ""),
            variantNote: note || d?.change || "",
            service: root.service,
            angle: root.angle,
            hook: root.hook,
            // A variation's own hook or angle wins over the original's.
            ...(d ? detailFields(d, naming) : {}),
          },
        };
      }),
    );
    await log(rootId, me.id, `added ${mine.length} variation${mine.length === 1 ? "" : "s"} (${letters.join(", ")})`);
  }

  // New ads: reserve a block of numbers in one statement so parallel imports never collide.
  const fresh = jobs.filter((j) => j.kind === "new");
  if (fresh.length) {
    const [counter] = await db
      .update(clients)
      .set({ nextNumber: sql`${clients.nextNumber} + ${fresh.length}` })
      .where(eq(clients.id, clientId))
      .returning({ next: clients.nextNumber });
    await addAds(
      fresh.map(({ video }, i) => {
        const d = describe(video);
        return { video, values: { number: counter.next - fresh.length + i, brief: client.defaultBrief, ...(d ? detailFields(d, naming) : {}) } };
      }),
    );
  }

  const updated = jobs.length - fresh.length - variations.length;
  const done = Object.entries({ imported: fresh.length, variations: variations.length, updated, moved: toMove.length, sorted, described })
    .filter(([, n]) => n)
    .map(([k, n]) => `${k}=${n}`)
    .join("&");
  refresh();
  if (originalId && variations.length) redirect(`/creatives/${targets.get(variations[0].targetId)!.parentId ?? variations[0].targetId}?added=${variations.length}`);
  redirect(projectId ? `/campaigns/${projectId}?${done}` : `/search?client=${clientId}&${done}`);
}

/** A campaign for a client: what's needed and where the footage is. */
export async function createCampaign(_: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireTeam();
  const clientId = num(fd, "clientId");
  if (!clientId) return { error: "Pick which client this is for." };

  const footage = str(fd, "footageFolderUrl");
  if (footage && !parseDriveFolderId(footage)) return { error: "The footage link should be a Google Drive folder link (it contains /folders/)." };
  let name = str(fd, "name");
  if (!name && footage) {
    // No name given: use the footage folder's name.
    try {
      name = (await readFolderInfo(parseDriveFolderId(footage))).name;
    } catch {
      /* fall through to the error below */
    }
  }
  if (!name) return { error: "Give the campaign a name, e.g. \"October roofing ads\"." };
  const [p] = await db
    .insert(projects)
    .values({
      clientId,
      name,
      footageFolderUrl: footage,
      brief: str(fd, "brief"),
      dueDate: str(fd, "dueDate") || null,
      createdById: me.id,
    })
    .returning();
  refresh();
  redirect(`/campaigns/${p.id}?created=1`);
}

export async function updateCampaign(projectId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireTeam();
  const name = str(fd, "name");
  if (!name) return { error: "The campaign needs a name." };
  const footage = str(fd, "footageFolderUrl");
  if (footage && !parseDriveFolderId(footage)) return { error: "The footage link should be a Google Drive folder link (it contains /folders/)." };
  const ads = str(fd, "driveFolderUrl");
  const adsId = parseDriveFolderId(ads);
  if (ads && !adsId) return { error: "The finished ads link should be a Google Drive folder link (it contains /folders/)." };
  await db
    .update(projects)
    .set({ name, footageFolderUrl: footage, driveFolderId: adsId, driveFolderUrl: adsId ? driveFolderUrl(adsId) : "", brief: str(fd, "brief"), dueDate: str(fd, "dueDate") || null })
    .where(eq(projects.id, projectId));
  refresh();
  return { ok: true };
}

export async function setProjectArchived(projectId: number, archived: boolean) {
  await requireTeam();
  await db.update(projects).set({ archived }).where(eq(projects.id, projectId));
  refresh();
}

// ---------------------------------------------------------------- comments

export async function addComment(
  creativeId: number,
  versionId: number | null,
  body: string,
): Promise<ActionState> {
  const me = await requireMember();
  const text = body.trim();
  if (!text) return { error: "Write something first." };
  const clientId = await creativeClientFor(me, creativeId);
  if (!clientId) return { error: "That ad isn't one of yours." };
  await db.insert(comments).values({
    creativeId,
    versionId,
    authorId: me.id,
    body: text,
  });

  // A note from whoever approves this ad, on the version under review, sends it straight back:
  // feedback means changes are needed, so there's no separate "request changes" step.
  let notice: string | undefined;
  if (versionId && (await isReviewerFor(me, clientId))) {
    const [c] = await db.select().from(creatives).where(eq(creatives.id, creativeId));
    const v = await latestVersion(creativeId);
    if ((c?.status === "review" || c?.status === "client_review") && v && v.id === versionId && v.status === "in_review") {
      await db.update(versions).set({ status: "changes_requested" }).where(eq(versions.id, v.id));
      await touch(creativeId, { status: "revisions" });
      await log(creativeId, me.id, `requested changes on V${v.number}`);
      const [editor] = c.assigneeId ? await db.select().from(members).where(eq(members.id, c.assigneeId)) : [];
      notice = `Note added. V${v.number} is back with ${editor?.name ?? "the editor"} for changes.`;
    }
  }
  if (!notice) await touch(creativeId);
  refresh();
  return { ok: true, notice };
}

export async function toggleCommentResolved(commentId: number) {
  const me = await requireMember();
  const [cm] = await db.select({ creativeId: comments.creativeId }).from(comments).where(eq(comments.id, commentId));
  if (!cm || !(await creativeClientFor(me, cm.creativeId))) return;
  await db
    .update(comments)
    .set({ resolved: sql`not ${comments.resolved}` })
    .where(eq(comments.id, commentId));
  refresh();
}

export async function deleteComment(commentId: number) {
  const me = await requireMember();
  const [cm] = await db.select().from(comments).where(eq(comments.id, commentId));
  if (!cm || (cm.authorId !== me.id && !can.manage(me))) return;
  if (!(await creativeClientFor(me, cm.creativeId))) return;
  await db.delete(comments).where(eq(comments.id, commentId));
  refresh();
}

// ---------------------------------------------------------------- clients

export async function saveClient(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireTeam();
  const id = num(fd, "id");
  const name = str(fd, "name");
  const code = str(fd, "code")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!name) return { error: "Client name is required." };
  if (!code) return { error: "A short code is required (used in Creative IDs, e.g. JOHN)." };
  const [clash] = await db.select({ id: clients.id }).from(clients).where(eq(clients.code, code));
  if (clash && clash.id !== id) return { error: `Code ${code} is already used by another client.` };
  // "direct" or a partner's member id.
  const partnerId = str(fd, "kind") === "white_label" ? num(fd, "partnerId") : null;
  if (str(fd, "kind") === "white_label" && !partnerId) return { error: "Pick which partner this white-label client belongs to." };
  if (partnerId) {
    const [p] = await db.select({ role: members.role }).from(members).where(eq(members.id, partnerId));
    if (p?.role !== "reviewer") return { error: "That person isn't a partner." };
  }
  // A direct client's own sign-in. A partner's client doesn't have one: the partner approves.
  const [login] = id ? await db.select().from(members).where(and(eq(members.clientId, id), eq(members.role, "client"))) : [];
  const email = partnerId ? { email: null } : await readEmail(fd, login?.id ?? null);
  if ("error" in email) return email;
  const saveLogin = async (clientId: number) => {
    if (login) await db.update(members).set({ name, ...emailChange(login.email, email.email) }).where(eq(members.id, login.id));
    else if (email.email) await db.insert(members).values({ name, role: "client", clientId, email: email.email, color: "#0f766e" });
  };
  const values = {
    name,
    code,
    partnerId,
    businessName: str(fd, "businessName"),
    location: str(fd, "location"),
    services: lines(str(fd, "services")),
    weeklyQuota: Math.max(0, Number(fd.get("weeklyQuota")) || 0),
    logoUrl: str(fd, "logoUrl"),
    brandColors: str(fd, "brandColors"),
    endCardText: str(fd, "endCardText"),
    cta: str(fd, "cta"),
    assetsFolderUrl: str(fd, "assetsFolderUrl"),
    deliveryFolderUrl: str(fd, "deliveryFolderUrl"),
    defaultBrief: str(fd, "defaultBrief"),
    notes: str(fd, "notes"),
  };
  if (id) {
    // Changing the code would rename every existing ad, so it is locked once creatives exist.
    const [existing] = await db.select().from(clients).where(eq(clients.id, id));
    if (existing && existing.code !== code && existing.nextNumber > 1) {
      return { error: "The code can't change once creatives exist (it would rename live ads)." };
    }
    await db.update(clients).set(values).where(eq(clients.id, id));
    await saveLogin(id);
    refresh();
    return { ok: true };
  }
  const [c] = await db.insert(clients).values(values).returning();
  await saveLogin(c.id);
  refresh();
  redirect(`/clients/${c.id}`);
}

export async function setClientArchived(clientId: number, archived: boolean) {
  await requireTeam();
  await db.update(clients).set({ archived }).where(eq(clients.id, clientId));
  refresh();
}

// ---------------------------------------------------------------- team & naming

const ADMIN_ONLY = { error: "Only an admin can change the team." };

/** Would this leave nobody who can manage the team? */
async function isLastAdmin(memberId: number) {
  const admins = await db.select({ id: members.id }).from(members).where(and(eq(members.isAdmin, true), eq(members.active, true)));
  return admins.length === 1 && admins[0].id === memberId;
}

const wantsAdmin = (fd: FormData) => str(fd, "access") === "admin";

const splitEmails = (s: string | null) => (s ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);

/** The Google emails typed for someone, comma separated. Empty is fine: they just can't sign in yet. */
async function readEmail(fd: FormData, memberId: number | null): Promise<{ email: string | null } | { error: string }> {
  const emails = [...new Set(splitEmails(str(fd, "email")))];
  for (const email of emails) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: `"${email}" doesn't look like an email address.` };
    const taken = await db.select({ id: members.id, name: members.name }).from(members).where(hasEmail(email));
    const other = taken.find((t) => t.id !== memberId);
    if (other) return { error: `${other.name} already uses ${email}.` };
  }
  return { email: emails.join(",") || null };
}

/** Removing an email signs out whoever was in with it. Adding one doesn't. */
function emailChange(before: string | null, after: string | null) {
  const kept = splitEmails(after);
  const removed = splitEmails(before).some((e) => !kept.includes(e));
  return { email: after, ...(removed ? { sessionVersion: sql`${members.sessionVersion} + 1` } : {}) };
}

export async function addMember(_: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireTeam();
  if (!can.manage(me)) return ADMIN_ONLY;
  const name = str(fd, "name");
  const role = str(fd, "role") as (typeof roleEnum.enumValues)[number];
  if (!name) return { error: "Name is required." };
  if (!roleEnum.enumValues.includes(role) || !isTeamRole(role)) return { error: "Pick a role." };
  const e = await readEmail(fd, null);
  if ("error" in e) return e;
  await db.insert(members).values({ name, role, isAdmin: wantsAdmin(fd), email: e.email, color: str(fd, "color") || "#6366f1" });
  refresh();
  return { ok: true };
}

/** Name, Google email, role, access and colour. */
export async function updateMember(memberId: number, fd: FormData): Promise<ActionState> {
  const me = await requireTeam();
  if (!can.manage(me)) return ADMIN_ONLY;
  const [m] = await db.select().from(members).where(eq(members.id, memberId));
  if (!m || !isTeamRole(m.role)) return { error: "That person no longer exists." };
  const role = str(fd, "role") as (typeof roleEnum.enumValues)[number];
  const name = str(fd, "name");
  if (!name) return { error: "Name is required." };
  if (!roleEnum.enumValues.includes(role) || !isTeamRole(role)) return { error: "Pick a role." };
  const isAdmin = wantsAdmin(fd);
  if (!isAdmin && (await isLastAdmin(memberId))) return { error: "Keep at least one admin." };
  const e = await readEmail(fd, memberId);
  if ("error" in e) return e;
  const [saved] = await db
    .update(members)
    .set({ name, role, isAdmin, ...emailChange(m.email, e.email), ...(fd.get("color") ? { color: str(fd, "color") } : {}) })
    .where(eq(members.id, memberId))
    .returning();
  // Changing your own email keeps you signed in here.
  if (memberId === me.id) await startSession(saved);
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------- people who signed up

async function requireAdmin() {
  const me = await requireTeam();
  return can.manage(me) ? me : null;
}

/** How many are waiting, for the bell. */
export async function countSignups() {
  return (await requireAdmin()) ? (await getSignups()).filter((r) => !r.rejectedAt).length : 0;
}

/** Lets someone in as a team role, "reviewer" (a partner) or "client:12" (that client's own login). Only our team can get admin access. */
export async function approveSignup(requestId: number, who: string, admin = false): Promise<ActionState> {
  if (!(await requireAdmin())) return ADMIN_ONLY;
  const [r] = await db.select().from(signupRequests).where(and(eq(signupRequests.id, requestId), isNull(signupRequests.rejectedAt)));
  if (!r) return { error: "Someone already answered this one. Reload to see." };
  const [taken] = await db.select({ name: members.name }).from(members).where(hasEmail(r.email));
  if (taken) return { error: `${taken.name} already uses ${r.email}.` };

  const clientId = Number(who.match(/^client:(\d+)$/)?.[1]) || null;
  if (clientId) {
    // Only a direct client has a login, and everyone there shares it.
    const [client] = await db.select().from(clients).where(and(eq(clients.id, clientId), isNull(clients.partnerId), eq(clients.archived, false)));
    if (!client) return { error: "That client can't have a login." };
    const [login] = await db.select().from(members).where(and(eq(members.clientId, clientId), eq(members.role, "client")));
    if (login) await db.update(members).set({ email: [...splitEmails(login.email), r.email].join(","), active: true }).where(eq(members.id, login.id));
    else await db.insert(members).values({ name: client.name, role: "client", clientId, email: r.email, color: "#0f766e" });
  } else {
    const color = { editor: "#6366f1", media_buyer: "#059669", creative_director: "#2563eb", reviewer: "#d97706" }[who];
    if (!color) return { error: "Pick who they are first." };
    const role = who as Role;
    await db.insert(members).values({ name: r.name, role, isAdmin: admin === true && isTeamRole(role), email: r.email, color });
  }
  await db.delete(signupRequests).where(eq(signupRequests.id, r.id));
  refresh();
  return { ok: true };
}

export async function rejectSignup(requestId: number): Promise<ActionState> {
  if (!(await requireAdmin())) return ADMIN_ONLY;
  await db.update(signupRequests).set({ rejectedAt: new Date() }).where(eq(signupRequests.id, requestId));
  refresh();
  return { ok: true };
}

export async function restoreSignup(requestId: number): Promise<ActionState> {
  if (!(await requireAdmin())) return ADMIN_ONLY;
  await db.update(signupRequests).set({ rejectedAt: null }).where(eq(signupRequests.id, requestId));
  refresh();
  return { ok: true };
}

export async function setMemberActive(memberId: number, active: boolean): Promise<ActionState> {
  const me = await requireTeam();
  const [m] = await db.select().from(members).where(eq(members.id, memberId));
  if (!m) return { error: "That person no longer exists." };
  // Anyone on the team can pause a partner; the team itself is the admin's.
  if (isTeamRole(m.role) && !can.manage(me)) return ADMIN_ONLY;
  if (!active && (await isLastAdmin(memberId))) return { error: "Keep at least one admin." };
  await db.update(members).set({ active }).where(eq(members.id, memberId));
  refresh();
  return { ok: true };
}

export async function addNamingOption(kind: NamingKind, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireTeam();
  const value = str(fd, "value");
  if (!value) return { error: "Type a value." };
  const [exists] = await db
    .select()
    .from(namingOptions)
    .where(and(eq(namingOptions.kind, kind), eq(namingOptions.value, value)));
  if (exists) return { error: "Already in the list." };
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${namingOptions.sortOrder}), 0)::int` }).from(namingOptions);
  await db.insert(namingOptions).values({ kind, value, sortOrder: max + 1 });
  refresh();
  return { ok: true };
}

export async function deleteNamingOption(id: number) {
  await requireTeam();
  await db.delete(namingOptions).where(eq(namingOptions.id, id));
  refresh();
}


// ---------------------------------------------------------------- search

export type QuickHit = {
  id: number;
  code: string;
  title: string;
  status: Status;
  client: string;
  campaign: string;
  fileId: string;
  snippet: { field: string; text: string } | null;
};

export type QuickResults = {
  clients: { id: number; name: string; businessName: string; campaigns: number }[];
  campaigns: { id: number; name: string; client: string; ads: number }[];
  ads: QuickHit[];
};

/** The search box's quick results while typing: clients first, then campaigns, then ads. */
export async function quickSearch(query: string): Promise<QuickResults> {
  const me = await requireMember();
  const terms = query.toLowerCase().slice(0, 200).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return { clients: [], campaigns: [], ads: [] };
  const ids = await visibleClientIds(me);
  const visible = <T,>(list: T[], clientId: (x: T) => number) => (ids ? list.filter((x) => ids.includes(clientId(x))) : list);
  const [clientList, campaignList, hits] = await Promise.all([getClients(), getProjects(), searchCreatives({ query: query.slice(0, 200), limit: 6, clientIds: ids })]);
  const has = (...text: string[]) => terms.every((t) => text.join(" ").toLowerCase().includes(t));
  const starts = (name: string) => Number(name.toLowerCase().startsWith(terms[0]));
  const allCampaigns = visible(campaignList, (p) => p.clientId);
  return {
    clients: visible(clientList, (c) => c.id)
      .filter((c) => has(c.name, c.businessName, c.code))
      .sort((a, b) => starts(b.name) - starts(a.name))
      .slice(0, 4)
      .map((c) => ({ id: c.id, name: c.name, businessName: c.businessName, campaigns: allCampaigns.filter((p) => p.clientId === c.id).length })),
    campaigns: allCampaigns
      .filter((p) => has(p.name, p.client.name) && terms.some((t) => p.name.toLowerCase().includes(t)))
      .slice(0, 3)
      .map((p) => ({ id: p.id, name: p.name, client: p.client.name, ads: p.total })),
    ads: hits.map((h) => ({
      id: h.id,
      code: h.code,
      title: h.title,
      status: h.status,
      client: h.client.name,
      campaign: h.project?.name ?? "",
      fileId: h.latestFileId,
      snippet: h.snippet,
    })),
  };
}

// ---------------------------------------------------------------- deleting for good (admins)

/**
 * Removes a person. Their ads, notes and history stay; those just no longer show who did it.
 * Deactivate keeps them instead. You can't delete yourself or the last admin.
 */
export async function deleteMember(memberId: number): Promise<ActionState> {
  const me = await requireMember();
  if (!can.manage(me)) return { error: "Only an admin can delete people. Deactivate them instead." };
  if (memberId === me.id) return { error: "You can't delete yourself. Ask another admin." };
  const [m] = await db.select().from(members).where(eq(members.id, memberId));
  if (!m) return { error: "That person no longer exists." };
  if (await isLastAdmin(memberId)) return { error: "Keep at least one admin." };
  // Their white-label clients become direct clients (the reference is cleared by the database).
  await db.delete(members).where(eq(members.id, memberId));
  refresh();
  return { ok: true, notice: `${m.name} deleted` };
}

/** Removes a client and everything under it: campaigns, ads, versions, notes. Archive keeps them instead. */
export async function deleteClient(clientId: number): Promise<ActionState> {
  const me = await requireMember();
  if (!can.manage(me)) return { error: "Only an admin can delete a client. Archive it instead." };
  const [c] = await db.select({ name: clients.name }).from(clients).where(eq(clients.id, clientId));
  if (!c) return { error: "That client no longer exists." };
  const ads = (await db.select({ id: creatives.id }).from(creatives).where(eq(creatives.clientId, clientId))).map((r) => r.id);
  // Variants elsewhere that point at these ads just lose the link.
  if (ads.length) await db.update(creatives).set({ parentId: null }).where(inArray(creatives.parentId, ads));
  // Campaigns, ads, versions, notes and history go with it (cascade).
  await db.delete(clients).where(eq(clients.id, clientId));
  refresh();
  redirect(`/clients?deleted=${encodeURIComponent(c.name)}&ads=${ads.length}`);
}

// ---------------------------------------------------------------- partners (team only)

/** A white-label partner. They sign in with Google and only see their own clients. */
export async function createPartner(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireTeam();
  const name = str(fd, "name");
  if (!name) return { error: "Name is required." };
  const e = await readEmail(fd, null);
  if ("error" in e) return e;
  const [m] = await db.insert(members).values({ name, email: e.email, role: "reviewer", color: "#d97706" }).returning({ id: members.id });
  refresh();
  redirect(`/partners/${m.id}`);
}

async function partnerRow(memberId: number) {
  const [m] = await db.select().from(members).where(eq(members.id, memberId));
  return m?.role === "reviewer" ? m : null;
}
const GONE = { error: "That person no longer exists." };

export async function updatePartner(memberId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireTeam();
  const m = await partnerRow(memberId);
  if (!m) return GONE;
  const name = str(fd, "name");
  if (!name) return { error: "Name is required." };
  const e = await readEmail(fd, memberId);
  if ("error" in e) return e;
  await db.update(members).set({ name, ...emailChange(m.email, e.email) }).where(eq(members.id, memberId));
  refresh();
  return { ok: true };
}

/** Their clients become direct clients. Their notes stay, without their name. */
export async function deletePartner(memberId: number): Promise<ActionState> {
  await requireTeam();
  if (!(await partnerRow(memberId))) return GONE;
  await db.delete(members).where(eq(members.id, memberId));
  refresh();
  redirect("/clients");
}
