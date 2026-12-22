import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquare, Play } from "lucide-react";
import { listCreatives } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { visibleClientIds } from "@/lib/access";
import { timeAgo } from "@/lib/format";
import { driveThumbnailUrl } from "@/lib/drive";
import { Ago, Avatar, EmptyState, Tag, TopBar } from "@/components/ui";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage() {
  const me = await requireMember();
  const clientIds = await visibleClientIds(me);
  const team = clientIds === null;
  const [inReview, revisions] = await Promise.all([
    listCreatives({ statuses: ["review"], clientIds }),
    listCreatives({ statuses: ["revisions"], clientIds }),
  ]);
  inReview.sort((a, b) => +(a.submittedAt ?? a.updatedAt) - +(b.submittedAt ?? b.updatedAt));
  // Grouped by client and campaign, oldest waiting first within each.
  const groups: { key: string; client: (typeof inReview)[number]["client"]; campaign: (typeof inReview)[number]["project"]; items: typeof inReview }[] = [];
  for (const c of inReview) {
    const key = `${c.clientId}:${c.projectId ?? 0}`;
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, client: c.client, campaign: c.project, items: [] }));
    g.items.push(c);
  }

  return (
    <>
      <TopBar
        title={team ? "Review" : "To review"}
        sub={
          inReview.length
            ? `${inReview.length} waiting${team ? "" : " for you"} · oldest first`
            : "Nothing waiting"
        }
      />
      <div className="content">
        {inReview.length === 0 ? (
          <EmptyState title="All caught up.">
            {team ? "New ads appear here when the team adds them to a campaign." : "New ads appear here when the team sends them to you."}
          </EmptyState>
        ) : (
          groups.map((g) => (
            <section key={g.key} className="mb-7">
              <div className="section-title !mt-0">
                <h2>
                  <Link href={`/clients/${g.client.id}`} className="hover:text-blue-text">
                    {g.client.name}
                  </Link>
                  {g.campaign && (
                    <>
                      <span className="dim"> › </span>
                      <Link href={`/campaigns/${g.campaign.id}`} className="hover:text-blue-text">
                        {g.campaign.name}
                      </Link>
                    </>
                  )}
                </h2>
                <span>
                  {g.items.length} ad{g.items.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="posts">
                {g.items.map((c) => (
                  <Link key={c.id} href={`/creatives/${c.id}`} className="card">
                    <div className="thumb">
                      {c.latestFileId && !c.latestFileId.startsWith("DEMO") && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={driveThumbnailUrl(c.latestFileId)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                      )}
                      <span className="play">
                        <span>
                          <Play size={18} fill="currentColor" className="ml-0.5" />
                        </span>
                      </span>
                      <span className="kind">V{c.versionCount}</span>
                    </div>
                    <div className="card-body">
                      <div className="card-title">{c.title}</div>
                      <div className="card-meta">{c.code}</div>
                      <div className="card-foot">
                        <Avatar member={c.assignee} size={18} />
                        <span className="truncate">{c.assignee?.name ?? "Unassigned"}</span>
                        <div className="spacer" />
                        <Ago date={c.submittedAt ?? c.updatedAt} />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ))
        )}

        {revisions.length > 0 && (
          <>
            <div className="section-title">
              <h2>Sent back for changes</h2>
              <span>Back with the team. They return here when resubmitted.</span>
            </div>
            <div className="panel">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Creative</th>
                      <th>Client · Campaign</th>
                      <th>Editor</th>
                      <th>Open notes</th>
                      <th>Sent back</th>
                    </tr>
                  </thead>
                  <tbody>
                    {revisions.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <Link href={`/creatives/${c.id}`} className="strong flex items-center gap-2 hover:text-blue-text">
                            <Tag>{c.code}</Tag>
                            {c.title}
                          </Link>
                        </td>
                        <td>
                          {c.client.name}
                          {c.project && <span className="dim"> · {c.project.name}</span>}
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-2">
                            <Avatar member={c.assignee} size={18} />
                            {c.assignee?.name ?? "Unassigned"}
                          </span>
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-1.5 num">
                            <MessageSquare size={12} />
                            {c.openComments}
                          </span>
                        </td>
                        <td>{timeAgo(c.updatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
