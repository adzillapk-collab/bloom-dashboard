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

export const ROLES: { key: Role; label: string; description: string }[] = [
  { key: "editor", label: "Editor", description: "Uploads versions and submits them for review" },
  { key: "reviewer", label: "Partner", description: "White-label partner: comments on their clients' ads and approves them" },
  { key: "client", label: "Client", description: "Direct client: watches and approves their own videos" },
  { key: "media_buyer", label: "Media buyer", description: "Launches approved ads" },
  { key: "admin", label: "Admin", description: "Can do everything, and approves direct clients' ads" },
];

/** Our own people. */
export const TEAM_ROLES: Role[] = ["admin", "editor", "media_buyer"];
export const isTeamRole = (r: Role) => TEAM_ROLES.includes(r);

export const roleLabel = (r: Role) => ROLES.find((x) => x.key === r)?.label ?? r;

export const can = {
  /** Add ads (new, import, test variants), clients and campaigns. Partners only review. */
  create: (r: Role) => isTeamRole(r),
  edit: (r: Role) => r === "admin" || r === "editor",
  review: (r: Role) => r === "admin" || r === "reviewer",
  launch: (r: Role) => r === "admin" || r === "media_buyer",
};

/**
 * Which statuses each role may move an ad to from the status menu.
 * The team moves ads through production, the partner approves or sends back, the media buyer launches.
 */
export function statusesFor(role: Role): Status[] {
  if (role === "client") return [];
  if (role === "admin") return ["brief", "editing", "review", "revisions", "approved", "live"];
  if (role === "reviewer") return ["approved", "revisions"];
  if (role === "media_buyer") return ["review", "live"];
  return ["brief", "editing", "review"];
}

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
