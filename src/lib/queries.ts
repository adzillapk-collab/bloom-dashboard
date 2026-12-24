import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, gte, inArray, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  activity,
  clients,
  comments,
  creatives,
  members,
  namingOptions,
  projects,
  signupRequests,
  versions,
  toMember,
  toPerson,
  type Client,
  type Creative,
  type Member,
  type Person,
  type Project,
  type Status,
  type Version,
} from "@/db/schema";
import { adName, creativeCode } from "./naming";
import { TEAM_ROLES, isTeamRole, startOfWeek } from "./format";

/**
 * What a list of ads needs. The long texts (brief, script, summary...) are left out on purpose: they're most of
 * an ad's size, and a list of thousands would download them all just to show titles.
 */
const LIST_COLUMNS = {
  id: creatives.id,
  clientId: creatives.clientId,
  projectId: creatives.projectId,
  folder: creatives.folder,
  number: creatives.number,
  variantLetter: creatives.variantLetter,
  parentId: creatives.parentId,
  variantNote: creatives.variantNote,
  title: creatives.title,
  format: creatives.format,
  angle: creatives.angle,
  hook: creatives.hook,
  status: creatives.status,
  assigneeId: creatives.assigneeId,
  dueDate: creatives.dueDate,
  winner: creatives.winner,
  updatedAt: creatives.updatedAt,
  submittedAt: creatives.submittedAt,
};
type ListColumns = Pick<Creative, keyof typeof LIST_COLUMNS>;
/** Search also shows the words it matched. */
const SEARCH_COLUMNS = {
  ...LIST_COLUMNS,
  service: creatives.service,
  summary: creatives.summary,
  script: creatives.script,
  onScreenText: creatives.onScreenText,
  tags: creatives.tags,
};
type SearchColumns = Pick<Creative, keyof typeof SEARCH_COLUMNS>;

type Extras = {
  client: Client;
  project: Pick<Project, "id" | "name" | "driveFolderUrl"> | null;
  assignee: Member | null;
  code: string;
  name: string;
  versionCount: number;
  latestFileId: string;
  openComments: number;
};
/** An ad in a list. */
export type ListRow = ListColumns & Extras;
/** One ad with everything about it. */
export type CreativeRow = Creative & Extras;

/** "One of these ids", sent as a single value however long the list is. */
const oneOf = (column: AnyPgColumn, ids: number[]) => sql`${column} = any(${`{${ids.join(",")}}`}::int[])`;

// The whole table is small and most pages need both kinds, so it's read once per page and filtered here.
const allMembers = cache(async () => (await db.select().from(members).orderBy(asc(members.id))).map(toMember));

export const getMembers = cache(async (includeInactive = false) => (await allMembers()).filter((m) => includeInactive || m.active));

/** Our own people. Partners are listed separately. */
export const getTeam = cache(async (includeInactive = false) => {
  return (await getMembers(includeInactive)).filter((m) => isTeamRole(m.role));
});

/** White-label partners, in name order. */
export const getPartners = cache(async (includeInactive = false) => {
  return (await getMembers(includeInactive)).filter((m) => m.role === "reviewer").sort((a, b) => a.name.localeCompare(b.name));
});

/** The team with their Google emails. Only for the screen where an admin manages them. */
export async function getTeamPeople(): Promise<Person[]> {
  const rows = await db.select().from(members).where(inArray(members.role, TEAM_ROLES)).orderBy(asc(members.id));
  return rows.map(toPerson);
}

/** People who signed up, the longest waiting first. Leaves out anyone an admin has since added by hand. */
export async function getSignups() {
  return db
    .select()
    .from(signupRequests)
    .where(sql`not exists (select 1 from ${members} where ${signupRequests.email} = any(string_to_array(${members.email}, ',')))`)
    .orderBy(asc(signupRequests.createdAt));
}

const allClients = cache(async () => db.select().from(clients).orderBy(asc(clients.name)));

export const getClients = cache(async (includeArchived = false) => (await allClients()).filter((c) => includeArchived || !c.archived));

export const getClient = cache(async (id: number) => {
  const [c] = await db.select().from(clients).where(eq(clients.id, id));
  return c ?? null;
});

export const getNamingOptions = cache(async () => {
  const rows = await db.select().from(namingOptions).orderBy(asc(namingOptions.sortOrder), asc(namingOptions.id));
  return {
    rows,
    format: rows.filter((r) => r.kind === "format").map((r) => r.value),
    angle: rows.filter((r) => r.kind === "angle").map((r) => r.value),
    hook: rows.filter((r) => r.kind === "hook").map((r) => r.value),
  };
});

/** The newest version of the ad in the same query. */
const latestVersion = () =>
  db
    .select({ number: versions.number, fileId: versions.driveFileId })
    .from(versions)
    .where(eq(versions.creativeId, creatives.id))
    .orderBy(desc(versions.number))
    .limit(1)
    .as("latest");
const openNotes = sql<number>`(select count(*)::int from ${comments} where ${comments.creativeId} = ${creatives.id} and not ${comments.resolved})`;

type Loaded<T> = { c: T; project: Extras["project"]; versionCount: number | null; fileId: string | null; openComments: number };

/** Adds who and what an ad belongs to, and its names. */
async function complete<T extends ListColumns>(query: PromiseLike<Loaded<T>[]>): Promise<(T & Extras)[]> {
  const [rows, clientRows, memberRows] = await Promise.all([query, getClients(true), getMembers(true)]);
  const clientMap = new Map(clientRows.map((c) => [c.id, c]));
  const memberMap = new Map(memberRows.map((m) => [m.id, m]));
  return rows.map(({ c, project, versionCount, fileId, openComments }) => {
    const client = clientMap.get(c.clientId)!;
    return {
      ...c,
      client,
      project,
      assignee: c.assigneeId ? (memberMap.get(c.assigneeId) ?? null) : null,
      code: creativeCode(client.code, c.number, c.variantLetter),
      name: adName({ ...c, clientCode: client.code, version: versionCount ?? 0 }),
      versionCount: versionCount ?? 0,
      latestFileId: fileId ?? "",
      openComments,
    };
  });
}

const PROJECT_COLUMNS = { id: projects.id, name: projects.name, driveFolderUrl: projects.driveFolderUrl };
/** Ads added together have the same time: the last one goes first. */
const LIST_ORDER = [asc(creatives.dueDate), desc(creatives.updatedAt), desc(creatives.id)];

export async function listCreatives(filter: {
  clientId?: number;
  /** Only these clients (a partner); null/undefined = all. */
  clientIds?: number[] | null;
  projectId?: number;
  assigneeId?: number;
  statuses?: Status[];
  /** Only this many, the last launched first. */
  lastLaunched?: number;
} = {}): Promise<ListRow[]> {
  const conds = [eq(clients.archived, false)];
  if (filter.clientId) conds.push(eq(creatives.clientId, filter.clientId));
  if (filter.clientIds) conds.push(oneOf(creatives.clientId, filter.clientIds));
  if (filter.projectId) conds.push(eq(creatives.projectId, filter.projectId));
  if (filter.assigneeId) conds.push(eq(creatives.assigneeId, filter.assigneeId));
  if (filter.statuses?.length) conds.push(inArray(creatives.status, filter.statuses));
  const latest = latestVersion();
  const query = db
    .select({ c: LIST_COLUMNS, project: PROJECT_COLUMNS, versionCount: latest.number, fileId: latest.fileId, openComments: openNotes })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .leftJoin(projects, eq(projects.id, creatives.projectId))
    .leftJoinLateral(latest, sql`true`)
    .where(and(...conds));
  return complete<ListColumns>(
    filter.lastLaunched
      ? query.orderBy(sql`${creatives.launchedAt} desc nulls last`, ...LIST_ORDER).limit(filter.lastLaunched)
      : query.orderBy(...LIST_ORDER),
  );
}

/** These ads with the columns asked for, in no particular order. */
function loadAds<T extends ListColumns>(columns: typeof creatives | typeof LIST_COLUMNS | typeof SEARCH_COLUMNS, where: SQL | undefined) {
  const latest = latestVersion();
  return complete<T>(
    db
      .select({ c: columns as typeof creatives, project: PROJECT_COLUMNS, versionCount: latest.number, fileId: latest.fileId, openComments: openNotes })
      .from(creatives)
      .leftJoin(projects, eq(projects.id, creatives.projectId))
      .leftJoinLateral(latest, sql`true`)
      .where(where) as unknown as PromiseLike<Loaded<T>[]>,
  );
}

/** Just an ad's name and client, for page titles: those are also built for every link the browser preloads. */
export const getCreativeTitle = cache(async (id: number) => {
  const [c] = await db
    .select({ title: creatives.title, clientId: creatives.clientId, number: creatives.number, letter: creatives.variantLetter, clientCode: clients.code })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .where(eq(creatives.id, id));
  return c ? { title: c.title, clientId: c.clientId, code: creativeCode(c.clientCode, c.number, c.letter) } : null;
});

export const getCreativeDetail = cache(async (id: number) => {
  // The ad itself, or the original it's a variation of.
  const root = sql`(select coalesce(${creatives.parentId}, ${creatives.id}) from ${creatives} where ${creatives.id} = ${id})`;
  const [family, versionList, commentList, activityList, memberRows] = await Promise.all([
    loadAds<Creative>(creatives, or(sql`${creatives.id} = ${root}`, sql`${creatives.parentId} = ${root}`)),
    db.select().from(versions).where(eq(versions.creativeId, id)).orderBy(desc(versions.number)),
    db.select().from(comments).where(eq(comments.creativeId, id)).orderBy(asc(comments.createdAt)),
    db.select().from(activity).where(eq(activity.creativeId, id)).orderBy(desc(activity.createdAt)).limit(30),
    getMembers(true),
  ]);
  const creative = family.find((f) => f.id === id);
  if (!creative) return null;
  const memberMap = new Map(memberRows.map((m) => [m.id, m]));
  return {
    creative,
    versions: versionList as Version[],
    comments: commentList.map((cm) => ({ ...cm, author: cm.authorId ? (memberMap.get(cm.authorId) ?? null) : null })),
    activity: activityList.map((a) => ({ ...a, actor: a.actorId ? (memberMap.get(a.actorId) ?? null) : null })),
    family: family.sort((a, b) => a.id - b.id),
  };
});

/** The next ad waiting for this reviewer, and how many there are: this campaign's first, then the longest waiting. */
export async function nextToReview(current: { id: number; projectId: number | null }, clientIds: number[] | null, directOnly: boolean) {
  const [next] = await db
    .select({ id: creatives.id, title: creatives.title, waiting: sql<number>`count(*) over ()::int` })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .leftJoin(members, and(eq(members.id, clients.partnerId), eq(members.role, "reviewer"), eq(members.active, true)))
    .where(
      and(
        eq(clients.archived, false),
        eq(creatives.status, "review"),
        ne(creatives.id, current.id),
        clientIds ? oneOf(creatives.clientId, clientIds) : undefined,
        // A client with an active partner is that partner's to review.
        directOnly ? sql`${members.id} is null` : undefined,
      ),
    )
    .orderBy(sql`${creatives.projectId} is not distinct from ${current.projectId}::int desc`, sql`coalesce(${creatives.submittedAt}, ${creatives.updatedAt})`, ...LIST_ORDER)
    .limit(1);
  return next ?? null;
}

/** How many ads each client had approved since Monday. One approved and then sent back isn't delivered. */
export const getDeliveredThisWeek = cache(async () => {
  const rows = await db
    .select({ clientId: creatives.clientId, n: sql<number>`count(*)::int` })
    .from(creatives)
    .where(and(gte(creatives.approvedAt, startOfWeek()), inArray(creatives.status, ["approved", "live"])))
    .groupBy(creatives.clientId);
  return new Map(rows.map((r) => [r.clientId, r.n]));
});

/** How many ads each active client has in each stage. The badges, tabs and Home count with this instead of loading the ads. */
export const getStageCounts = cache(async () =>
  db
    .select({ clientId: creatives.clientId, status: creatives.status, n: sql<number>`count(*)::int` })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .where(eq(clients.archived, false))
    .groupBy(creatives.clientId, creatives.status),
);

/** The number of ads in one stage, for the clients someone may see (null = all). */
export async function countInStage(status: Status, clientIds: number[] | null) {
  return (await getStageCounts()).reduce((a, r) => a + (r.status === status && (!clientIds || clientIds.includes(r.clientId)) ? r.n : 0), 0);
}

/** The one ad in these stages, when a count of 1 links straight to it. */
export async function onlyAdIn(statuses: Status[], opts: { clientIds?: number[]; assigneeId?: number } = {}) {
  const [c] = await db
    .select({ id: creatives.id })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .where(
      and(
        eq(clients.archived, false),
        inArray(creatives.status, statuses),
        opts.clientIds ? oneOf(creatives.clientId, opts.clientIds) : undefined,
        opts.assigneeId ? eq(creatives.assigneeId, opts.assigneeId) : undefined,
      ),
    )
    .limit(1);
  return c?.id ?? null;
}

/** Someone's own ads that aren't approved yet, by stage. */
export async function workOf(memberId: number) {
  return db
    .select({ status: creatives.status, n: sql<number>`count(*)::int` })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .where(and(eq(clients.archived, false), eq(creatives.assigneeId, memberId), inArray(creatives.status, ["brief", "editing", "revisions", "review", "client_review"])))
    .groupBy(creatives.status);
}

/** When each client's longest-waiting review came in. */
export async function reviewsWaitingSince() {
  return db
    .select({ clientId: creatives.clientId, since: sql<string>`min(coalesce(${creatives.submittedAt}, ${creatives.updatedAt}))` })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .where(and(eq(clients.archived, false), eq(creatives.status, "review")))
    .groupBy(creatives.clientId);
}

// ---------------------------------------------------------------- stills on the cards

/** An ad's newest video, unless it has none (or a placeholder from the demo data). */
const withStill = (ads: SQL) => sql`
  select c.id, c.client_id, c.project_id, c.parent_id, c.updated_at, c.due_date, v.file
  from creatives c
  join lateral (select drive_file_id as file from versions where creative_id = c.id order by number desc limit 1) v on v.file <> '' and v.file not like 'DEMO%'
  where ${ads}`;

/** Per group, its first few different files in the order asked for. */
async function firstFiles(ranked: SQL, howMany: number) {
  const { rows } = (await db.execute(sql`
    with ranked as (${ranked}),
    files as (select owner, file, min(place) as place from ranked group by owner, file),
    top as (select owner, file, row_number() over (partition by owner order by place) as place from files)
    select owner, file from top where place <= ${howMany}::int order by owner, place`)) as unknown as { rows: { owner: number; file: string }[] };
  const map = new Map<number, string[]>();
  for (const r of rows) {
    const list = map.get(r.owner);
    if (list) list.push(r.file);
    else map.set(r.owner, [r.file]);
  }
  return map;
}

/** Four stills per client from their latest ads. Different ads come before variations of the same one. */
export async function getClientCovers(clientIds: number[]) {
  if (clientIds.length === 0) return new Map<number, string[]>();
  return firstFiles(
    sql`select client_id as owner, file, row_number() over (partition by client_id order by nth_of_family > 1, updated_at desc, due_date, id desc) as place
      from (select s.*, row_number() over (partition by client_id, coalesce(parent_id, id) order by updated_at desc, due_date, id desc) as nth_of_family from (${withStill(sql`c.client_id = any(${`{${clientIds.join(",")}}`}::int[])`)}) s) f`,
    4,
  );
}

/** Up to three stills per campaign. */
export async function getCampaignCovers(projectIds: number[]) {
  if (projectIds.length === 0) return new Map<number, string[]>();
  return firstFiles(
    sql`select project_id as owner, file, row_number() over (partition by project_id order by due_date, updated_at desc, id desc) as place from (${withStill(sql`c.project_id = any(${`{${projectIds.join(",")}}`}::int[])`)}) s`,
    3,
  );
}

// ---------------------------------------------------------------- campaigns

/** A campaign in a list: without its brief, which only its own page shows. */
export type ProjectRow = Pick<Project, "id" | "clientId" | "name" | "dueDate" | "archived" | "createdAt"> & {
  client: Client;
  total: number;
  counts: Record<Status, number>;
  lastActivity: Date | null;
};

/** Campaigns with how far along their ads are, newest first. All clients', or just one's. */
export const getProjects = cache(async (clientId?: number, includeArchived = false): Promise<ProjectRow[]> => {
  const [rows, stats, clientRows] = await Promise.all([
    db
      .select({ id: projects.id, clientId: projects.clientId, name: projects.name, dueDate: projects.dueDate, archived: projects.archived, createdAt: projects.createdAt })
      .from(projects)
      .innerJoin(clients, eq(clients.id, projects.clientId))
      .where(and(eq(clients.archived, false), includeArchived ? undefined : eq(projects.archived, false), clientId ? eq(projects.clientId, clientId) : undefined))
      .orderBy(desc(projects.createdAt)),
    db
      .select({ projectId: creatives.projectId, status: creatives.status, n: sql<number>`count(*)::int`, last: sql<string | null>`max(${creatives.updatedAt})` })
      .from(creatives)
      .where(clientId ? sql`${creatives.projectId} in (select ${projects.id} from ${projects} where ${projects.clientId} = ${clientId})` : isNotNull(creatives.projectId))
      .groupBy(creatives.projectId, creatives.status),
    getClients(true),
  ]);
  const clientMap = new Map(clientRows.map((c) => [c.id, c]));
  const byProject = new Map<number, typeof stats>();
  for (const s of stats) {
    const mine = byProject.get(s.projectId!);
    if (mine) mine.push(s);
    else byProject.set(s.projectId!, [s]);
  }
  return rows.map((p) => {
    const counts = { brief: 0, editing: 0, revisions: 0, review: 0, client_review: 0, approved: 0, live: 0 } as Record<Status, number>;
    let total = 0;
    let lastActivity: Date | null = null;
    for (const s of byProject.get(p.id) ?? []) {
      counts[s.status] = s.n;
      total += s.n;
      const d = s.last ? new Date(s.last) : null;
      if (d && (!lastActivity || d > lastActivity)) lastActivity = d;
    }
    return { ...p, client: clientMap.get(p.clientId)!, total, counts, lastActivity };
  });
});

/** A client's open campaigns, to pick one from. */
export async function getOpenCampaigns(clientId: number) {
  return db
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(and(eq(clients.archived, false), eq(projects.archived, false), eq(projects.clientId, clientId)))
    .orderBy(desc(projects.createdAt));
}

export const getProject = cache(async (id: number) => {
  const [row] = await db
    .select({ p: projects, c: clients })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(eq(projects.id, id));
  return row ? { ...row.p, client: row.c } : null;
});

/** `campaigns` are ids: the sidebar only needs to know whose campaign you're looking at. */
export type TreeClient = { id: number; name: string; businessName: string; campaigns: number[]; inReview: number; partnerId: number | null; assetsFolderUrl: string; deliveryFolderUrl: string };
/** Sidebar groups: one per partner (white-label), then our direct clients. */
export type TreeGroup = { partner: { id: number; name: string } | null; clients: TreeClient[] };

/** Sidebar: each of the partner's clients with its active campaigns. */
export const getClientTree = cache(async (): Promise<TreeClient[]> => {
  const [clientList, campaignList] = await Promise.all([getClients(), getProjects()]);
  const byClient = new Map<number, ProjectRow[]>();
  for (const p of campaignList) {
    const mine = byClient.get(p.clientId);
    if (mine) mine.push(p);
    else byClient.set(p.clientId, [p]);
  }
  return clientList.map((c) => {
    const campaigns = byClient.get(c.id) ?? [];
    return {
      id: c.id,
      name: c.name,
      businessName: c.businessName,
      campaigns: campaigns.map((p) => p.id),
      inReview: campaigns.reduce((a, p) => a + p.counts.review, 0),
      partnerId: c.partnerId,
      assetsFolderUrl: c.assetsFolderUrl,
      deliveryFolderUrl: c.deliveryFolderUrl,
    };
  });
});

/** Clients grouped by partner, partners in name order, direct clients last. Empty groups are left out. */
export function groupByPartner<T extends { partnerId: number | null }>(list: T[], team: Member[]) {
  const partners = team.filter((m) => list.some((c) => c.partnerId === m.id)).sort((a, b) => a.name.localeCompare(b.name));
  const groups: { partner: Member | null; clients: T[] }[] = partners.map((p) => ({ partner: p, clients: list.filter((c) => c.partnerId === p.id) }));
  // A partner who was removed from the team: their clients count as direct until reassigned.
  const direct = list.filter((c) => !c.partnerId || !partners.some((p) => p.id === c.partnerId));
  if (direct.length) groups.push({ partner: null, clients: direct });
  return groups;
}

// ---------------------------------------------------------------- variations

export type StackItem = { id: number; letter: string; label: string; fileId: string; status: Status };
export type Stack = { rootId: number; items: StackItem[] };

const byLetter = (a: string, b: string) => a.length - b.length || a.localeCompare(b);

type FamilyMember = Pick<Creative, "id" | "parentId" | "variantLetter" | "variantNote" | "title" | "status"> & { latestFileId: string };

/** Families from ads already loaded. Only right when all their variations are in the list, as with a client's every ad. */
export function stacksOf(ads: FamilyMember[]) {
  const map = new Map<number, Stack>();
  for (const m of [...ads].sort((a, b) => byLetter(a.variantLetter, b.variantLetter))) {
    const rootId = m.parentId ?? m.id;
    const stack = map.get(rootId) ?? { rootId, items: [] };
    stack.items.push({ id: m.id, letter: m.variantLetter || "A", label: m.parentId ? m.variantNote || m.title : "Original", fileId: m.latestFileId, status: m.status });
    map.set(rootId, stack);
  }
  return map;
}

/** For each ad, its whole family (the original first, then B, C...), however few of them are in the list. */
export async function getStacks(rows: Pick<Creative, "id" | "parentId">[]) {
  const roots = [...new Set(rows.map((r) => r.parentId ?? r.id))];
  if (roots.length === 0) return new Map<number, Stack>();
  const latest = latestVersion();
  const family = await db
    .select({ id: creatives.id, parentId: creatives.parentId, variantLetter: creatives.variantLetter, variantNote: creatives.variantNote, title: creatives.title, status: creatives.status, fileId: latest.fileId })
    .from(creatives)
    .leftJoinLateral(latest, sql`true`)
    .where(or(oneOf(creatives.id, roots), oneOf(creatives.parentId, roots)));
  return stacksOf(family.map(({ fileId, ...m }) => ({ ...m, latestFileId: fileId ?? "" })));
}

/**
 * One entry per ad, its variations folded in. The original stands for the family when it's in the list;
 * with keepOrder (a search) the best match does.
 */
export function foldStacks<T extends ListRow>(rows: T[], stacks: Map<number, Stack>, keepOrder = false): { lead: T; stack: Stack }[] {
  const leads = new Map<number, T>();
  for (const r of rows) {
    const root = r.parentId ?? r.id;
    if (!leads.has(root) || (!keepOrder && !r.parentId)) leads.set(root, r);
  }
  return [...leads].map(([root, lead]) => ({ lead, stack: stacks.get(root) ?? { rootId: root, items: [] } }));
}

// ---------------------------------------------------------------- search

/** Only this many of the newest matches are ranked. */
const SEARCH_DEPTH = 300;

export type SearchHit = ListRow & { snippet: { field: string; text: string } | null };

const SEARCH_FIELDS: { key: keyof SearchColumns; label: string; weight: number }[] = [
  { key: "title", label: "Name", weight: 6 },
  { key: "hook", label: "Hook", weight: 4 },
  { key: "tags", label: "Tags", weight: 4 },
  { key: "variantNote", label: "Variation", weight: 4 },
  { key: "summary", label: "Summary", weight: 3 },
  { key: "angle", label: "Angle", weight: 3 },
  { key: "onScreenText", label: "On screen", weight: 2 },
  { key: "script", label: "Script", weight: 2 },
  { key: "service", label: "Service", weight: 2 },
  { key: "format", label: "Format", weight: 1 },
];

/** The same text as asText below, for scoring in the database. */
const fieldSql = (key: keyof SearchColumns) => (key === "tags" ? sql`(select string_agg(t, ', ') from jsonb_array_elements_text(${creatives.tags}) t)` : sql`${creatives[key]}`);
const asText = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "");

/** The words around the first match, so results say why they came up. */
function excerpt(text: string, term: string) {
  const flat = text.replace(/\s+/g, " ");
  const at = flat.toLowerCase().indexOf(term);
  if (at < 0) return flat.slice(0, 110);
  const start = Math.max(0, at - 40);
  return (start > 0 ? "…" : "") + flat.slice(start, at + term.length + 70) + (at + term.length + 70 < flat.length ? "…" : "");
}

/**
 * Every word must appear somewhere: the code (JOHN-0036), name, hook, angle, tags, summary, script,
 * on-screen text, service, format, client or campaign. Names and hooks rank above script mentions.
 */
export async function searchCreatives(opts: {
  /** Empty lists everything that passes the filters, newest first. */
  query: string;
  limit: number;
  /** Only these clients (a partner); null = all. */
  clientIds: number[] | null;
  clientId?: number;
  show?: "winners";
}): Promise<SearchHit[]> {
  const { clientIds, limit } = opts;
  const terms = opts.query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (clientIds && clientIds.length === 0) return [];
  const inScope = [
    eq(clients.archived, false),
    clientIds ? oneOf(creatives.clientId, clientIds) : undefined,
    opts.clientId ? eq(creatives.clientId, opts.clientId) : undefined,
    opts.show === "winners" ? eq(creatives.winner, true) : undefined,
  ];
  const newest = [desc(creatives.updatedAt), desc(creatives.id)];

  // First which ads and in what order, then only those are loaded.
  let ids: number[];
  if (terms.length === 0) {
    const rows = await db
      .select({ id: creatives.id })
      .from(creatives)
      .innerJoin(clients, eq(clients.id, creatives.clientId))
      .where(and(...inScope))
      .orderBy(...newest)
      .limit(Math.min(limit, SEARCH_DEPTH));
    ids = rows.map((r) => r.id);
  } else {
    const code = sql`${clients.code} || '-' || lpad(${creatives.number}::text, 4, '0') || case when ${creatives.variantLetter} <> '' then '-' || ${creatives.variantLetter} else '' end`;
    const haystack = sql`lower(concat_ws(' ', ${code}, ${creatives.title}, ${creatives.hook}, ${creatives.angle}, ${creatives.format}, ${creatives.service}, ${creatives.summary}, ${creatives.script}, ${creatives.onScreenText}, ${creatives.tags}::text, ${creatives.variantNote}, ${clients.name}, ${clients.businessName}, ${projects.name}))`;
    const like = (t: string) => `%${t.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
    // The newest matches...
    const found = db
      .select({ id: creatives.id })
      .from(creatives)
      .innerJoin(clients, eq(clients.id, creatives.clientId))
      .leftJoin(projects, eq(projects.id, creatives.projectId))
      // "like all" builds the text once per ad, however many words were typed.
      .where(and(...inScope, sql`${haystack} like all (array[${sql.join(terms.map((t) => sql`${like(t)}::text`), sql`, `)}])`))
      .orderBy(...newest)
      .limit(SEARCH_DEPTH)
      .as("found");
    // ...best first.
    const has = (text: SQL, t: string) => sql`(strpos(lower(${text}), ${t}) > 0)`;
    const score = sql.join(
      terms.flatMap((t) => [sql`case when ${has(code, t)} then 8 else 0 end`, ...SEARCH_FIELDS.map((f) => sql`case when ${has(fieldSql(f.key), t)} then ${sql.raw(String(f.weight))} else 0 end`)]),
      sql` + `,
    );
    const rows = await db
      .select({ id: creatives.id })
      .from(found)
      .innerJoin(creatives, eq(creatives.id, found.id))
      .innerJoin(clients, eq(clients.id, creatives.clientId))
      .orderBy(sql`(${score}) desc`, ...newest)
      .limit(limit);
    ids = rows.map((r) => r.id);
  }
  if (ids.length === 0) return [];

  const ads = terms.length ? await loadAds<SearchColumns>(SEARCH_COLUMNS, oneOf(creatives.id, ids)) : await loadAds<ListColumns>(LIST_COLUMNS, oneOf(creatives.id, ids));
  const byId = new Map(ads.map((a) => [a.id, a]));
  return ids.flatMap((id) => {
    const c = byId.get(id);
    return c ? [{ ...c, snippet: snippetFor(c, terms) }] : [];
  });
}

/** Why it was found: the most telling field that isn't already on the card (the name is). */
function snippetFor(c: Partial<SearchColumns>, terms: string[]): SearchHit["snippet"] {
  for (const t of terms) {
    for (const f of SEARCH_FIELDS) {
      if (f.key === "title" || f.key === "format") continue;
      const text = asText(c[f.key]);
      if (text.toLowerCase().includes(t)) return { field: f.label, text: excerpt(text, t) };
    }
  }
  return null;
}

// ---------------------------------------------------------------- client sign-in

/** The Google emails that open a direct client's area. Team only. */
export async function getClientEmails(clientId: number) {
  const [m] = await db.select({ email: members.email }).from(members).where(and(eq(members.clientId, clientId), eq(members.role, "client")));
  return m?.email ?? "";
}

// ---------------------------------------------------------------- feedback

export type FeedbackItem = {
  key: string;
  kind: "note" | "approval" | "changes";
  at: Date;
  body: string;
  timestampSec: number | null;
  resolved: boolean;
  author: Pick<Member, "id" | "name" | "color" | "role"> | null;
  creative: { id: number; code: string; title: string; status: Status };
  client: { id: number; name: string; partnerId: number | null };
  campaign: { id: number; name: string } | null;
  versionNumber: number | null;
};

/**
 * Every note and approval, newest first.
 * clientIds limits it to those clients (a partner sees their own); null = all.
 */
export async function getFeedback(opts: { clientIds: number[] | null; limit?: number }): Promise<FeedbackItem[]> {
  const limit = opts.limit ?? 300;
  if (opts.clientIds && opts.clientIds.length === 0) return [];
  const scope = opts.clientIds ? oneOf(creatives.clientId, opts.clientIds) : undefined;
  // Only what a line of feedback shows, not the whole ad it's about.
  const about = {
    m: { id: members.id, name: members.name, color: members.color, role: members.role },
    c: { id: creatives.id, number: creatives.number, variantLetter: creatives.variantLetter, title: creatives.title, status: creatives.status },
    cl: { id: clients.id, name: clients.name, partnerId: clients.partnerId, code: clients.code },
    p: { id: projects.id, name: projects.name },
  };
  const [notes, events] = await Promise.all([
    db
      .select({ cm: comments, vn: versions.number, ...about })
      .from(comments)
      .innerJoin(members, eq(members.id, comments.authorId))
      .innerJoin(creatives, eq(creatives.id, comments.creativeId))
      .innerJoin(clients, eq(clients.id, creatives.clientId))
      .leftJoin(projects, eq(projects.id, creatives.projectId))
      .leftJoin(versions, eq(versions.id, comments.versionId))
      .where(scope)
      .orderBy(desc(comments.createdAt))
      .limit(limit),
    db
      .select({ a: activity, ...about })
      .from(activity)
      .innerJoin(members, eq(members.id, activity.actorId))
      .innerJoin(creatives, eq(creatives.id, activity.creativeId))
      .innerJoin(clients, eq(clients.id, creatives.clientId))
      .leftJoin(projects, eq(projects.id, creatives.projectId))
      .where(and(scope, or(sql`${activity.message} like 'approved%'`, sql`${activity.message} like 'requested changes%'`)))
      .orderBy(desc(activity.createdAt))
      .limit(limit),
  ]);
  const base = (
    m: Pick<Member, "id" | "name" | "color" | "role">,
    c: Pick<Creative, "id" | "number" | "variantLetter" | "title" | "status">,
    cl: Pick<Client, "id" | "name" | "partnerId" | "code">,
    p: Pick<Project, "id" | "name"> | null,
  ) => ({
    author: { id: m.id, name: m.name, color: m.color, role: m.role },
    creative: { id: c.id, code: creativeCode(cl.code, c.number, c.variantLetter), title: c.title, status: c.status },
    client: { id: cl.id, name: cl.name, partnerId: cl.partnerId },
    campaign: p ? { id: p.id, name: p.name } : null,
  });
  const items: FeedbackItem[] = [
    ...notes.map(({ cm, m, c, cl, p, vn }) => ({
      key: `n${cm.id}`,
      kind: "note" as const,
      at: cm.createdAt,
      body: cm.body,
      timestampSec: cm.timestampSec,
      resolved: cm.resolved,
      versionNumber: vn ?? null,
      ...base(m, c, cl, p),
    })),
    ...events.map(({ a, m, c, cl, p }) => ({
      key: `a${a.id}`,
      kind: a.message.startsWith("approved") ? ("approval" as const) : ("changes" as const),
      at: a.createdAt,
      body: a.message,
      timestampSec: null,
      resolved: false,
      versionNumber: Number(a.message.match(/V(\d+)/)?.[1]) || null,
      ...base(m, c, cl, p),
    })),
  ];
  return items.sort((x, y) => +y.at - +x.at).slice(0, limit);
}
