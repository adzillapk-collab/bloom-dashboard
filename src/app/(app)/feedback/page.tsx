import type { Metadata } from "next";
import { countInStage, getClients, getFeedback } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { visibleClientIds } from "@/lib/access";
import { formatTimestamp, isTeamRole } from "@/lib/format";
import { Ago, Avatar, EmptyState, Select, TopBar, cx } from "@/components/ui";
import { AutoSubmit } from "@/components/auto-submit";
import { ReviewTabs } from "@/components/review-tabs";
import { HoverLink } from "@/components/hover-link";

export const metadata: Metadata = { title: "Feedback" };
export const dynamic = "force-dynamic";

/** Every note and approval, from partners and from us, newest first. */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ from?: string; client?: string; show?: string }> }) {
  const me = await requireMember();
  const sp = await searchParams;
  const ids = await visibleClientIds(me);
  const team = ids === null;
  const [all, clientList, waiting, changing, withClients] = await Promise.all([
    getFeedback({ clientIds: ids }),
    getClients(),
    countInStage("review", ids),
    countInStage("revisions", ids),
    countInStage("client_review", ids),
  ]);
  const myClients = ids ? clientList.filter((c) => ids.includes(c.id)) : clientList;
  const clientId = Number(sp.client) || null;
  const items = all.filter(
    (f) =>
      (!sp.from || sp.from === ({ reviewer: "partner", client: "client" } as Record<string, string>)[f.author?.role ?? ""] || (sp.from === "team" && !!f.author && isTeamRole(f.author.role))) &&
      (!clientId || f.client.id === clientId) &&
      (!sp.show || (sp.show === "open" ? f.kind === "note" && !f.resolved : f.kind === "approval")),
  );

  return (
    <>
      <TopBar title="Review" />
      <div className="content narrow !mx-0 !max-w-[1240px]">
        <div className="toolbar">
          <ReviewTabs on="notes" waiting={waiting} changes={changing} client={withClients} />
          <div className="spacer" />
          {all.length > 0 && <form className="flex flex-wrap gap-2">
            <AutoSubmit />
            <Select name="show" defaultValue={sp.show ?? ""} aria-label="Show" className="!w-40">
              <option value="">Everything</option>
              <option value="open">Open notes</option>
              <option value="approvals">Approvals</option>
            </Select>
            {team && (
              <Select name="from" defaultValue={sp.from ?? ""} aria-label="From" className="!w-40">
                <option value="">From everyone</option>
                <option value="client">From clients</option>
                <option value="partner">From partners</option>
                <option value="team">From our team</option>
              </Select>
            )}
            {myClients.length > 1 && (
              <Select name="client" defaultValue={sp.client ?? ""} aria-label="Client" className="!w-40">
                <option value="">All clients</option>
                {myClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </form>}
        </div>

        {items.length === 0 ? (
          <EmptyState title={all.length ? "Nothing matches" : "No feedback yet"}>{all.length ? "Try a different filter." : "Every note and approval will show up here."}</EmptyState>
        ) : (
          <div className="list">
            {items.map((f) => (
              <HoverLink key={f.key} href={`/creatives/${f.creative.id}`} className={cx("feed-row", f.kind === "note" && f.resolved && "opacity-60")}>
                <Avatar member={f.author} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="feed-head">
                    <span className="min-w-0 truncate">
                      <b>{f.author?.name ?? "Someone"}</b>
                      <span className="dim">
                        {f.kind === "note" ? " on " : f.kind === "approval" ? " approved " : " asked for changes on "}
                      </span>
                      {f.creative.title}
                      <span className="dim"> · {f.client.name}</span>
                    </span>
                    <span className="spacer" />
                    <span className="dim shrink-0 text-[13px]">
                      <Ago date={f.at} />
                    </span>
                  </div>
                  {f.kind === "note" && (
                    <div className="feed-body">
                      {f.timestampSec !== null && <span className="tc mr-1.5">{formatTimestamp(f.timestampSec).replace(/\.0$/, "")}</span>}
                      {f.body}
                    </div>
                  )}
                </div>
                {f.kind === "approval" ? <span className="badge t-green">Approved</span> : f.kind === "note" && f.resolved ? <span className="badge t-grey">Fixed</span> : null}
              </HoverLink>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
