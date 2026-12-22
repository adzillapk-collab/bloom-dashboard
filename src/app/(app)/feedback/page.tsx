import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CornerUpLeft, MessageSquare } from "lucide-react";
import { getClients, getFeedback } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { visibleClientIds } from "@/lib/access";
import { formatTimestamp } from "@/lib/format";
import { Ago, Avatar, EmptyState, StatusBadge, Tag, TopBar, cx } from "@/components/ui";

export const metadata: Metadata = { title: "Feedback" };
export const dynamic = "force-dynamic";

type Search = { from?: string; client?: string; show?: string };

/** Every note and approval, in one place. */
export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requireMember();
  const sp = await searchParams;
  const ids = await visibleClientIds(me);
  const team = ids === null;
  const [all, clientList] = await Promise.all([getFeedback({ clientIds: ids }), getClients()]);
  const myClients = ids ? clientList.filter((c) => ids.includes(c.id)) : clientList;

  const from = sp.from === "partner" || sp.from === "team" ? sp.from : "all";
  const clientId = Number(sp.client) || null;
  const show = sp.show === "open" || sp.show === "approvals" ? sp.show : "all";
  const items = all.filter(
    (f) =>
      (from === "all" || (from === "partner" ? f.author?.role === "reviewer" : f.author?.role !== "reviewer")) &&
      (!clientId || f.client.id === clientId) &&
      (show === "all" || (show === "open" ? f.kind === "note" && !f.resolved : f.kind === "approval")),
  );
  const openNotes = all.filter((f) => f.kind === "note" && !f.resolved).length;

  const href = (patch: Partial<Search>) => {
    const q = new URLSearchParams();
    const next = { from: from === "all" ? undefined : from, client: clientId ? String(clientId) : undefined, show: show === "all" ? undefined : show, ...patch };
    Object.entries(next).forEach(([k, v]) => v && v !== "all" && q.set(k, v));
    const s = q.toString();
    return s ? `/feedback?${s}` : "/feedback";
  };

  return (
    <>
      <TopBar
        title="Feedback"
        sub={
          team
            ? `Notes and approvals on every ad · ${openNotes} open note${openNotes === 1 ? "" : "s"}`
            : "Notes and approvals on your clients' ads"
        }
      />
      <div className="content">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {team && (
            <div className="seg">
              {(["all", "partner", "team"] as const).map((k) => (
                <Link key={k} href={href({ from: k })} className={cx(from === k && "on")}>
                  {k === "all" ? "Everyone" : k === "partner" ? "Partners" : "Our team"}
                </Link>
              ))}
            </div>
          )}
          <div className="seg">
            {(["all", "open", "approvals"] as const).map((k) => (
              <Link key={k} href={href({ show: k })} className={cx(show === k && "on")}>
                {k === "all" ? "All" : k === "open" ? "Open notes" : "Approvals"}
              </Link>
            ))}
          </div>
          {myClients.length > 1 && (
            <div className="chips">
              <Link href={href({ client: undefined })} className={cx("chip", !clientId && "on")}>
                All clients
              </Link>
              {myClients.map((c) => (
                <Link key={c.id} href={href({ client: String(c.id) })} className={cx("chip", clientId === c.id && "on")}>
                  {c.name}
                </Link>
              ))}
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <EmptyState title={all.length ? "Nothing matches these filters." : "No feedback yet."}>
            {all.length ? null : "Notes and approvals show up here as ads are reviewed."}
          </EmptyState>
        ) : (
          <div className="panel">
            <div className="feed">
              {items.map((f) => (
                <Link key={f.key} href={`/creatives/${f.creative.id}`} className={cx("feed-row", f.kind === "note" && f.resolved && "opacity-60")}>
                  <Avatar member={f.author} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="feed-head">
                      <b>{f.author?.name ?? "Someone"}</b>
                      <span className="dim">{f.client.name}</span>
                      <span className="spacer" />
                      <span className="dim shrink-0 text-[11.5px]">
                        <Ago date={f.at} />
                      </span>
                    </div>
                    <div className="feed-body">
                      {f.kind === "note" ? (
                        <>
                          <MessageSquare size={13} className="feed-icon text-text-3" />
                          <span>
                            {f.timestampSec !== null && <span className="mono text-blue-text">{formatTimestamp(f.timestampSec)} </span>}
                            {f.body}
                            {f.resolved && <span className="text-green"> · fixed</span>}
                          </span>
                        </>
                      ) : f.kind === "approval" ? (
                        <>
                          <CheckCircle2 size={13} className="feed-icon text-green" />
                          <span className="text-green">{f.body.charAt(0).toUpperCase() + f.body.slice(1)}</span>
                        </>
                      ) : (
                        <>
                          <CornerUpLeft size={13} className="feed-icon text-amber" />
                          <span className="text-amber">Sent {f.versionNumber ? `V${f.versionNumber}` : "it"} back for changes</span>
                        </>
                      )}
                    </div>
                    <div className="feed-ad">
                      <Tag className="shrink-0">{f.creative.code}</Tag>
                      <span className="truncate">{f.creative.title}</span>
                      {f.versionNumber && f.kind === "note" && <span className="dim shrink-0">V{f.versionNumber}</span>}
                      {f.campaign && <span className="dim hidden truncate sm:inline">· {f.campaign.name}</span>}
                      <StatusBadge status={f.creative.status} />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
