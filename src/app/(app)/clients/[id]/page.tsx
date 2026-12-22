import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, FolderOpen } from "lucide-react";
import { deleteClient, setClientArchived } from "@/app/actions";
import { getClient, getPartners, getProjects, getWeeklyStats } from "@/lib/queries";
import { canSeeClient, currentCanSee } from "@/lib/access";
import { isTeamRole } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { Ago, Badge, Due, EmptyState, Tag, TopBar, cx } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { ClientForm } from "@/components/client-form";
import { NewCampaignButton } from "@/components/new-campaign";
import { ImportDriveButton } from "@/components/import-drive";
import { StageBar, StageSummary } from "@/components/progress-bar";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; archived?: string; deleted?: string; ads?: string }> };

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
  const tab = sp.tab === "settings" && team ? "settings" : "campaigns";
  const showArchived = sp.archived === "1";
  const [campaigns, stats] = await Promise.all([getProjects({ clientId: client.id, includeArchived: showArchived }), getWeeklyStats()]);
  const week = stats.clients.find((s) => s.client.id === client.id);

  return (
    <>
      <TopBar
        title={
          <span className="flex items-center gap-2">
            {client.name} <Tag>{client.code}</Tag>
          </span>
        }
        sub={[client.businessName !== client.name && client.businessName, client.location].filter(Boolean).join(" · ")}
      >
        {team && <div className="seg">
          <Link href={`/clients/${client.id}`} className={cx(tab === "campaigns" && "on")}>
            Campaigns <span className="n">{campaigns.filter((c) => !c.archived).length}</span>
          </Link>
          <Link href={`/clients/${client.id}?tab=settings`} className={cx(tab === "settings" && "on")}>
            Brand & settings
          </Link>
        </div>}
        {team && !client.archived && tab === "campaigns" && (
          <>
            <NewCampaignButton clientId={client.id} />
            <ImportDriveButton primary opts={{ clientId: client.id }} />
          </>
        )}
      </TopBar>

      <div className="content">
        {sp.deleted && (
          <div className="box mb-4 text-[12.5px]">
            Deleted the campaign <b className="font-medium">{sp.deleted}</b>
            {Number(sp.ads) > 0 ? ` and its ${sp.ads} ad${sp.ads === "1" ? "" : "s"}` : ""}.
          </div>
        )}
        {tab === "campaigns" ? (
          <>
            {week && week.quota > 0 && (
              <div className="metrics !grid-cols-3">
                <div className="metric">
                  <div className="m-label">
                    <i className="dot-grey" />
                    Approved this week
                  </div>
                  <div className="m-value">
                    {week.delivered}
                    <small> / {week.quota}</small>
                  </div>
                </div>
                <div className="metric">
                  <div className="m-label">
                    <i className="dot-amber" />
                    In review
                  </div>
                  <div className="m-value">{week.inReview}</div>
                </div>
                <div className="metric">
                  <div className="m-label">
                    <i className="dot-green" />
                    Ready to launch
                  </div>
                  <div className="m-value">{week.ready}</div>
                </div>
              </div>
            )}

            {campaigns.length === 0 ? (
              <EmptyState title={`No campaigns for ${client.name} yet.`}>Start one with New campaign: name it, link the footage folder, say what&apos;s needed.</EmptyState>
            ) : (
              <div className="campaigns">
                {campaigns.map((p) => {
                  const done = p.counts.approved + p.counts.live;
                  return (
                    <Link key={p.id} href={`/campaigns/${p.id}`} className={cx("ccard", p.archived && "opacity-60")}>
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="ccard-title">{p.name}</div>
                          <div className="ccard-meta">
                            {p.total === 0 ? "No ads yet" : `${p.total} ad${p.total === 1 ? "" : "s"} · ${done} approved`}
                            {" · "}
                            <Ago date={p.lastActivity ?? p.createdAt} />
                          </div>
                        </div>
                        {p.archived ? <Badge>Archived</Badge> : p.total === 0 ? <Badge tone="blue">New</Badge> : p.counts.review > 0 ? <Badge tone="amber">{p.counts.review} to review</Badge> : null}
                      </div>
                      {p.brief && <div className="ccard-brief">{p.brief}</div>}
                      <div className="mt-auto pt-3">
                        {p.total > 0 && (
                          <>
                            <StageBar counts={p.counts} total={p.total} />
                            <div className="mt-1.5">
                              <StageSummary counts={p.counts} />
                            </div>
                          </>
                        )}
                        <div className="ccard-foot">
                          {p.footageFolderUrl ? (
                            <span className="inline-flex items-center gap-1">
                              <FolderOpen size={12} /> Footage linked
                            </span>
                          ) : (
                            <span>No footage link</span>
                          )}
                          <div className="spacer" />
                          <Due due={p.dueDate} />
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
            <div className="mt-4 text-[12px]">
              <Link href={showArchived ? `/clients/${client.id}` : `/clients/${client.id}?archived=1`} className="dim hover:text-text">
                {showArchived ? "Hide archived campaigns" : "Show archived campaigns"}
              </Link>
              <span className="dim"> · </span>
              <Link href={`/search?client=${client.id}`} className="link">
                All of {client.name}&apos;s ads
              </Link>
            </div>
          </>
        ) : (
          <>
            {client.assetsFolderUrl && (
              <a href={client.assetsFolderUrl} target="_blank" rel="noreferrer" className="link mb-4 inline-flex items-center gap-1 text-[12.5px]">
                Open {client.name}&apos;s main footage folder <ExternalLink size={12} />
              </a>
            )}
            <ClientForm client={client} partners={await getPartners()} />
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
