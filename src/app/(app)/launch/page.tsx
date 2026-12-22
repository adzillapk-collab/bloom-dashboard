import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ExternalLink, Star } from "lucide-react";
import { listCreatives } from "@/lib/queries";
import { requireTeam } from "@/lib/access";
import { can, shortDate } from "@/lib/format";
import { driveViewUrl } from "@/lib/drive";
import { EmptyState, Thumb, TopBar, cx } from "@/components/ui";
import { CopyButton } from "@/components/client";
import { MarkLiveButton } from "./mark-live";

export const metadata: Metadata = { title: "Launch" };

export default async function LaunchPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireTeam();
  const tab = (await searchParams).tab === "live" ? "live" : "ready";
  const [ready, live] = await Promise.all([listCreatives({ statuses: ["approved"] }), listCreatives({ statuses: ["live"] })]);
  ready.sort((a, b) => +(a.approvedAt ?? 0) - +(b.approvedAt ?? 0));
  live.sort((a, b) => +(b.launchedAt ?? 0) - +(a.launchedAt ?? 0));

  return (
    <>
      <TopBar title="Launch" />
      <div className="content">
        <div className="toolbar">
          <div className="seg">
            <Link href="/launch" className={cx(tab === "ready" && "on")}>
              Ready <span className="n">{ready.length}</span>
            </Link>
            <Link href="/launch?tab=live" className={cx(tab === "live" && "on")}>
              Live <span className="n">{live.length}</span>
            </Link>
          </div>
          <span className="dim text-[13px]">{tab === "ready" ? "Copy the name into Ads Manager, publish, then mark it live." : "Star the best ones on their page, to make variations of them."}</span>
        </div>

        {tab === "ready" ? (
          ready.length === 0 ? (
            <EmptyState title="Nothing to launch">Approved ads show up here with their final names.</EmptyState>
          ) : (
            <div className="list">
              {ready.map((c) => (
                <div key={c.id} className="li">
                  <Link href={`/creatives/${c.id}`} tabIndex={-1} aria-hidden>
                    <Thumb fileId={c.latestFileId} />
                  </Link>
                  <div className="li-main">
                    <Link href={`/creatives/${c.id}`} className="li-title">
                      {c.title}
                    </Link>
                    <span className="li-sub">
                      {c.client.name} · <span className="mono text-[13px]">{c.name}</span>
                    </span>
                  </div>
                  <div className="li-acts">
                    {c.latestFileId && !c.latestFileId.startsWith("DEMO") && (
                      <a href={driveViewUrl(c.latestFileId)} target="_blank" rel="noreferrer" className="btn sm ghost">
                        Video <ExternalLink size={13} />
                      </a>
                    )}
                    <CopyButton text={c.name} label="Copy name" className="!border-line-2" />
                    {can.launch(me.role) && <MarkLiveButton creativeId={c.id} />}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : live.length === 0 ? (
          <EmptyState title="Nothing live yet">Ads you mark as live show up here.</EmptyState>
        ) : (
          <div className="list">
            {live.map((c) => (
              <Link key={c.id} href={`/creatives/${c.id}`} className="li">
                <Thumb fileId={c.latestFileId} />
                <span className="li-main">
                  <span className="li-title">
                    {c.title} {c.winner && <Star size={14} fill="currentColor" className="ml-1 inline text-amber" aria-label="Winner" />}
                  </span>
                  <span className="li-sub">
                    {c.client.name}
                    {c.adSetNote && ` · ${c.adSetNote}`}
                  </span>
                </span>
                <span className="li-acts dim text-[13px]">
                  {c.launchedAt && `Since ${shortDate(c.launchedAt)}`}
                  <ChevronRight size={18} className="text-text-4" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
