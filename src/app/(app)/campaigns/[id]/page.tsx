import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, ChevronRight, ExternalLink, Eye, FolderOpen, Link2, Share2, UserPlus } from "lucide-react";
import { foldStacks, getMembers, getProject, getStacks, listCreatives } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { canSeeClient, clientSignsOff, currentCanSee } from "@/lib/access";
import { STAGES, can, statusesFor } from "@/lib/format";
import { ButtonLink, Due, EmptyState, TopBar, cx } from "@/components/ui";
import { Menu, MenuCopy, MenuLine, MenuLink } from "@/components/client";
import { driveViewUrl } from "@/lib/drive";
import { appOrigin } from "@/lib/google";
import { ImportDriveButton } from "@/components/import-drive";
import { Crumbs } from "@/components/crumbs";
import { AdCard } from "@/components/ad-card";
import { CampaignMenu } from "./campaign-menu";

type Params = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ imported?: string; updated?: string; variations?: string; moved?: string; created?: string; show?: string; described?: string }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await getProject(Number((await params).id));
  return { title: p && (await currentCanSee(p.clientId)) ? `${p.name} · ${p.client.name}` : "Campaign" };
}

export default async function CampaignPage({ params, searchParams }: Params) {
  const me = await requireMember();
  const id = Number((await params).id);
  const campaign = await getProject(id);
  if (!campaign || !(await canSeeClient(me, campaign.clientId))) notFound();
  const sp = await searchParams;
  const imported = Number(sp.imported) || 0;
  const moved = Number(sp.moved) || 0;
  const updated = Number(sp.updated) || 0;
  const variations = Number(sp.variations) || 0;
  const described = Number(sp.described) || 0;
  const isTeam = can.create(me.role);
  // A direct client with a login gets a link to Bloom; anyone else gets the Drive links.
  const [all, team, hasLogin] = await Promise.all([listCreatives({ projectId: id }), getMembers(true), isTeam && clientSignsOff(campaign.clientId)]);
  all.sort((a, b) => a.number - b.number || a.variantLetter.localeCompare(b.variantLetter));
  const filter = STAGES.find((f) => f.key === sp.show) ?? STAGES[0];
  const ads = filter.statuses.length ? all.filter((c) => filter.statuses.includes(c.status)) : all;
  const stacks = foldStacks(ads, await getStacks(ads));
  const countFor = (f: (typeof STAGES)[number]) => (f.statuses.length ? all.filter((c) => f.statuses.includes(c.status)).length : all.length);
  // For sending to the client: the whole folder, or just the videos in the current filter.
  const withVideo = ads.filter((c) => c.latestFileId);
  const videoLinks = withVideo.map((c) => `${c.title}\n${driveViewUrl(c.latestFileId)}`).join("\n\n");
  const startedBy = team.find((m) => m.id === campaign.createdById) ?? null;
  const clientPage = `/client/campaigns/${campaign.id}`;
  const origin = await appOrigin();
  const onlyHere = /\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin);
  const allowed = statusesFor(me.role);
  // Once the campaign has our folder, the same button picks up new ads and new versions from it.
  const importLabel = campaign.driveFolderUrl ? "Update from Drive" : "Add videos";
  const importOpts = { folderUrl: campaign.driveFolderUrl || undefined, projectId: campaign.id, clientId: campaign.clientId };

  const results = [
    imported && `${imported} ad${imported === 1 ? "" : "s"} added`,
    variations && `${variations} variation${variations === 1 ? "" : "s"} added`,
    updated && `${updated} new version${updated === 1 ? "" : "s"} added and back in review`,
    moved && `${moved} ad${moved === 1 ? "" : "s"} moved here`,
    described && `details added to ${described} ad${described === 1 ? "" : "s"}`,
  ].filter(Boolean);
  const done = all.filter((c) => c.status === "approved" || c.status === "live").length;

  return (
    <>
      <TopBar
        before={
          <ButtonLink href={isTeam ? `/clients/${campaign.clientId}` : "/review"} variant="ghost" icon aria-label={`Back to ${campaign.client.name}`} title={`Back to ${campaign.client.name}`}>
            <ArrowLeft size={18} />
          </ButtonLink>
        }
        title={campaign.name}
        sub={
          <>
            <Crumbs client={campaign.client} last={all.length > 0 && `${done} of ${all.length} approved`} /> <Due due={campaign.dueDate} />
          </>
        }
      >
        {(campaign.driveFolderUrl || withVideo.length > 0 || hasLogin) && (
          <Menu
            trigger={
              <>
                <Share2 size={15} /> Share
              </>
            }
          >
            {hasLogin && (
              <>
                <MenuCopy
                  text={origin + clientPage}
                  icon={<Link2 size={17} />}
                  hint={onlyHere ? "Works for them once Bloom is online" : "They sign in and see what we approved"}
                  done={`Link copied. Send it to ${campaign.client.name}.`}
                >
                  Copy link for {campaign.client.name}
                </MenuCopy>
                <MenuLink href={clientPage} icon={<Eye size={17} />}>
                  See what they see
                </MenuLink>
                <MenuLine />
              </>
            )}
            {isTeam && !hasLogin && !campaign.client.partnerId && (
              <>
                <MenuLink href={`/clients/${campaign.clientId}?tab=settings`} icon={<UserPlus size={17} />} hint="So they can approve in Bloom">
                  Give {campaign.client.name} a login
                </MenuLink>
                <MenuLine />
              </>
            )}
            {campaign.driveFolderUrl && (
              <MenuCopy text={campaign.driveFolderUrl} icon={<FolderOpen size={17} />} hint="The whole folder, drafts too" done="Drive folder link copied">
                Copy Drive folder link
              </MenuCopy>
            )}
            {withVideo.length > 0 && (
              <MenuCopy
                text={videoLinks}
                icon={<ExternalLink size={17} />}
                hint={filter.key === "all" ? "One link per video" : `Only the ones under ${filter.label}`}
                done={`${withVideo.length} video link${withVideo.length === 1 ? "" : "s"} copied`}
              >
                Copy {withVideo.length} Drive video link{withVideo.length === 1 ? "" : "s"}
              </MenuCopy>
            )}
            {campaign.driveFolderUrl && (
              <MenuLink href={campaign.driveFolderUrl} icon={<ExternalLink size={17} />}>
                Open in Drive
              </MenuLink>
            )}
          </Menu>
        )}
        {isTeam && <ImportDriveButton label={importLabel} primary opts={importOpts} />}
        {isTeam && (
          <CampaignMenu
            id={campaign.id}
            clientId={campaign.clientId}
            ads={all.length}
            archived={campaign.archived}
            values={{ name: campaign.name, footageFolderUrl: campaign.footageFolderUrl, driveFolderUrl: campaign.driveFolderUrl, brief: campaign.brief, dueDate: campaign.dueDate ?? "" }}
          />
        )}
      </TopBar>

      <div className="content wide">
        {(sp.created || results.length > 0) && (
          <div className="flash">
            <Check size={16} /> {sp.created ? "Campaign created." : `${results.join(", ")}.`.replace(/^./, (x) => x.toUpperCase())}
          </div>
        )}

        {(campaign.brief || campaign.footageFolderUrl) && (
          <details className="panel more mb-5" open={all.length === 0}>
            <summary className="!flex px-4 py-3">
              <ChevronRight size={16} /> Brief
              {startedBy && <span className="dim font-normal">from {startedBy.name}</span>}
            </summary>
            <div className="px-4 pb-4 pl-[38px]">
              {campaign.brief && <div className="prose max-w-[72ch]">{campaign.brief}</div>}
              {campaign.footageFolderUrl && (
                <a href={campaign.footageFolderUrl} target="_blank" rel="noreferrer" className="btn sm mt-3">
                  <FolderOpen size={14} /> Footage folder
                </a>
              )}
            </div>
          </details>
        )}

        {all.length === 0 ? (
          <EmptyState title="No ads here yet" actions={isTeam && <ImportDriveButton label={importLabel} primary opts={importOpts} />}>
            {isTeam
              ? campaign.driveFolderUrl
                ? "Put the finished ads in the campaign's Drive folder, then update."
                : "Paste a Drive folder and its videos become ads to review."
              : "They'll show up here when the team adds them."}
          </EmptyState>
        ) : (
          <>
            {(filter.key !== "all" || STAGES.filter((f) => f.key !== "all" && countFor(f) > 0).length > 1) && (
              <div className="toolbar">
                <div className="seg">
                  {STAGES.filter((f) => f.key === "all" || f.key === filter.key || countFor(f) > 0).map((f) => (
                    <Link key={f.key} href={f.key === "all" ? `/campaigns/${id}` : `/campaigns/${id}?show=${f.key}`} className={cx(filter.key === f.key && "on")}>
                      {f.label} <span className="n">{countFor(f)}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {ads.length === 0 ? (
              <EmptyState title={`Nothing ${filter.label.toLowerCase()} right now`} />
            ) : (
              <div className="posts">
                {stacks.map(({ lead: c, stack }) => (
                  <AdCard
                    key={c.id}
                    ad={{
                      id: c.id,
                      title: c.title,
                      status: c.status,
                      versionCount: c.versionCount,
                      latestFileId: c.latestFileId,
                      openComments: c.openComments,
                      winner: isTeam && c.winner,
                      meta: c.variantNote ? `Variation: ${c.variantNote}` : c.code,
                      stack,
                    }}
                    allowed={allowed}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
