import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Play } from "lucide-react";
import { clientArea, getClientCampaign } from "@/lib/client-area";
import { ButtonLink, EmptyState, TopBar, cx } from "@/components/ui";
import { ClientShell, STATES, VideoGrid } from "../../parts";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ show?: string }> };

async function load({ params }: Params) {
  const campaign = await getClientCampaign(Number((await params).id) || 0);
  const area = campaign && (await clientArea(campaign.clientId));
  return campaign && area ? { campaign, area } : null;
}

export async function generateMetadata(p: Params): Promise<Metadata> {
  return { title: (await load(p))?.campaign.name ?? "Not found" };
}

/** The page behind the link we send: one campaign's videos. */
export default async function ClientCampaignPage(p: Params) {
  const found = await load(p);
  if (!found) notFound();
  const { campaign, area } = found;
  const all = area.ads.filter((a) => a.campaignId === campaign.id);
  const { show } = await p.searchParams;
  const state = STATES.find((s) => s.key === show);
  const ads = state ? all.filter((a) => a.state === state.key) : all;
  const waiting = all.filter((a) => a.state === "waiting");
  const done = all.filter((a) => a.state === "approved" || a.state === "live").length;
  const tabs = STATES.filter((s) => s === state || all.some((a) => a.state === s.key));
  return (
    <ClientShell area={area} campaignId={campaign.id}>
      <TopBar title={campaign.name} sub={all.length > 0 && `${done} of ${all.length} approved`}>
        {waiting.length > 0 && (
          <ButtonLink href={`/client/ads/${waiting[0].id}`} variant="primary">
            <Play size={13} fill="currentColor" /> Start watching
          </ButtonLink>
        )}
      </TopBar>
      <div className="content">
        {(state || tabs.length > 1) && (
          <div className="toolbar">
            <div className="seg">
              <Link href={`/client/campaigns/${campaign.id}`} className={cx(!state && "on")}>
                All <span className="n">{all.length}</span>
              </Link>
              {tabs.map((s) => (
                <Link key={s.key} href={`/client/campaigns/${campaign.id}?show=${s.key}`} className={cx(s === state && "on")}>
                  {s.label} <span className="n">{all.filter((a) => a.state === s.key).length}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
        {ads.length ? <VideoGrid ads={ads} /> : <EmptyState title={state ? "Nothing here right now" : "No videos to watch yet"}>{!state && "They'll show up here as soon as they're ready for you."}</EmptyState>}
      </div>
    </ClientShell>
  );
}
