import Link from "next/link";
import { requireMember } from "@/lib/session";
import { getClients, getMembers, getProject, getProjects, getWeeklyStats, listCreatives } from "@/lib/queries";
import { can, shortDate, timeAgo } from "@/lib/format";
import type { Status } from "@/db/schema";
import { Select, TopBar, cx } from "@/components/ui";
import { AutoSubmit } from "@/components/auto-submit";
import { KCard } from "@/components/kcard";
import { ImportDriveButton } from "@/components/import-drive";

type Search = { client?: string; project?: string; mine?: string; live?: string };

export default async function BoardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requireMember();
  const sp = await searchParams;
  const clientId = Number(sp.client) || undefined;
  // A campaign filter only applies if it belongs to the chosen client (switching client drops it).
  const pickedProject = Number(sp.project) ? await getProject(Number(sp.project)) : null;
  const projectId = pickedProject && (!clientId || pickedProject.clientId === clientId) ? pickedProject.id : undefined;
  const mine = sp.mine === "1";
  const showLive = sp.live === "1";

  const [clientList, team, rows, stats, projectList] = await Promise.all([
    getClients(),
    getMembers(),
    listCreatives({ clientId, projectId, assigneeId: mine ? me.id : undefined }),
    getWeeklyStats(),
    getProjects({ clientId }),
  ]);

  const by = (...s: Status[]) => rows.filter((r) => s.includes(r.status));
  const buyer = team.find((m) => m.role === "media_buyer");

  const columns = [
    { key: "todo", label: "To do", dot: "grey", owner: "Editor", items: by("brief") },
    {
      key: "editing",
      label: "Editing",
      dot: "blue",
      owner: "Editor",
      // Sent-back work first: it's the most urgent thing on the editor's plate.
      items: [...by("revisions"), ...by("editing")],
    },
    { key: "review", label: "In review", dot: "amber", owner: "Partner or admin", items: by("review") },
    { key: "ready", label: "Ready to launch", dot: "green", owner: buyer ? `Media buyer · ${buyer.name}` : "Media buyer", items: by("approved") },
    ...(showLive ? [{ key: "live", label: "Live", dot: "violet", owner: "Running", items: by("live") }] : []),
  ];

  const weekClients = stats.clients.filter((s) => !clientId || s.client.id === clientId);
  const delivered = weekClients.reduce((a, s) => a + s.delivered, 0);
  const quota = weekClients.reduce((a, s) => a + s.quota, 0);
  const weekEnd = new Date(stats.weekStart.getTime() + 6 * 86400000);
  const reviewItems = by("review");
  const oldestReview = reviewItems.reduce<Date | null>((o, c) => {
    const t = c.submittedAt ?? c.updatedAt;
    return !o || t < o ? t : o;
  }, null);
  const changes = by("revisions").length;
  const liveCount = by("live").length;

  const href = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    const next = { client: sp.client, project: sp.project, mine: sp.mine, live: sp.live, ...patch };
    Object.entries(next).forEach(([k, v]) => v && p.set(k, v));
    const s = p.toString();
    return s ? `/?${s}` : "/";
  };

  return (
    <>
      <TopBar
        title="Board"
        sub={`Week of ${shortDate(new Date(stats.weekStart.getTime() + 12 * 3600000))} – ${shortDate(new Date(weekEnd.getTime() + 12 * 3600000))}`}
      >
        <form className="flex items-center gap-2">
          <AutoSubmit />
          {sp.mine && <input type="hidden" name="mine" value={sp.mine} />}
          {sp.live && <input type="hidden" name="live" value={sp.live} />}
          <Select name="client" defaultValue={sp.client ?? ""} aria-label="Client" className="!w-40">
            <option value="">All clients</option>
            {clientList.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          {projectList.length > 0 && (
            <Select name="project" defaultValue={projectId ?? ""} aria-label="Campaign" className="!w-48">
              <option value="">All campaigns</option>
              {projectList.map((p) => (
                <option key={p.id} value={p.id}>
                  {clientId ? p.name : `${p.client.name} · ${p.name}`}
                </option>
              ))}
            </Select>
          )}
        </form>
        <div className="seg">
          <Link href={href({ mine: undefined })} className={cx(!mine && "on")}>
            Everyone
          </Link>
          <Link href={href({ mine: "1" })} className={cx(mine && "on")}>
            Assigned to me
          </Link>
        </div>
        {can.create(me.role) && <ImportDriveButton opts={{ clientId, projectId }} />}
      </TopBar>

      <div className="content wide">
        <div className="metrics">
          <div className="metric">
            <div className="m-label">
              <i className="dot-grey" />
              Approved this week
            </div>
            <div className="m-value">
              {delivered}
              <small> / {quota}</small>
            </div>
            <div className="m-sub">{weekClients.map((s) => `${s.client.name} ${s.delivered}/${s.quota}`).join(" · ")}</div>
          </div>
          <div className="metric">
            <div className="m-label">
              <i className="dot-blue" />
              Being edited
            </div>
            <div className="m-value">{by("brief", "editing", "revisions").length}</div>
            <div className="m-sub">{changes ? `${changes} with changes requested` : `${by("brief").length} not started`}</div>
          </div>
          <div className="metric">
            <div className="m-label">
              <i className="dot-amber" />
              In review
            </div>
            <div className="m-value">{reviewItems.length}</div>
            <div className="m-sub">{oldestReview ? `Oldest waiting ${timeAgo(oldestReview).replace(" ago", "")}` : "Nothing waiting"}</div>
          </div>
          <div className="metric">
            <div className="m-label">
              <i className="dot-green" />
              Ready to launch
            </div>
            <div className="m-value">{by("approved").length}</div>
            <div className="m-sub">
              <Link href={href({ live: showLive ? undefined : "1" })} className="link">
                {showLive ? "Hide live ads" : `Show ${liveCount} live ad${liveCount === 1 ? "" : "s"}`}
              </Link>
            </div>
          </div>
        </div>

        <div className="board" style={{ ["--cols" as string]: columns.length }}>
          {columns.map((col) => (
            <section key={col.key} className="min-w-0">
              <div className="col-head">
                <i className={`dot-${col.dot}`} />
                {col.label}
                <span className="n">{col.items.length}</span>
              </div>
              <div className="col-hint">{col.owner}</div>
              <div className="col-body">
                {col.items.map((c) => (
                  <KCard key={c.id} c={c} showClient={!clientId} />
                ))}
                {col.items.length === 0 && <div className="col-empty">Nothing here</div>}
              </div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
