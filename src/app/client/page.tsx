import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Play } from "lucide-react";
import { clientArea, pickedClient } from "@/lib/client-area";
import { ButtonLink, EmptyState, TopBar, cx } from "@/components/ui";
import { SelectButton } from "@/components/select-ads";
import { CampaignShelves, ClientSelect, ClientShell } from "./parts";

export const metadata: Metadata = { title: "Review" };

/** Where a client lands: what's waiting for them, and what we're still changing. */
export default async function ClientReviewPage({ searchParams }: { searchParams: Promise<{ c?: string; tab?: string }> }) {
  const sp = await searchParams;
  const id = await pickedClient(sp.c);
  if (!id) redirect("/clients");
  const area = await clientArea(id);
  if (!area) notFound();
  const waiting = area.ads.filter((a) => a.state === "waiting");
  const changes = area.ads.filter((a) => a.state === "changes");
  const tab = sp.tab === "changes" ? "changes" : "waiting";
  const shown = tab === "changes" ? changes : waiting;
  // The same order as on the page.
  const first = area.campaigns.flatMap((p) => waiting.filter((a) => a.campaignId === p.id))[0] ?? waiting[0];

  return (
    <ClientShell area={area}>
      <TopBar title="Review">
        {tab === "waiting" && first && (
          <ButtonLink href={`/client/ads/${first.id}`} variant="primary">
            <Play size={13} fill="currentColor" /> Start watching
          </ButtonLink>
        )}
      </TopBar>
      <div className="content">
        <ClientSelect key={tab} area={area}>
        <div className="toolbar">
          <div className="seg">
            <Link href={area.link("/client")} className={cx(tab === "waiting" && "on")}>
              Waiting for you <span className="n">{waiting.length}</span>
            </Link>
            <Link href={area.link("/client", "tab=changes")} className={cx(tab === "changes" && "on")}>
              Being changed <span className="n">{changes.length}</span>
            </Link>
          </div>
          {tab === "waiting" && waiting.length > 1 && <SelectButton className="ml-auto" />}
        </div>
        {shown.length > 0 ? (
          <CampaignShelves area={area} ads={shown} />
        ) : tab === "changes" ? (
          <EmptyState title="Nothing is being changed">Videos you ask changes on wait here until the new version is ready.</EmptyState>
        ) : (
          <EmptyState
            title="All caught up"
            actions={
              area.ads.length > 0 && (
                <ButtonLink href={area.link("/client/videos")}>See all videos</ButtonLink>
              )
            }
          >
            New videos to watch and approve will show up here.
          </EmptyState>
        )}
        </ClientSelect>
      </div>
    </ClientShell>
  );
}
