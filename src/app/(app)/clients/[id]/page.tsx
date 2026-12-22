import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { deleteClient, setClientArchived } from "@/app/actions";
import { getClient, getPartners, getProjects, getWeeklyStats, listCreatives } from "@/lib/queries";
import { canSeeClient, currentCanSee } from "@/lib/access";
import { isTeamRole } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { ClientMark, EmptyState, TopBar, cx } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { ClientForm } from "@/components/client-form";
import { NewCampaignButton } from "@/components/new-campaign";
import { ImportDriveButton } from "@/components/import-drive";
import { CampaignCard, coversOf } from "@/components/campaign-card";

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
  const [campaigns, stats, rows] = await Promise.all([getProjects({ clientId: client.id, includeArchived: showArchived }), getWeeklyStats(), listCreatives({ clientId: client.id })]);
  const cover = coversOf(rows);
  const week = stats.clients.find((s) => s.client.id === client.id);

  return (
    <>
      <TopBar
        before={<ClientMark client={client} size={38} />}
        title={client.name}
        sub={week && week.quota > 0 ? `${week.delivered} of ${week.quota} approved this week` : client.businessName !== client.name && client.businessName}
      >
        {team && !client.archived && tab === "campaigns" && (
          <>
            <NewCampaignButton clientId={client.id} />
            <ImportDriveButton primary opts={{ clientId: client.id }} />
          </>
        )}
      </TopBar>

      <div className="content">
        {team && (
          <div className="toolbar">
            <div className="seg">
              <Link href={`/clients/${client.id}`} className={cx(tab === "campaigns" && "on")}>
                Campaigns
              </Link>
              <Link href={`/search?client=${client.id}`}>All ads</Link>
              <Link href={`/clients/${client.id}?tab=settings`} className={cx(tab === "settings" && "on")}>
                Settings
              </Link>
            </div>
          </div>
        )}
        {sp.deleted && (
          <div className="flash">
            Deleted {sp.deleted}
            {Number(sp.ads) > 0 ? ` and its ${sp.ads} ad${sp.ads === "1" ? "" : "s"}` : ""}.
          </div>
        )}
        {tab === "campaigns" ? (
          <>
            {campaigns.length === 0 ? (
              <EmptyState title="No campaigns yet" actions={team && !client.archived && <ImportDriveButton primary label="Add videos from Drive" opts={{ clientId: client.id }} />}>
                {team ? "Paste a Drive folder and it becomes a campaign." : "They'll show up here when the team starts one."}
              </EmptyState>
            ) : (
              <div className="campaigns">
                {campaigns.map((p) => (
                  <CampaignCard key={p.id} p={p} covers={cover(p.id)} showClient={false} />
                ))}
              </div>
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
