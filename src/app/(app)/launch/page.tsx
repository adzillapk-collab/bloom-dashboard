import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Star } from "lucide-react";
import { listCreatives } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { can, shortDate, timeAgo } from "@/lib/format";
import { driveViewUrl } from "@/lib/drive";
import { EmptyState, Tag, TopBar } from "@/components/ui";
import { CopyButton } from "@/components/client";
import { MarkLiveButton } from "./mark-live";

export const metadata: Metadata = { title: "Launch" };

export default async function LaunchPage() {
  const me = await requireMember();
  const [ready, live] = await Promise.all([listCreatives({ statuses: ["approved"] }), listCreatives({ statuses: ["live"] })]);
  ready.sort((a, b) => +(a.approvedAt ?? 0) - +(b.approvedAt ?? 0));
  live.sort((a, b) => +(b.launchedAt ?? 0) - +(a.launchedAt ?? 0));

  return (
    <>
      <TopBar title="Launch" sub="Copy each ad name into Ads Manager, then mark it live." />
      <div className="content">
        {ready.length === 0 ? (
          <EmptyState title="Nothing to launch.">Approved videos show up here with their final ad names.</EmptyState>
        ) : (
          <div className="panel">
            <div className="panel-head">
              <h2>Ready to launch</h2>
              <span className="sub">{ready.length} approved</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Ad name</th>
                    <th>Creative</th>
                    <th>Client · Campaign</th>
                    <th>Approved</th>
                    <th>Video</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {ready.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <span className="inline-flex items-center gap-1">
                          <span className="mono text-text text-[12px]">{c.name}</span>
                          <CopyButton text={c.name} />
                        </span>
                      </td>
                      <td>
                        <Link href={`/creatives/${c.id}`} className="strong hover:text-blue-text">
                          {c.title}
                        </Link>
                        {c.variantNote && <span className="dim"> · {c.variantNote}</span>}
                      </td>
                      <td>
                          {c.client.name}
                          {c.project && <span className="dim"> · {c.project.name}</span>}
                        </td>
                      <td>{c.approvedAt ? timeAgo(c.approvedAt) : "–"}</td>
                      <td>
                        {c.latestFileId && !c.latestFileId.startsWith("DEMO") ? (
                          <a href={driveViewUrl(c.latestFileId)} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1">
                            Drive <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span className="dim">–</span>
                        )}
                      </td>
                      <td className="text-right">{can.launch(me.role) && <MarkLiveButton creativeId={c.id} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {live.length > 0 && (
          <>
            <div className="section-title">
              <h2>Live</h2>
              <span>
                Star the best ones to make variations of them.{" "}
                {live.length > 25 && `Latest 25 of ${live.length}. `}
                <Link href="/search?show=winners" className="link">
                  See winners
                </Link>
              </span>
            </div>
            <div className="panel">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Ad name</th>
                      <th>Client · Campaign</th>
                      <th>Ad set</th>
                      <th>Launched</th>
                      <th>Variations</th>
                    </tr>
                  </thead>
                  <tbody>
                    {live.slice(0, 25).map((c) => (
                      <tr key={c.id}>
                        <td>
                          <Link href={`/creatives/${c.id}`} className="inline-flex items-center gap-1.5 hover:text-blue-text">
                            <Tag>{c.name}</Tag>
                            {c.winner && <Star size={12} fill="currentColor" className="text-amber" aria-label="Winner" />}
                          </Link>
                        </td>
                        <td>
                          {c.client.name}
                          {c.project && <span className="dim"> · {c.project.name}</span>}
                        </td>
                        <td>{c.adSetNote || <span className="dim">–</span>}</td>
                        <td>{c.launchedAt ? shortDate(c.launchedAt) : "–"}</td>
                        <td>
                          <Link href={`/creatives/${c.parentId ?? c.id}#variations`} className="link">
                            {c.variations ? c.variations : c.parentId ? "See family" : "Add"}
                          </Link>
                        </td>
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
