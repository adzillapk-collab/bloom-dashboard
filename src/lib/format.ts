import type { Role, Status } from "@/db/schema";

export type Tone = "grey" | "blue" | "amber" | "red" | "green" | "violet";

/** The order a creative moves through. "revisions" sits on the Editing step. */
export const STATUSES: { key: Status; label: string; tone: Tone; hint: string }[] = [
  { key: "brief", label: "To do", tone: "grey", hint: "Briefed, not started" },
  { key: "editing", label: "Editing", tone: "blue", hint: "Being cut" },
  { key: "revisions", label: "Changes requested", tone: "red", hint: "Back with the editor" },
  { key: "review", label: "In review", tone: "amber", hint: "Waiting for approval" },
  { key: "client_review", label: "Waiting for client", tone: "amber", hint: "We approved it, the client hasn't yet" },
  { key: "approved", label: "Ready to launch", tone: "green", hint: "Approved, not live yet" },
  { key: "live", label: "Live", tone: "violet", hint: "Running in Ads Manager" },
];

/** The tabs over a client's or a campaign's ads. */
export const STAGES: { key: string; label: string; statuses: Status[] }[] = [
  { key: "all", label: "All", statuses: [] },
  { key: "review", label: "In review", statuses: ["review"] },
  { key: "client", label: "With client", statuses: ["client_review"] },
  { key: "changes", label: "Being edited", statuses: ["revisions", "editing", "brief"] },
  { key: "approved", label: "Approved", statuses: ["approved"] },
  { key: "live", label: "Live", statuses: ["live"] },
];

export const statusLabel = (s: Status) => STATUSES.find((x) => x.key === s)?.label ?? s;
export const statusTone = (s: Status): Tone => STATUSES.find((x) => x.key === s)?.tone ?? "grey";

/** The job someone does. */
export const ROLES: { key: Role; label: string; description: string }[] = [
  { key: "creative_director", label: "Creative director", description: "Uploads and edits ads, and approves direct clients' ads" },
  { key: "editor", label: "Editor", description: "Uploads versions and submits them for review" },
  { key: "media_buyer", label: "Media buyer", description: "Launches approved ads" },
  { key: "reviewer", label: "Partner", description: "White-label partner: comments on their clients' ads and approves them" },
  { key: "client", label: "Client", description: "Direct client: watches and approves their own videos" },
];

/** What someone on the team controls, whatever their job. */
export const ACCESS = [
  { key: "standard", label: "Standard", description: "Does what their role does" },
  { key: "admin", label: "Admin", description: "Can do everything, and manages people, sign-ups and clients" },
] as const;

/** Our own people. */
export const TEAM_ROLES: Role[] = ["creative_director", "editor", "media_buyer"];
export const isTeamRole = (r: Role) => TEAM_ROLES.includes(r);

export const roleLabel = (r: Role) => ROLES.find((x) => x.key === r)?.label ?? r;

type Who = { role: Role; isAdmin: boolean };

/** What a person may do: their role decides it, and admin access on top opens everything. */
export const can = {
  /** Admin access: people, sign-ups, deleting clients, answering for a client. Never for partners or clients. */
  manage: (m: Who) => m.isAdmin && isTeamRole(m.role),
  /** Add ads (new, import, test variants), clients and campaigns. Partners only review. */
  create: (m: Who) => isTeamRole(m.role),
  edit: (m: Who) => can.manage(m) || can.produce(m),
  /** Approve ads: partners for their own clients, us for direct clients. */
  review: (m: Who) => can.manage(m) || m.role === "creative_director" || m.role === "reviewer",
  launch: (m: Who) => can.manage(m) || m.role === "media_buyer",
  /** Makes the videos, so listed first when picking an editor. Goes by the job, not the access. */
  produce: (m: Who) => m.role === "creative_director" || m.role === "editor",
};

/** Which statuses each person may move an ad to from the status menu. */
export function statusesFor(m: Who): Status[] {
  if (m.role === "client") return [];
  if (can.manage(m)) return ["brief", "editing", "review", "revisions", "approved", "live"];
  if (m.role === "creative_director") return ["brief", "editing", "review", "revisions", "approved"];
  if (m.role === "reviewer") return ["approved", "revisions"];
  if (m.role === "media_buyer") return ["review", "live"];
  return ["brief", "editing", "review"];
}

/** What someone may do with several ads at once: the same as with one. */
export const selectRules = (m: Who) => ({ approve: can.review(m), statuses: statusesFor(m), remove: can.create(m) });

export function formatTimestamp(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

export function timeAgo(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function shortDate(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatDue(due: string | null) {
  if (!due) return null;
  const d = new Date(due + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((d.getTime() - today.getTime()) / 86400000);
  const label =
    days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : days < 0 ? `${-days}d overdue` : `Due ${shortDate(d)}`;
  return { label, overdue: days < 0, soon: days >= 0 && days <= 1 };
}

/** Monday 00:00 UTC of the current week */
export function startOfWeek(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
