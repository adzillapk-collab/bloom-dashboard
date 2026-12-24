import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronRight, Folder, Play } from "lucide-react";
import { clientArea, getClientCampaign } from "@/lib/client-area";
import { folderParts, folderPath, openFolder } from "@/lib/folders";
import { ButtonLink, EmptyState, TopBar, cx } from "@/components/ui";
import { ClientShell, STATES, VideoGrid } from "../../parts";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ show?: string; folder?: string }> };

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
  const every = area.ads.filter((a) => a.campaignId === campaign.id);
  const { show, folder: asked = "" } = await p.searchParams;
  const folder = asked && openFolder(every, asked).inside.length ? asked : "";
  const all = openFolder(every, folder).inside;
  const link = (at: string, state = show) => {
    const q = new URLSearchParams({ ...(at && { folder: at }), ...(state && { show: state }) }).toString();
    return `/client/campaigns/${campaign.id}${q && `?${q}`}`;
  };
  const state = STATES.find((s) => s.key === show);
  const ads = state ? all.filter((a) => a.state === state.key) : all;
  const waiting = all.filter((a) => a.state === "waiting");
  const done = all.filter((a) => a.state === "approved" || a.state === "live").length;
  const { folders, loose } = openFolder(ads, folder);
  const parents = folderParts(folder);
  const back = parents.at(-2) ?? campaign.name;
  const tabs = STATES.filter((s) => s === state || all.some((a) => a.state === s.key));
  return (
    <ClientShell area={area} campaignId={campaign.id}>
      <TopBar
        before={
          folder && (
            <ButtonLink href={link(folderPath(...parents.slice(0, -1)))} variant="ghost" icon aria-label={`Back to ${back}`} title={`Back to ${back}`}>
              <ArrowLeft size={18} />
            </ButtonLink>
          )
        }
        title={parents.at(-1) ?? campaign.name}
        sub={all.length > 0 && `${done} of ${all.length} approved`}>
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
              <Link href={link(folder, "")} className={cx(!state && "on")}>
                All <span className="n">{all.length}</span>
              </Link>
              {tabs.map((s) => (
                <Link key={s.key} href={link(folder, s.key)} className={cx(s === state && "on")}>
                  {s.label} <span className="n">{all.filter((a) => a.state === s.key).length}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
        {folders.map((f) => (
          <section key={f.path} className="shelf">
            <div className="shelf-head">
              <Folder size={19} className="shelf-ic" aria-hidden />
              <h2>
                <Link href={link(f.path)}>{f.name}</Link>
              </h2>
              <Link href={link(f.path)} className="btn sm">
                Open <ChevronRight size={14} />
              </Link>
            </div>
            <VideoGrid ads={f.items} />
          </section>
        ))}
        {folders.length > 0 && loose.length > 0 && (
          <div className="shelf-head">
            <h2>More videos</h2>
          </div>
        )}
        {ads.length ? loose.length > 0 && <VideoGrid ads={loose} /> : <EmptyState title={state ? "Nothing here right now" : "No videos to watch yet"}>{!state && "They'll show up here as soon as they're ready for you."}</EmptyState>}
      </div>
    </ClientShell>
  );
}
