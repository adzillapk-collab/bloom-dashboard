import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { clientArea, getClientAd } from "@/lib/client-area";
import { DrivePlayer } from "@/components/drive-player";
import { ButtonLink, TopBar } from "@/components/ui";
import { ClientShell, ClientState } from "../../parts";
import { ClientDecision } from "./decision";

type Params = { params: Promise<{ id: string }> };

async function load({ params }: Params) {
  const found = await getClientAd(Number((await params).id) || 0);
  const area = found && (await clientArea(found.clientId));
  return found && area ? { ...found, area } : null;
}

export async function generateMetadata(p: Params): Promise<Metadata> {
  return { title: (await load(p))?.ad.title ?? "Not found" };
}

/** One video: watch it, then approve it or say what to change. */
export default async function ClientAdPage(p: Params) {
  const found = await load(p);
  if (!found) notFound();
  const { ad, notes, area } = found;
  const campaign = area.campaigns.find((c) => c.id === ad.campaignId);
  // The next ones that need them, this campaign's first.
  const next = area.ads
    .filter((a) => a.state === "waiting" && a.id !== ad.id)
    .sort((a, b) => Number(b.campaignId === ad.campaignId) - Number(a.campaignId === ad.campaignId));
  const back = campaign?.name ?? "All videos";
  return (
    <ClientShell area={area} campaignId={campaign?.id}>
      <TopBar
        before={
          <ButtonLink href={campaign ? `/client/campaigns/${campaign.id}` : area.link("/client/videos")} variant="ghost" icon aria-label={`Back to ${back}`} title={`Back to ${back}`}>
            <ArrowLeft size={18} />
          </ButtonLink>
        }
        title={ad.title}
        sub={back}
      >
        <ClientState state={ad.state} />
        {next.length > 0 && (
          <ButtonLink href={`/client/ads/${next[0].id}`} title={next[0].title}>
            Next to watch <span className="dim num">{next.length}</span> <ArrowRight size={15} />
          </ButtonLink>
        )}
      </TopBar>
      <div className="content wide">
        <div className="work">
          <div>
            <div className="stage">
              <DrivePlayer key={ad.versionId} version={{ id: ad.versionId, number: ad.versionNumber, driveFileId: ad.fileId, notes: "" }} format={ad.format} />
            </div>
          </div>
          <aside className="rail">
            <ClientDecision key={ad.versionId} adId={ad.id} versionId={ad.versionId} state={ad.state} notes={notes} preview={area.viewer.preview} />
          </aside>
        </div>
      </div>
    </ClientShell>
  );
}
