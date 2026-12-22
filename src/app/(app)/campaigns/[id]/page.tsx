import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, FolderOpen, Trash2 } from "lucide-react";
import { deleteCampaign, setProjectArchived } from "@/app/actions";
import { getMembers, getProject, getProjects, listCreatives } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { canSeeClient, currentCanSee } from "@/lib/access";
import { can, shortDate, statusesFor } from "@/lib/format";
import type { Status } from "@/db/schema";
import { ButtonLink, Due, EmptyState, TopBar, cx } from "@/components/ui";
import { ActionButton, CopyButton } from "@/components/client";
import { driveViewUrl } from "@/lib/drive";
import { ImportDriveButton } from "@/components/import-drive";
import { AdCard } from "@/components/ad-card";
import { NewCreativeButton } from "@/components/new-creative";
import { StageBar, StageSummary } from "@/components/progress-bar";
import { CampaignForm } from "./campaign-form";

type Params = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ imported?: string; updated?: string; variations?: string; moved?: string; created?: string; show?: string; described?: string }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await getProject(Number((await params).id));
  return { title: p && (await currentCanSee(p.clientId)) ? `${p.name} · ${p.client.name}` : "Campaign" };
}

const FILTERS: { key: string; label: string; statuses: Status[] }[] = [
  { key: "all", label: "All", statuses: [] },
  { key: "review", label: "In review", statuses: ["review"] },
  { key: "changes", label: "Changes", statuses: ["revisions", "editing", "brief"] },
  { key: "approved", label: "Approved", statuses: ["approved"] },
  { key: "live", label: "Live", statuses: ["live"] },
];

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
  const [all, [stats], team] = await Promise.all([
    listCreatives({ projectId: id }),
    getProjects({ clientId: campaign.clientId, includeArchived: true }).then((list) => list.filter((p) => p.id === id)),
    getMembers(true),
  ]);
  all.sort((a, b) => a.number - b.number || a.variantLetter.localeCompare(b.variantLetter));
  const filter = FILTERS.find((f) => f.key === sp.show) ?? FILTERS[0];
  const ads = filter.statuses.length ? all.filter((c) => filter.statuses.includes(c.status)) : all;
  const countFor = (f: (typeof FILTERS)[number]) => (f.statuses.length ? all.filter((c) => f.statuses.includes(c.status)).length : all.length);
  // For sending to the client: the whole folder, or just the videos in the current filter.
  const withVideo = ads.filter((c) => c.latestFileId);
  const videoLinks = withVideo.map((c) => `${c.title}\n${driveViewUrl(c.latestFileId)}`).join("\n\n");
  const startedBy = team.find((m) => m.id === campaign.createdById) ?? null;
  const isTeam = can.create(me.role);
  const allowed = statusesFor(me.role);
  const needChanges = all.filter((c) => c.status === "revisions").length;
  // Once the campaign has our folder, the same button picks up new ads and new versions from it.
  const importLabel = campaign.driveFolderUrl ? "Update from Drive" : "Add videos";
  const importOpts = { folderUrl: campaign.driveFolderUrl || undefined, projectId: campaign.id, clientId: campaign.clientId };

  return (
    <>
      <TopBar
        before={
          <ButtonLink href={isTeam ? `/clients/${campaign.clientId}` : "/review"} variant="ghost" icon aria-label={`Back to ${campaign.client.name}`} title={`Back to ${campaign.client.name}`}>
            <ArrowLeft size={15} />
          </ButtonLink>
        }
        title={campaign.name}
        sub={
          <>
            <Link href={`/clients/${campaign.clientId}`} className="hover:text-text">
              {campaign.client.name}
            </Link>
            {` · ${all.length} ad${all.length === 1 ? "" : "s"}`}
          </>
        }
      >
        {isTeam && (
          <ActionButton
            variant="ghost"
            confirm={all.length ? `Delete campaign and ${all.length} ad${all.length === 1 ? "" : "s"}?` : "Delete this campaign?"}
            title="Delete the campaign and all its ads"
            action={deleteCampaign.bind(null, campaign.id)}
          >
            <Trash2 size={14} /> Delete
          </ActionButton>
        )}
        {campaign.footageFolderUrl && (
          <a href={campaign.footageFolderUrl} target="_blank" rel="noreferrer" className="btn">
            <FolderOpen size={14} /> Footage
          </a>
        )}
        {isTeam && <NewCreativeButton clientId={campaign.clientId} projectId={campaign.id} label="Plan an ad" variant="default" />}
        {isTeam && (
          <ImportDriveButton label={importLabel} primary opts={importOpts} />
        )}
      </TopBar>

      <div className="content wide">
        {(sp.created || imported > 0 || variations > 0 || updated > 0 || moved > 0 || described > 0) && (
          <div className="box mb-4 text-[12.5px]">
            {sp.created && (
              <span className="text-green">
                Campaign created.{" "}
                {isTeam ? "Import the finished ads when they're ready." : "The team will add the ads here when they're ready."}
              </span>
            )}
            {imported > 0 && (
              <span className="text-green">
                Added {imported} ad{imported === 1 ? "" : "s"}.{" "}
              </span>
            )}
            {variations > 0 && (
              <span className="text-green">
                Added {variations} variation{variations === 1 ? "" : "s"}.{" "}
              </span>
            )}
            {updated > 0 && (
              <>
                <span className="text-green">
                  Added a new version to {updated} ad{updated === 1 ? "" : "s"}.
                </span>{" "}
                {updated === 1 ? "It's" : "They're"} back in review.{" "}
              </>
            )}
            {moved > 0 && <span>Moved {moved} existing ad{moved === 1 ? "" : "s"} into this campaign. </span>}
            {described > 0 && (
              <span>
                Added details to {described} existing ad{described === 1 ? "" : "s"}, so search can find {described === 1 ? "it" : "them"}.
              </span>
            )}
          </div>
        )}

        {isTeam && needChanges > 0 && (
          <div className="box mb-4 flex flex-wrap items-center gap-3 text-[12.5px]">
            <span className="min-w-0 flex-1">
              <span className="text-red">
                {needChanges} ad{needChanges === 1 ? " needs" : "s need"} changes.
              </span>{" "}
              Export the new versions into our Drive folder (replacing the old files is fine), then update. Each file is matched to its ad by name.
            </span>
            <ImportDriveButton label="Update from Drive" opts={importOpts} />
          </div>
        )}

        <div className="campaign-top">
          <div className="panel min-w-0">
            <div className="panel-head">
              <h2>Brief</h2>
              <span className="sub">
                {startedBy ? `${startedBy.name} · ` : ""}
                {shortDate(campaign.createdAt)}
              </span>
              <div className="spacer" />
              <Due due={campaign.dueDate} />
            </div>
            <div className="panel-body">
              {campaign.brief ? <div className="prose">{campaign.brief}</div> : <div className="dim">No brief written yet.</div>}
              {campaign.footageFolderUrl && (
                <a href={campaign.footageFolderUrl} target="_blank" rel="noreferrer" className="link mt-3 inline-flex items-center gap-1 text-[12.5px]">
                  Open the footage folder <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>
          <div className="panel">
            <div className="panel-head">
              <h2>Progress</h2>
              <span className="sub">
                {stats ? `${stats.counts.approved + stats.counts.live} of ${stats.total} approved` : "No ads yet"}
              </span>
            </div>
            <div className="panel-body">
              {stats && stats.total > 0 ? (
                <>
                  <StageBar counts={stats.counts} total={stats.total} />
                  <div className="mt-2">
                    <StageSummary counts={stats.counts} />
                  </div>
                </>
              ) : (
                <div className="dim text-[12.5px]">
                  {isTeam ? `Edit from the footage, put the finished ads in our Drive folder, then ${importLabel}.` : "The team is working on it."}
                </div>
              )}
            </div>
          </div>
        </div>

        {all.length > 0 && (
          <div className="toolbar mt-6">
            <div className="seg">
              {FILTERS.map((f) => (
                <Link key={f.key} href={f.key === "all" ? `/campaigns/${id}` : `/campaigns/${id}?show=${f.key}`} className={cx(filter.key === f.key && "on")}>
                  {f.label} <span className="n">{countFor(f)}</span>
                </Link>
              ))}
            </div>
            <div className="spacer" />
            {campaign.driveFolderUrl && (
              <>
                <a href={campaign.driveFolderUrl} target="_blank" rel="noreferrer" className="btn sm ghost" title="Open this campaign's folder in Drive">
                  <FolderOpen size={14} /> Open folder
                </a>
                <CopyButton text={campaign.driveFolderUrl} label="Copy campaign link" done="Campaign folder link copied. It shows everything in the folder, drafts too." />
              </>
            )}
            {withVideo.length > 0 && (
              <CopyButton
                text={videoLinks}
                label={`Copy video links (${withVideo.length})`}
                done={`${withVideo.length} Drive link${withVideo.length === 1 ? "" : "s"} copied. Send them to the client.`}
              />
            )}
          </div>
        )}

        {all.length === 0 ? (
          <div className="mt-6">
            <EmptyState title="No ads in this campaign yet.">
              {isTeam
                ? campaign.driveFolderUrl
                  ? "Put the finished ads in our Drive folder for this campaign, then click Update from Drive."
                  : "Click Add videos and paste the Drive folder or video links."
                : "They'll appear here, and in your Review queue, when the team adds them."}
            </EmptyState>
          </div>
        ) : ads.length === 0 ? (
          <EmptyState title={`Nothing ${filter.label.toLowerCase()} right now.`} />
        ) : (
          <div className="posts">
            {ads.map((c) => (
              <AdCard
                key={c.id}
                ad={{
                  id: c.id,
                  code: c.code,
                  title: c.title,
                  status: c.status,
                  versionCount: c.versionCount,
                  latestFileId: c.latestFileId,
                  openComments: c.openComments,
                  variantNote: c.variantNote,
                  variations: c.variations,
                  winner: isTeam && c.winner,
                }}
                allowed={allowed}
              />
            ))}
          </div>
        )}

        {isTeam && <details className="panel mt-8">
          <summary className="panel-head cursor-pointer select-none">
            <h2>Campaign settings</h2>
            <span className="sub">Name, folders, brief, date, archive</span>
          </summary>
          <div className="panel-body">
            <div className="settings">
              <div className="s-sec !pt-0">
                <div>
                  <h3>Details</h3>
                  <p>What everyone sees at the top of this page.</p>
                </div>
                <CampaignForm
                  id={campaign.id}
                  values={{ name: campaign.name, footageFolderUrl: campaign.footageFolderUrl, driveFolderUrl: campaign.driveFolderUrl, brief: campaign.brief, dueDate: campaign.dueDate ?? "" }}
                />
              </div>
              <div className="s-sec border-b-0">
                <div>
                  <h3>{campaign.archived ? "Archived" : "Archive"}</h3>
                  <p>Hides the campaign from the sidebar and lists. The ads stay.</p>
                </div>
                <div>
                  <ActionButton
                    variant={campaign.archived ? "default" : "danger"}
                    confirm={campaign.archived ? undefined : "Click again to archive"}
                    success={campaign.archived ? "Campaign restored" : "Campaign archived"}
                    action={setProjectArchived.bind(null, campaign.id, !campaign.archived)}
                  >
                    {campaign.archived ? "Restore campaign" : "Archive campaign"}
                  </ActionButton>
                </div>
              </div>
            </div>
          </div>
        </details>}
      </div>
    </>
  );
}
