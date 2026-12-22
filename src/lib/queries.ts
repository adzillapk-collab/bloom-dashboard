import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activity,
  clients,
  comments,
  creatives,
  members,
  namingOptions,
  projects,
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

export type CreativeRow = Creative & {
  client: Client;
  project: Project | null;
  assignee: Member | null;
  code: string;
  name: string;
  versionCount: number;
  latestFileId: string;
  openComments: number;
  /** How many variations it has (originals only). */
  variations: number;
};

export const getMembers = cache(async (includeInactive = false) => {
  const rows = await db
    .select()
    .from(members)
    .where(includeInactive ? undefined : eq(members.active, true))
    .orderBy(asc(members.id));
  return rows.map(toMember);
});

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

export const getClients = cache(async (includeArchived = false) => {
  return db
    .select()
    .from(clients)
    .where(includeArchived ? undefined : eq(clients.archived, false))
    .orderBy(asc(clients.name));
});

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

async function decorate(list: Creative[]): Promise<CreativeRow[]> {
  if (list.length === 0) return [];
  const ids = list.map((c) => c.id);
  const projectIds = [...new Set(list.map((c) => c.projectId).filter((x): x is number => !!x))];
  const [clientRows, memberRows, versionRows, commentRows, projectRows, variationRows] = await Promise.all([
    db.select().from(clients).where(inArray(clients.id, [...new Set(list.map((c) => c.clientId))])),
    getMembers(true),
    db
      .select({ creativeId: versions.creativeId, number: versions.number, fileId: versions.driveFileId })
      .from(versions)
      .where(inArray(versions.creativeId, ids)),
    db
      .select({ creativeId: comments.creativeId, n: sql<number>`count(*)::int` })
      .from(comments)
      .where(and(inArray(comments.creativeId, ids), eq(comments.resolved, false)))
      .groupBy(comments.creativeId),
    projectIds.length ? db.select().from(projects).where(inArray(projects.id, projectIds)) : Promise.resolve([] as Project[]),
    db.select({ parentId: creatives.parentId, n: sql<number>`count(*)::int` }).from(creatives).where(inArray(creatives.parentId, ids)).groupBy(creatives.parentId),
  ]);
  const projectMap = new Map(projectRows.map((p) => [p.id, p]));
  const clientMap = new Map(clientRows.map((c) => [c.id, c]));
  const memberMap = new Map(memberRows.map((m) => [m.id, m]));
  const commentMap = new Map(commentRows.map((r) => [r.creativeId, r.n]));
  return list.map((c) => {
    const vs = versionRows.filter((v) => v.creativeId === c.id).sort((a, b) => b.number - a.number);
    const client = clientMap.get(c.clientId)!;
    const versionCount = vs[0]?.number ?? 0;
    return {
      ...c,
      client,
      project: c.projectId ? (projectMap.get(c.projectId) ?? null) : null,
      assignee: c.assigneeId ? (memberMap.get(c.assigneeId) ?? null) : null,
      code: creativeCode(client.code, c.number, c.variantLetter),
      name: adName({ clientCode: client.code, ...c, version: versionCount }),
      versionCount,
      latestFileId: vs[0]?.fileId ?? "",
      openComments: commentMap.get(c.id) ?? 0,
      variations: variationRows.find((r) => r.parentId === c.id)?.n ?? 0,
    };
  });
}

export async function listCreatives(filter: {
  clientId?: number;
  /** Only these clients (a partner); null/undefined = all. */
  clientIds?: number[] | null;
  projectId?: number;
  assigneeId?: number;
  statuses?: Status[];
} = {}) {
  const conds = [eq(clients.archived, false)];
  if (filter.clientId) conds.push(eq(creatives.clientId, filter.clientId));
  if (filter.clientIds) conds.push(inArray(creatives.clientId, filter.clientIds.length ? filter.clientIds : [-1]));
  if (filter.projectId) conds.push(eq(creatives.projectId, filter.projectId));
  if (filter.assigneeId) conds.push(eq(creatives.assigneeId, filter.assigneeId));
  if (filter.statuses?.length) conds.push(inArray(creatives.status, filter.statuses));
  const rows = await db
    .select({ c: creatives })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .where(and(...conds))
    .orderBy(asc(creatives.dueDate), desc(creatives.updatedAt));
  return decorate(rows.map((r) => r.c));
}

export const getCreativeDetail = cache(async (id: number) => {
  const [c] = await db.select().from(creatives).where(eq(creatives.id, id));
  if (!c) return null;
  const [row] = await decorate([c]);
  const rootId = c.parentId ?? c.id;
  const [versionList, commentList, activityList, family, memberRows] = await Promise.all([
    db.select().from(versions).where(eq(versions.creativeId, id)).orderBy(desc(versions.number)),
    db.select().from(comments).where(eq(comments.creativeId, id)).orderBy(asc(comments.createdAt)),
    db.select().from(activity).where(eq(activity.creativeId, id)).orderBy(desc(activity.createdAt)).limit(30),
    db
      .select()
      .from(creatives)
      .where(or(eq(creatives.id, rootId), eq(creatives.parentId, rootId)))
      .orderBy(asc(creatives.id)),
    getMembers(true),
  ]);
  const memberMap = new Map(memberRows.map((m) => [m.id, m]));
  return {
    creative: row,
    versions: versionList as Version[],
    comments: commentList.map((cm) => ({ ...cm, author: cm.authorId ? (memberMap.get(cm.authorId) ?? null) : null })),
    activity: activityList.map((a) => ({ ...a, actor: a.actorId ? (memberMap.get(a.actorId) ?? null) : null })),
    family: await decorate(family),
  };
});

export const getWeeklyStats = cache(async () => {
  const weekStart = startOfWeek();
  const clientList = await getClients();
  const all = await db
    .select({
      clientId: creatives.clientId,
      status: creatives.status,
      approvedAt: creatives.approvedAt,
    })
    .from(creatives);
  return {
    weekStart,
    clients: clientList.map((cl) => {
      const mine = all.filter((c) => c.clientId === cl.id);
      // An ad approved and then sent back isn't delivered.
      const delivered = mine.filter((c) => (c.status === "approved" || c.status === "live") && c.approvedAt && c.approvedAt >= weekStart).length;
      const count = (s: Status) => mine.filter((c) => c.status === s).length;
      return {
        client: cl,
        delivered,
        quota: cl.weeklyQuota,
        inProgress: count("brief") + count("editing") + count("revisions"),
        inReview: count("review"),
        ready: count("approved"),
        live: count("live"),
      };
    }),
  };
});

/** Just enough for the sidebar badges: one small query instead of loading every creative. */
export const getNavCounts = cache(async (memberId: number, clientIds: number[] | null = null) => {
  const rows = await db
    .select({ status: creatives.status, assigneeId: creatives.assigneeId })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .where(
      and(
        eq(clients.archived, false),
        clientIds ? inArray(creatives.clientId, clientIds.length ? clientIds : [-1]) : undefined,
        inArray(creatives.status, ["brief", "editing", "revisions", "review", "approved"]),
      ),
    );
  const [{ n: newRequests }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(
      and(
        eq(projects.archived, false),
        eq(clients.archived, false),
        sql`not exists (select 1 from ${creatives} where ${creatives.projectId} = ${projects.id})`,
      ),
    );
  return {
    newRequests,
    open: rows.length,
    inReview: rows.filter((r) => r.status === "review").length,
    ready: rows.filter((r) => r.status === "approved").length,
    myEdits: rows.filter((r) => r.assigneeId === memberId && ["brief", "editing", "revisions"].includes(r.status)).length,
  };
});




export type ProjectRow = Project & {
  client: Client;
  total: number;
  counts: Record<Status, number>;
  lastActivity: Date | null;
};

/** Projects with how far along their creatives are. Newest first. */
export const getProjects = cache(async (opts: { clientId?: number; includeArchived?: boolean } = {}) => {
  const conds = [eq(clients.archived, false)];
  if (!opts.includeArchived) conds.push(eq(projects.archived, false));
  if (opts.clientId) conds.push(eq(projects.clientId, opts.clientId));
  const rows = await db
    .select({ p: projects, c: clients })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(and(...conds))
    .orderBy(desc(projects.createdAt));
  if (rows.length === 0) return [] as ProjectRow[];
  const stats = await db
    .select({
      projectId: creatives.projectId,
      status: creatives.status,
      n: sql<number>`count(*)::int`,
      last: sql<Date | null>`max(${creatives.updatedAt})`,
    })
    .from(creatives)
    .where(inArray(creatives.projectId, rows.map((r) => r.p.id)))
    .groupBy(creatives.projectId, creatives.status);
  return rows.map(({ p, c }) => {
    const mine = stats.filter((s) => s.projectId === p.id);
    const counts = { brief: 0, editing: 0, revisions: 0, review: 0, approved: 0, live: 0 } as Record<Status, number>;
    mine.forEach((s) => (counts[s.status] = s.n));
    const last = mine.reduce<Date | null>((a, s) => {
      const d = s.last ? new Date(s.last) : null;
      return d && (!a || d > a) ? d : a;
    }, null);
    return { ...p, client: c, total: mine.reduce((a, s) => a + s.n, 0), counts, lastActivity: last };
  });
});

export const getProject = cache(async (id: number) => {
  const [row] = await db
    .select({ p: projects, c: clients })
    .from(projects)
    .innerJoin(clients, eq(clients.id, projects.clientId))
    .where(eq(projects.id, id));
  return row ? { ...row.p, client: row.c } : null;
});

export type TreeCampaign = { id: number; name: string; total: number; inReview: number; isNew: boolean };
export type TreeClient = { id: number; name: string; businessName: string; campaigns: TreeCampaign[]; inReview: number; partnerId: number | null };
/** Sidebar groups: one per partner (white-label), then our direct clients. */
export type TreeGroup = { partner: { id: number; name: string } | null; clients: TreeClient[] };

/** Sidebar: each of the partner's clients with its active campaigns. */
export const getClientTree = cache(async (): Promise<TreeClient[]> => {
  const [clientList, campaignList] = await Promise.all([getClients(), getProjects()]);
  return clientList.map((c) => {
    const campaigns = campaignList
      .filter((p) => p.clientId === c.id)
      .map((p) => ({ id: p.id, name: p.name, total: p.total, inReview: p.counts.review, isNew: p.total === 0 }));
    return {
      id: c.id,
      name: c.name,
      businessName: c.businessName,
      campaigns,
      inReview: campaigns.reduce((a, p) => a + p.inReview, 0),
      partnerId: c.partnerId,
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

// ---------------------------------------------------------------- search

export type SearchHit = CreativeRow & { snippet: { field: string; text: string } | null };

const SEARCH_FIELDS: { key: keyof Creative; label: string; weight: number }[] = [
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
  show?: "originals" | "winners";
}): Promise<SearchHit[]> {
  const { clientIds, limit } = opts;
  const terms = opts.query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (clientIds && clientIds.length === 0) return [];
  const code = sql`${clients.code} || '-' || lpad(${creatives.number}::text, 4, '0') || case when ${creatives.variantLetter} <> '' then '-' || ${creatives.variantLetter} else '' end`;
  const haystack = sql`lower(concat_ws(' ', ${code}, ${creatives.title}, ${creatives.hook}, ${creatives.angle}, ${creatives.format}, ${creatives.service}, ${creatives.summary}, ${creatives.script}, ${creatives.onScreenText}, ${creatives.tags}::text, ${creatives.variantNote}, ${clients.name}, ${clients.businessName}, ${projects.name}))`;
  const like = (t: string) => `%${t.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
  const rows = await db
    .select({ c: creatives })
    .from(creatives)
    .innerJoin(clients, eq(clients.id, creatives.clientId))
    .leftJoin(projects, eq(projects.id, creatives.projectId))
    .where(
      and(
        eq(clients.archived, false),
        clientIds ? inArray(creatives.clientId, clientIds) : undefined,
        opts.clientId ? eq(creatives.clientId, opts.clientId) : undefined,
        opts.show === "originals" ? isNull(creatives.parentId) : opts.show === "winners" ? eq(creatives.winner, true) : undefined,
        ...terms.map((t) => sql`${haystack} like ${like(t)}`),
      ),
    )
    .orderBy(desc(creatives.updatedAt))
    .limit(300);
  const decorated = await decorate(rows.map((r) => r.c));
  const scored = decorated.map((c) => {
    let score = 0;
    let snippet: SearchHit["snippet"] = null;
    for (const t of terms) {
      if (c.code.toLowerCase().includes(t)) score += 8;
      for (const f of SEARCH_FIELDS) {
        const text = asText(c[f.key]);
        if (text.toLowerCase().includes(t)) {
          score += f.weight;
          // Show the most telling field that isn't already on the card (the name is).
          if (!snippet && f.key !== "title" && f.key !== "format") snippet = { field: f.label, text: excerpt(text, t) };
        }
      }
    }
    return { ...c, snippet, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ score: _s, ...hit }) => hit);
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
  const scope = opts.clientIds ? inArray(creatives.clientId, opts.clientIds) : undefined;
  const [notes, events] = await Promise.all([
    db
      .select({ cm: comments, m: members, c: creatives, cl: clients, p: projects, vn: versions.number })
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
      .select({ a: activity, m: members, c: creatives, cl: clients, p: projects })
      .from(activity)
      .innerJoin(members, eq(members.id, activity.actorId))
      .innerJoin(creatives, eq(creatives.id, activity.creativeId))
      .innerJoin(clients, eq(clients.id, creatives.clientId))
      .leftJoin(projects, eq(projects.id, creatives.projectId))
      .where(and(scope, or(sql`${activity.message} like 'approved%'`, sql`${activity.message} like 'requested changes%'`)))
      .orderBy(desc(activity.createdAt))
      .limit(limit),
  ]);
  const base = (m: Pick<Member, "id" | "name" | "color" | "role">, c: Creative, cl: Client, p: Project | null) => ({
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
