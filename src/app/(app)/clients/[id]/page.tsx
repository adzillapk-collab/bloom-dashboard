import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronRight, ExternalLink, Folder, FolderOpen, Settings } from "lucide-react";
import { deleteClient, setClientArchived } from "@/app/actions";
import { foldStacks, getClient, getClientEmails, getDeliveredThisWeek, getPartners, getProjects, listCreatives, stacksOf } from "@/lib/queries";
import { canSeeClient, currentCanSee } from "@/lib/access";
import { STAGES, isTeamRole, statusesFor } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { ClientMark, Due, EmptyState, TopBar, cx } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { ClientForm } from "@/components/client-form";
import { NewCampaignButton } from "@/components/new-campaign";
import { ImportDriveButton } from "@/components/import-drive";
import { AdCard } from "@/components/ad-card";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; archived?: string; deleted?: string; ads?: string; show?: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = await getClient(Number((await params).id));
  return { title: c && (await currentCanSee(c.id)) ? c.name : "Client" };
}

export default async function ClientPage({ params, searchParams }: Params) {
  const me = await requireMember();
  const client = await getClient(Number((await params).id));
  if (!client || !(await canSeeClient(me, client.id))) notFound();
  const sp = await searchParams;
  const team = isTeamRole(me.role);
  // Brand & settings is ours; partners see the campaigns.
  const tab = sp.tab === "settings" && team ? "settings" : "videos";
  const showArchived = sp.archived === "1";
  const [everyCampaign, delivered, rows] = await Promise.all([getProjects(client.id, true), getDeliveredThisWeek(), listCreatives({ clientId: client.id })]);
  const campaigns = everyCampaign.filter((p) => showArchived || !p.archived);
  // Every video the client has, one shelf per campaign, newest campaign first.
  const stage = STAGES.find((f) => f.key === sp.show) ?? STAGES[0];
  const inStage = (f: (typeof STAGES)[number]) => (f.statuses.length ? rows.filter((c) => f.statuses.includes(c.status)) : rows);
  const shown = inStage(stage).sort((a, b) => b.number - a.number || a.variantLetter.localeCompare(b.variantLetter));
  const families = stacksOf(rows);
  const known = new Set(everyCampaign.map((p) => p.id));
  const loose = rows.filter((c) => !c.projectId || !known.has(c.projectId));
  const sections = [
    ...campaigns.map((p) => ({ id: p.id as number | null, campaign: p as (typeof campaigns)[number] | null, all: rows.filter((c) => c.projectId === p.id) })),
    ...(loose.length ? [{ id: null, campaign: null, all: loose }] : []),
  ]
    .map(({ all, ...s }) => ({
      ...s,
      total: all.length,
      done: all.filter((c) => c.status === "approved" || c.status === "live").length,
      stacks: foldStacks(shown.filter((c) => all.includes(c)), families),
    }))
    .filter((s) => stage.key === "all" || s.stacks.length > 0);
  // A taste of each campaign when there are several; everything when there's only one.
  const perShelf = sections.length > 1 ? 5 : 40;
  const allowed = statusesFor(me.role);

  return (
    <>
      <TopBar
        before={<ClientMark client={client} size={38} />}
        title={client.name}
        sub={!client.archived && client.weeklyQuota > 0 ? `${delivered.get(client.id) ?? 0} of ${client.weeklyQuota} approved this week` : client.businessName !== client.name && client.businessName}
      >
        {team && !client.archived && tab === "videos" && (
          <>
            <NewCampaignButton clientId={client.id} />
            <ImportDriveButton primary opts={{ clientId: client.id }} />
          </>
        )}
      </TopBar>

      <div className={cx("content", tab === "videos" && "wide")}>
        <div className="toolbar">
          {tab === "videos" && rows.length > 0 && (
            <div className="seg">
              {STAGES.filter((f) => f.key === "all" || f.key === stage.key || inStage(f).length > 0).map((f) => (
                <Link key={f.key} href={f.key === "all" ? `/clients/${client.id}` : `/clients/${client.id}?show=${f.key}`} className={cx(f.key === stage.key && "on")}>
                  {f.label} <span className="n">{inStage(f).length}</span>
                </Link>
              ))}
            </div>
          )}
          {tab === "settings" && (
            <Link href={`/clients/${client.id}`} className="btn sm">
              <ArrowLeft size={14} /> Back to videos
            </Link>
          )}
          <div className="spacer" />
          {team && tab === "videos" && (
            <>
              {client.deliveryFolderUrl && (
                <a href={client.deliveryFolderUrl} target="_blank" rel="noreferrer" className="btn sm">
                  <FolderOpen size={14} /> Drive folder
                </a>
              )}
              <Link href={`/clients/${client.id}?tab=settings`} className="btn sm">
                <Settings size={14} /> Settings
              </Link>
            </>
          )}
        </div>
        {sp.deleted && (
          <div className="flash">
            Deleted {sp.deleted}
            {Number(sp.ads) > 0 ? ` and its ${sp.ads} ad${sp.ads === "1" ? "" : "s"}` : ""}.
          </div>
        )}
        {tab === "videos" ? (
          <>
            {campaigns.length === 0 && rows.length === 0 ? (
              <EmptyState title="No videos yet" actions={team && !client.archived && <ImportDriveButton primary label="Add videos from Drive" opts={{ clientId: client.id }} />}>
                {team ? "Paste a Drive folder and it becomes a campaign." : "They'll show up here when the team starts one."}
              </EmptyState>
            ) : (
              sections.map((s) => (
                <section key={s.id ?? "none"} className={cx("shelf", s.campaign?.archived && "opacity-60")}>
                  <div className="shelf-head">
                    {s.campaign && <Folder size={19} className="shelf-ic" aria-hidden />}
                    <h2>{s.campaign ? <Link href={`/campaigns/${s.id}`}>{s.campaign.name}</Link> : "Not in a campaign"}</h2>
                    {s.campaign && (
                      <Link href={`/campaigns/${s.id}${stage.key === "all" ? "" : `?show=${stage.key}`}`} className="btn sm">
                        {s.stacks.length > perShelf ? `See all ${s.stacks.length}` : "Open"} <ChevronRight size={14} />
                      </Link>
                    )}
                    <span>
                      {s.total === 0 ? "No ads yet" : `${s.done} of ${s.total} approved`}
                      {s.campaign?.archived && " · archived"}
                    </span>
                    {s.campaign && <Due due={s.campaign.dueDate} />}
                  </div>
                  {s.stacks.length > 0 && (
                    <div className="posts">
                      {(s.campaign ? s.stacks.slice(0, perShelf) : s.stacks).map(({ lead: c, stack }) => (
                        <AdCard
                          key={c.id}
                          ad={{
                            id: c.id,
                            title: c.title,
                            status: c.status,
                            versionCount: c.versionCount,
                            latestFileId: c.latestFileId,
                            openComments: c.openComments,
                            winner: team && c.winner,
                            meta: c.variantNote ? `Variation: ${c.variantNote}` : c.code,
                            stack,
                          }}
                          allowed={allowed}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ))
            )}
            {team && (
              <Link href={showArchived ? `/clients/${client.id}` : `/clients/${client.id}?archived=1`} className="dim mt-6 inline-block text-[13px] hover:text-text">
                {showArchived ? "Hide archived campaigns" : "Show archived campaigns"}
              </Link>
            )}
          </>
        ) : (
          <>
            {client.assetsFolderUrl && (
              <a href={client.assetsFolderUrl} target="_blank" rel="noreferrer" className="btn sm mb-5">
                Open {client.name}&apos;s main footage folder <ExternalLink size={12} />
              </a>
            )}
            <ClientForm client={client} email={await getClientEmails(client.id)} partners={await getPartners()} />
            <div className="settings">
              <div className={cx("s-sec", me.role !== "admin" && "border-b-0")}>
                <div>
                  <h3>{client.archived ? "Archived" : "Archive"}</h3>
                  <p>
                    {client.archived
                      ? "Hidden from the sidebar and weekly targets. Restore it to work on it again."
                      : "Hides the client and its campaigns from the sidebar and weekly targets. Nothing is deleted."}
                  </p>
                </div>
                <div>
                  <ActionButton
                    variant={client.archived ? "default" : "danger"}
                    confirm={client.archived ? undefined : "Click again to archive"}
                    success={client.archived ? "Client restored" : "Client archived"}
                    action={setClientArchived.bind(null, client.id, !client.archived)}
                  >
                    {client.archived ? "Restore client" : "Archive client"}
                  </ActionButton>
                </div>
              </div>
              {me.role === "admin" && (
                <div className="s-sec border-b-0">
                  <div>
                    <h3>Delete</h3>
                    <p>
                      Removes {client.name} for good, with all its campaigns, ads, versions and notes. This can&apos;t be undone; archive if you might need them again. The videos stay in Google Drive.
                    </p>
                  </div>
                  <div>
                    <ActionButton variant="danger" confirm={`Click again to delete ${client.name} for good`} action={deleteClient.bind(null, client.id)}>
                      Delete client
                    </ActionButton>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
