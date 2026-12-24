import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { clientArea, pickedClient } from "@/lib/client-area";
import { EmptyState, TopBar } from "@/components/ui";
import { CampaignFolds, ClientSelect, ClientShell } from "../parts";

export const metadata: Metadata = { title: "All videos" };

/** Everything the client has, one group per campaign. */
export default async function ClientVideosPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const id = await pickedClient((await searchParams).c);
  if (!id) redirect("/clients");
  const area = await clientArea(id);
  if (!area) notFound();
  return (
    <ClientShell area={area}>
      <TopBar title="All videos" />
      <div className="content">
        {area.ads.length ? <ClientSelect area={area}><CampaignFolds area={area} /></ClientSelect> : <EmptyState title="No videos to watch yet">They&apos;ll show up here as soon as they&apos;re ready for you.</EmptyState>}
      </div>
    </ClientShell>
  );
}
